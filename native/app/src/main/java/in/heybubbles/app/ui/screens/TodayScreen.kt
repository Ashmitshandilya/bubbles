package `in`.heybubbles.app.ui.screens

import `in`.heybubbles.app.ui.screens.wrapped.unseenWrapped
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.pulltorefresh.PullToRefreshBox
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.unit.dp
import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import androidx.lifecycle.viewmodel.compose.viewModel
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch
import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import `in`.heybubbles.app.data.Api
import `in`.heybubbles.app.data.Lane
import `in`.heybubbles.app.data.Repo
import `in`.heybubbles.app.data.TodayBundle
import `in`.heybubbles.app.data.Voice
import `in`.heybubbles.app.data.friendly
import `in`.heybubbles.app.data.nextVisit
import `in`.heybubbles.app.data.ribbonDays
import `in`.heybubbles.app.data.shortDate
import `in`.heybubbles.app.ui.components.ButtonKind
import `in`.heybubbles.app.ui.components.Eyebrow
import `in`.heybubbles.app.ui.components.ListRow
import `in`.heybubbles.app.ui.components.PillButton
import `in`.heybubbles.app.ui.components.Problem
import `in`.heybubbles.app.ui.components.Rule
import `in`.heybubbles.app.ui.components.ScreenTitle
import `in`.heybubbles.app.ui.theme.Hue
import `in`.heybubbles.app.ui.theme.look
import java.time.LocalDate
import java.util.Calendar

data class TodayState(val loading: Boolean = true, val today: TodayBundle? = null, val error: String? = null)

class TodayViewModel(private val api: Api, val repo: Repo) : ViewModel() {
    private val _state = MutableStateFlow(TodayState())
    val state: StateFlow<TodayState> = _state

    init {
        // Show the last known day at once, then replace it with the fresh one: the phone never opens on a blank screen.
        api.cachedToday()?.let { cached ->
            repo.seed(cached.trackers)
            _state.value = TodayState(loading = false, today = cached)
        }
        load()
        // No separate load of every tracker: the one /today call carries the ones Today shows.
    }

    fun load() {
        _state.update { it.copy(loading = it.today == null, error = null) }
        viewModelScope.launch {
            try {
                val bundle = api.today()
                repo.seed(bundle.trackers)
                _state.value = TodayState(loading = false, today = bundle)
            } catch (e: Exception) {
                // With a saved day on screen, a failed refresh stays quiet: the old day is still true and the pull-to-refresh is there.
                _state.update { if (it.today != null) it.copy(loading = false) else it.copy(loading = false, error = e.friendly()) }
            }
        }
    }
}

/** Server text for one item can be a plain string or a small object; show the first readable field. */
internal fun JsonElement.readable(): String? = when (this) {
    is JsonPrimitive -> content.takeIf { it.isNotBlank() }
    is JsonObject -> listOf("title", "label", "text", "message", "summary", "reason", "name").firstNotNullOfOrNull { k -> (this[k] as? JsonPrimitive)?.content?.takeIf { it.isNotBlank() } }
    else -> null
}

private fun greeting(): String = when (Calendar.getInstance().get(Calendar.HOUR_OF_DAY)) {
    in 5..11 -> "Good morning"
    in 12..16 -> "Good afternoon"
    in 17..21 -> "Good evening"
    else -> "Hello"
}

