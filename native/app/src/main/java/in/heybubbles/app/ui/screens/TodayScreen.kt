package `in`.heybubbles.app.ui.screens

import `in`.heybubbles.app.ui.screens.wrapped.unseenWrapped
import `in`.heybubbles.app.ui.components.Heading
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.lazy.LazyRow
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.pulltorefresh.PullToRefreshBox
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.unit.dp
import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import androidx.lifecycle.viewmodel.compose.viewModel
import kotlinx.coroutines.async
import kotlinx.coroutines.coroutineScope
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch
import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import `in`.heybubbles.app.data.Api
import `in`.heybubbles.app.data.Association
import `in`.heybubbles.app.data.TodayBundle
import `in`.heybubbles.app.data.Entry
import `in`.heybubbles.app.data.Repo
import `in`.heybubbles.app.data.TrackerSpec
import `in`.heybubbles.app.data.Trackers
import `in`.heybubbles.app.data.dayLabel
import `in`.heybubbles.app.data.friendly
import `in`.heybubbles.app.ui.components.BubbleCard
import `in`.heybubbles.app.ui.components.ButtonKind
import `in`.heybubbles.app.ui.components.Eyebrow
import `in`.heybubbles.app.ui.components.GapNote
import `in`.heybubbles.app.ui.components.GapRing
import `in`.heybubbles.app.ui.components.ListRow
import `in`.heybubbles.app.ui.components.PillButton
import `in`.heybubbles.app.ui.components.ScreenTitle
import `in`.heybubbles.app.ui.components.Section
import `in`.heybubbles.app.ui.components.Skeleton
import `in`.heybubbles.app.ui.components.Tag
import `in`.heybubbles.app.ui.theme.Hue
import `in`.heybubbles.app.ui.theme.look
import java.time.LocalDate
import java.util.Calendar

data class TodayState(
    val loading: Boolean = true,
    val today: TodayBundle? = null,
    val patterns: List<Association> = emptyList(),
    val gaps: List<String> = emptyList(),
    val error: String? = null,
)

class TodayViewModel(private val api: Api, val repo: Repo) : ViewModel() {
    private val _state = MutableStateFlow(TodayState())
    val state: StateFlow<TodayState> = _state

    init {
        // Show the last known day at once, then replace it with the fresh one: the phone never opens on a blank "Getting your day ready".
        api.cachedToday()?.let { cached ->
            repo.seed(cached.trackers)
            _state.value = TodayState(loading = false, today = cached, gaps = cached.gaps)
        }
        load()
        // No separate load of every tracker: the one /today call carries the ones Today shows, and the Track screen loads the rest when it opens.
    }

    /** Pull to refresh: today's check-in, the patterns and every tracker. */
    fun refresh() {
        load()
    }