/** One thing worth doing next. [open] is the screen it leads to. */
private class Next(val title: String, val line: String, val open: String)

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun TodayScreen(api: Api, repo: Repo, onOpenTracker: (String) -> Unit, onOpenSection: (String) -> Unit, onOpenDays: () -> Unit) {
    val vm = viewModel<TodayViewModel>(key = "today${`in`.heybubbles.app.ui.LocalEpoch.current}") { TodayViewModel(api, repo) }
    val s by vm.state.collectAsState()
    val entries by repo.entries.collectAsState()
    val menu by repo.menu.collectAsState()
    val voice = Voice(look.dark)
    val context = LocalContext.current
    val today = LocalDate.now()
    var all by rememberSaveable { mutableStateOf(false) }
    val refreshing by repo.loading.collectAsState()

    PullToRefreshBox(isRefreshing = refreshing && entries.isNotEmpty(), onRefresh = { vm.load() }) {
    Column(Modifier.fillMaxWidth().verticalScroll(rememberScrollState()).padding(bottom = 16.dp)) {
        ScreenTitle("Today", voice.greeting(greeting(), s.today?.displayName), attitude = true)
        // The server's one sentence for today, as under the website's greeting.
        s.today?.lede?.let { Text(it, Modifier.padding(horizontal = 24.dp).padding(bottom = 16.dp), style = MaterialTheme.typography.bodyLarge, color = look.muted) }
        val page = Modifier.padding(horizontal = 20.dp).padding(bottom = 24.dp)

        // The answer comes first, as on the website. It is read again when the logs behind it change.
        Column(page) { WhyCard(api, stamp = entries.values.sumOf { it.size }, onOpenTracker) }

        s.error?.let {
            Column(page) {
                Problem(it)
                PillButton("Try again", kind = ButtonKind.Secondary) { vm.load() }
            }
        }

        val next = buildList {
            unseenWrapped(context)?.let { add(Next("Your Bubbles Wrapped $it is open", "Take a look", "wrapped")) }
            nextVisit(s.today?.visits.orEmpty(), today)?.let { add(Next("Doctor visit", shortDate(it), "care")) }
            s.today?.windDown?.let { add(Next("Wind down", it, "winddown")) }
            if (s.today?.orbitQuestionWaiting == true) add(Next("Today's Orbit question is waiting", "Answer it", "orbit"))
        }
        if (next.isNotEmpty()) Column(page) {
            Eyebrow(voice.next)
            (if (all) next else next.take(1)).forEach { n -> ListRow(n.title, subtitle = n.line, dot = look.accent) { onOpenSection(n.open) } }
            if (next.size > 1) TextButton({ all = !all }) { Text(if (all) "Show one" else "${next.size - 1} more") }
        }

        val food = entries["nutrition"]
        val links = buildList {
            add(LinkLane("Meals", food?.count { it.day == today }?.takeIf { it > 0 }?.let { if (it == 1) "1 meal" else "$it meals" } ?: if (food == null) "Not loaded" else null, "Log", Hue.Peach) { onOpenTracker("nutrition") })
            if (menu.sections?.contains("cycle") == true && menu.cycleVisible) add(LinkLane("Cycle", s.today?.cycleDay?.let { "Day $it" }, "Open", Hue.Pink) { onOpenSection("cycle") })
        }
        LanesCard(api, repo, voice, links, onMore = { lane: Lane -> onOpenTracker(lane.slug) }, modifier = page)

        Column(page.clickable(onClickLabel = "Open Days") { onOpenDays() }) {
            Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween) {
                Eyebrow("Last 7 days")
                Text("Open Days", style = MaterialTheme.typography.labelMedium, color = look.accent)
            }
            Row(Modifier.fillMaxWidth().padding(top = 12.dp), horizontalArrangement = Arrangement.SpaceBetween) {
                ribbonDays(entries, today).forEach { day ->
                    Column(Modifier.semantics(mergeDescendants = true) { contentDescription = day.label }, horizontalAlignment = Alignment.CenterHorizontally) {
                        val dot = Modifier.size(26.dp)
                        Box(
                            if (day.level == 0) dot.border(1.dp, look.gap, CircleShape)
                            else dot.background(look.accent.copy(alpha = listOf(0f, 0.4f, 0.7f, 1f)[day.level]), CircleShape),
                        )
                        Text(day.short, style = MaterialTheme.typography.labelSmall, color = if (day.date == today) look.accent else look.muted)
                    }
                }
            }
        }
        Rule(Modifier.padding(horizontal = 20.dp))

        s.today?.takeIf { it.safetyNote.isNotBlank() }?.let {
            Text(it.safetyNote, Modifier.padding(horizontal = 24.dp, vertical = 16.dp), style = MaterialTheme.typography.bodySmall, color = look.muted)
        }
    }
    }
}