    fun load() {
        _state.update { it.copy(loading = it.today == null, error = null) }
        viewModelScope.launch {
            try {
                // One call carries the lede, the brief, the Orbit question and the profile; the patterns come beside it.
                val (bundle, assoc) = coroutineScope {
                    // Patterns are a bonus: if they fail, Today still works.
                    val patterns = async { runCatching { api.associations() }.getOrNull() }
                    api.today() to patterns.await()
                }
                repo.seed(bundle.trackers)
                _state.update {
                    TodayState(
                        loading = false, today = bundle,
                        patterns = assoc?.insights.orEmpty().take(3),
                        gaps = (assoc?.gaps.orEmpty().mapNotNull { g -> g.readable() } + bundle.gaps).distinct().take(4),
                    )
                }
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

private class Tile(val spec: TrackerSpec, val big: String?, val unit: String, val caption: String)

/** Today's three facts. A missing one says "Not logged", never a made-up zero or a "normal". */
private fun tiles(entries: Map<String, List<Entry>>): List<Tile> {
    val today = LocalDate.now()
    fun spec(slug: String) = Trackers.bySlug(slug)
    val sleep = entries["sleep"].orEmpty().firstOrNull { (it.number("duration") ?: 0.0) > 0 }
    val water = entries["hydration"].orEmpty().filter { it.day == today }.mapNotNull { it.number("volume") }
    val mood = entries["mood"].orEmpty().firstOrNull { it.number("mood") != null }
    return listOf(
        Tile(spec("sleep"), sleep?.number("duration")?.let { fmtNum(it) }, "h", sleep?.let { if (it.day == today || it.day == today.minusDays(1)) "last night" else it.dayLabel() } ?: "Not logged"),
        Tile(spec("hydration"), if (water.isEmpty()) null else fmtNum(water.sum()), "ml", if (water.isEmpty()) "Not logged today" else "today"),
        Tile(spec("mood"), mood?.number("mood")?.let { fmtNum(it) }, "/10", mood?.dayLabel() ?: "Not logged"),
    )
}

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun TodayScreen(api: Api, repo: Repo, onTalk: () -> Unit, onOpenTracker: (String) -> Unit, onOpenSection: (String) -> Unit) {
    val vm = viewModel<TodayViewModel>(key = "today${`in`.heybubbles.app.ui.LocalEpoch.current}") { TodayViewModel(api, repo) }
    val s by vm.state.collectAsState()
    val entries by repo.entries.collectAsState()
    val menu by repo.menu.collectAsState()
    val communityOpen by repo.communityOpen.collectAsState()
    val bodyMapOpen by repo.bodyMapOpen.collectAsState()

    val refreshing by repo.loading.collectAsState()
    PullToRefreshBox(isRefreshing = refreshing && entries.isNotEmpty(), onRefresh = { vm.refresh() }) {
    Column(Modifier.fillMaxWidth().verticalScroll(rememberScrollState()).padding(bottom = 16.dp)) {
        ScreenTitle("Today", greeting())

        unseenWrapped(LocalContext.current)?.let { year ->
            Column(Modifier.padding(horizontal = 24.dp).padding(bottom = 16.dp)) {
                ListRow("Your Bubbles Wrapped $year is open", subtitle = "Take a look", dot = look.accent) { onOpenSection("wrapped") }
            }
        }

        // What Today leads with, as on the website. It is read again when the logs behind it change.
        Column(Modifier.padding(horizontal = 20.dp).padding(bottom = 24.dp)) {
            WhyCard(api, stamp = entries.values.sumOf { it.size }, onOpenTracker)
        }

        Section(Modifier.padding(horizontal = 24.dp)) {
            Heading("Your check-in")
            when {
                s.loading -> Text("Getting your day ready…", style = MaterialTheme.typography.headlineSmall)
                s.error != null -> {
                    Text(s.error!!, style = MaterialTheme.typography.bodyLarge, color = MaterialTheme.colorScheme.error)
                    PillButton("Try again", kind = ButtonKind.Secondary) { vm.load() }
                }
                else -> {
                    Text(s.today?.lede ?: "Your Bubbles daily check-in", style = MaterialTheme.typography.headlineSmall)
                    PillButton("Tell Bubbles how you are", onClick = onTalk)
                }
            }
            s.today?.checked?.let { line -> Text(line, style = MaterialTheme.typography.bodyMedium, color = look.muted) }
        }

        Spacer(Modifier.height(20.dp))
        Row(Modifier.padding(horizontal = 20.dp), horizontalArrangement = Arrangement.spacedBy(10.dp)) {
            if (entries.isEmpty() && refreshing) repeat(3) { Skeleton(Modifier.weight(1f).height(96.dp)) } else tiles(entries).forEach { t ->
                BubbleCard(
                    Modifier.weight(1f).semantics { contentDescription = "${t.spec.title}: ${t.big?.let { it + " " + t.unit + ", " } ?: ""}${t.caption}. Opens details." },
                    onClick = { onOpenTracker(t.spec.slug) },
                ) {
                    Column(Modifier.padding(14.dp)) {
                        Eyebrow(t.spec.title, color = look.of(t.spec.hue))
                        if (t.big != null) {
                            Row(verticalAlignment = Alignment.Bottom, modifier = Modifier.padding(top = 6.dp)) {
                                Text(t.big, style = MaterialTheme.typography.headlineMedium)
                                Text(t.unit, Modifier.padding(start = 3.dp, bottom = 4.dp), style = MaterialTheme.typography.labelMedium, color = look.muted)
                            }
                        } else {
                            GapRing(Modifier.padding(vertical = 8.dp), 24.dp)
                        }
                        Text(t.caption, style = MaterialTheme.typography.labelSmall, color = look.muted)
                    }
                }
            }
        }

        Spacer(Modifier.height(24.dp))
        Heading("Quick log", Modifier.padding(horizontal = 24.dp))
        LazyRow(Modifier.padding(top = 8.dp), contentPadding = PaddingValues(horizontal = 24.dp), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            items(Trackers.all, key = { it.slug }) { spec -> PillButton(spec.title, kind = ButtonKind.Secondary, dot = look.of(spec.hue)) { onOpenTracker(spec.slug) } }
        }

        // Explore: the server decides which sections this person sees (Cycle is hidden for some profiles). Until it answers, Cycle stays hidden.
        val explore = buildList {
            s.today?.windDown?.let { add(Explore("winddown", "Wind down", it, Hue.Sky)) }
            add(Explore("orbit", "Orbit", if (s.today?.orbitQuestionWaiting == true) "Today's question is waiting" else "Your closest people", Hue.Violet))
            add(Explore("mind", "Mind", "Check in, breathe, journal", Hue.Peach))
            add(Explore("calm", "Calm", "Breathe, wind down, sleep sounds", Hue.Sky))
            if (menu.quitShown) add(Explore("quit", menu.quitName, "Cut down or stop, privately", Hue.Mint))
            if (menu.sections?.contains("cycle") == true) add(Explore("cycle", "Cycle", "Where you are in it", Hue.Pink))
            add(Explore("patterns", "Patterns", "What your logs say", Hue.Violet))
            if (menu.sections?.contains("care") == true) add(Explore("care", "Care", "Get ready for a visit", Hue.Mint))
            if (menu.sections?.contains("fitness") == true) add(Explore("fitness", "Fitness", "Food, meals, workouts", Hue.Sky))
            if (bodyMapOpen) add(Explore("body", "Body map", "See it in 3D", Hue.Violet))
            if (communityOpen) add(Explore("community", "Community", "Ask or share, kindly", Hue.Amber))
        }
        Section(Modifier.padding(horizontal = 24.dp).padding(top = 24.dp)) {
            Heading("Explore")
            Column {
                explore.forEach { e -> ListRow(e.title, subtitle = e.subtitle, dot = look.of(e.hue)) { onOpenSection(e.id) } }
            }
        }

        if (s.patterns.isNotEmpty()) {
            Section(Modifier.padding(horizontal = 24.dp).padding(top = 24.dp)) {
                Heading("Patterns in your logs")
                s.patterns.forEach { p -> PatternNote(p) }
            }
        }

        // Missing data is a gap, never "healthy": say what Bubbles doesn't know yet.
        if (s.gaps.isNotEmpty()) {
            Section(Modifier.padding(horizontal = 24.dp).padding(top = 24.dp)) {
                Heading("Not enough yet")
                s.gaps.forEach { GapNote(it) }
            }
        }

        s.today?.takeIf { it.safetyNote.isNotBlank() }?.let {
            Text(
                it.safetyNote,
                Modifier.padding(horizontal = 24.dp, vertical = 16.dp), style = MaterialTheme.typography.bodySmall, color = look.muted,
            )
        }
    }    }
}

private class Explore(val id: String, val title: String, val subtitle: String, val hue: Hue)

@Composable
private fun PatternNote(p: Association) {
    Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
        if (p.strength.isNotBlank()) Tag(p.strength.replaceFirstChar { it.uppercase() } + " link", look.of(Hue.Violet))
        Text(p.text, style = MaterialTheme.typography.bodyLarge)
    }
}
