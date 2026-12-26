package `in`.heybubbles.app.ui.screens

import android.os.Build
import android.view.HapticFeedbackConstants
import android.view.View
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalView
import androidx.compose.ui.semantics.LiveRegionMode
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.liveRegion
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.unit.dp
import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import androidx.lifecycle.viewmodel.compose.viewModel
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch
import `in`.heybubbles.app.data.Api
import `in`.heybubbles.app.data.Choice
import `in`.heybubbles.app.data.Lane
import `in`.heybubbles.app.data.Repo
import `in`.heybubbles.app.data.Shortcut
import `in`.heybubbles.app.data.Voice
import `in`.heybubbles.app.data.choices
import `in`.heybubbles.app.data.friendly
import `in`.heybubbles.app.data.todayValue
import `in`.heybubbles.app.ui.components.ButtonKind
import `in`.heybubbles.app.ui.components.Dot
import `in`.heybubbles.app.ui.components.Eyebrow
import `in`.heybubbles.app.ui.components.PillButton
import `in`.heybubbles.app.ui.components.Rule
import `in`.heybubbles.app.ui.theme.Hue
import `in`.heybubbles.app.ui.theme.look
import java.time.LocalDate

val Lane.hue: Hue get() = when (this) { Lane.Sleep -> Hue.Violet; Lane.Mood -> Hue.Pink; Lane.Water -> Hue.Sky; Lane.Movement -> Hue.Amber }

/** What the last tap did. [undo] is the new entry's id; absent when there is nothing to take back. */
data class LaneNote(val text: String, val lane: Lane? = null, val undo: String? = null, val error: Boolean = false)

data class LaneLogState(val busy: Boolean = false, val note: LaneNote? = null, val used: Set<String> = emptySet())

/** Saving and undoing one quick log: Today's lanes and Tell's tray share it. */
class LaneLogViewModel(private val api: Api, private val repo: Repo) : ViewModel() {
    private val _state = MutableStateFlow(LaneLogState())
    val state: StateFlow<LaneLogState> = _state

    fun clear() = _state.update { it.copy(note = null) }

    private fun run(block: suspend () -> LaneNote, failed: (Exception) -> String) {
        if (_state.value.busy) return
        _state.update { it.copy(busy = true, note = null) }
        viewModelScope.launch {
            val note = try { block() } catch (e: Exception) { LaneNote(failed(e), error = true) }
            _state.update { it.copy(busy = false, note = note) }
        }
    }

    fun save(lane: Lane, choice: Choice, voice: Voice, saved: () -> Unit) = run({
        var id: String? = null
        val sent = repo.save(lane.slug, choice.body) { id = it }
        if (sent) repo.reload(lane.slug)
        saved()
        LaneNote(if (sent) voice.saved(lane, choice.said) else "Kept on this phone: ${choice.said}. It sends when you're back online.", lane, id)
    }) { it.friendly() }

    fun undo(lane: Lane, id: String) = run({
        api.deleteEntry(lane.slug, id)
        repo.reload(lane.slug)
        LaneNote("Removed.", lane)
    }) { "That couldn't be removed. You can delete it on its page." }

    /** A shortcut is a draft: nothing is saved until it is tapped. */
    fun tap(shortcut: Shortcut) = run({
        val n = api.tapShortcut(shortcut.id)
        _state.update { it.copy(used = it.used + shortcut.id) }
        listOf("sleep", "mood", "hydration", "activity", "nutrition").forEach { repo.reload(it) }
        LaneNote(if (n == 1) "Logged 1 entry." else if (n > 1) "Logged $n entries." else "Logged.")
    }) { it.friendly() }
}

@Composable
fun laneLog(api: Api, repo: Repo, where: String): LaneLogViewModel =
    viewModel(key = "lanes$where${`in`.heybubbles.app.ui.LocalEpoch.current}") { LaneLogViewModel(api, repo) }

/** The phone's short "done" tap. */
fun View.confirmTap() {
    performHapticFeedback(if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) HapticFeedbackConstants.CONFIRM else HapticFeedbackConstants.VIRTUAL_KEY)
}

/** The values to tap for one lane. A second night's sleep would add to the first, so a logged night is changed on its page instead. */
@OptIn(ExperimentalLayoutApi::class)
@Composable
fun LaneChoices(lane: Lane, done: Boolean, vm: LaneLogViewModel, voice: Voice, onMore: () -> Unit, onSaved: () -> Unit) {
    val s by vm.state.collectAsState()
    val view = LocalView.current
    val blocked = lane == Lane.Sleep && done
    Column(Modifier.fillMaxWidth().padding(bottom = 8.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
        Text(if (blocked) "Last night is already logged." else lane.question, style = MaterialTheme.typography.titleSmall)
        FlowRow(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            if (!blocked) lane.choices(LocalDate.now()).forEach { choice ->
                PillButton(choice.label, kind = ButtonKind.Secondary, enabled = !s.busy) { view.confirmTap(); vm.save(lane, choice, voice) { onSaved() } }
            }
            PillButton(if (blocked) "Change it" else "More detail", kind = ButtonKind.Quiet) { onMore() }
        }
    }
}

@Composable
fun LaneStatus(vm: LaneLogViewModel) {
    val s by vm.state.collectAsState()
    val note = s.note ?: return
    Row(Modifier.fillMaxWidth().semantics { liveRegion = LiveRegionMode.Polite }, verticalAlignment = Alignment.CenterVertically) {
        Text(note.text, Modifier.weight(1f), style = MaterialTheme.typography.bodyMedium, color = if (note.error) MaterialTheme.colorScheme.error else look.muted)
        val id = note.undo
        val lane = note.lane
        if (id != null && lane != null) TextButton({ vm.undo(lane, id) }, enabled = !s.busy) { Text("Undo") }
    }
}

/** A lane that opens its page's form instead of logging here (meals, cycle). */
data class LinkLane(val label: String, val value: String?, val action: String, val hue: Hue, val open: () -> Unit)

@Composable
private fun LaneLine(name: String, value: String?, hue: Hue, onClick: () -> Unit, trailing: @Composable () -> Unit = {}) {
    Row(Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically) {
        Row(Modifier.weight(1f).heightIn(min = 52.dp).clickable(role = Role.Button, onClick = onClick), verticalAlignment = Alignment.CenterVertically) {
            Dot(look.of(hue), 10.dp, Modifier.padding(end = 12.dp))
            Text(name, Modifier.weight(1f), style = MaterialTheme.typography.titleMedium)
            Text(value ?: "Not logged", Modifier.padding(start = 8.dp), style = MaterialTheme.typography.bodyMedium, color = if (value != null) look.ink else look.muted)
        }
        trailing()
    }
}

/** Today's lanes: what is logged or "Not logged", and logging it in place: open a lane, tap a value, done. */
@Composable
fun LanesCard(
    api: Api, repo: Repo, voice: Voice, links: List<LinkLane>, onMore: (Lane) -> Unit, modifier: Modifier = Modifier,
) {
    val vm = laneLog(api, repo, "today")
    val s by vm.state.collectAsState()
    val entries by repo.entries.collectAsState()
    val view = LocalView.current
    var open by rememberSaveable { mutableStateOf<Lane?>(null) }
    val today = LocalDate.now()
    Column(modifier.fillMaxWidth()) {
        Eyebrow(voice.lanes)
        Text(voice.laneHint, style = MaterialTheme.typography.bodySmall, color = look.muted)
        Lane.entries.forEach { lane ->
            val list = entries[lane.slug]
            val value = list?.let { lane.todayValue(it, today) }
            LaneLine(lane.label, if (list == null) "Not loaded" else value, lane.hue, onClick = { open = if (open == lane) null else lane; vm.clear() }) {
                if (lane == Lane.Water) PillButton("+250 ml", Modifier.padding(start = 10.dp), kind = ButtonKind.Secondary, enabled = !s.busy) {
                    view.confirmTap(); vm.save(lane, lane.choices(today).first { it.label == "250 ml" }, voice) {}
                }
            }
            if (open == lane) LaneChoices(lane, value != null, vm, voice, onMore = { onMore(lane) }) { open = null }
            Rule()
        }
        links.forEach { l ->
            LaneLine(l.label, l.value, l.hue, onClick = l.open) { Text(l.action, Modifier.padding(start = 10.dp), style = MaterialTheme.typography.labelMedium, color = look.accent) }
            Rule()
        }
        LaneStatus(vm)
    }
}

/** Tell's tray: log in a tap without typing. Lanes save here; food, symptoms and the period need a form, so they open it. */
@OptIn(ExperimentalLayoutApi::class)
@Composable
fun Tray(api: Api, repo: Repo, voice: Voice, turn: Int, shortcuts: List<Shortcut>, cycle: Boolean, onOpenTracker: (String) -> Unit, onOpenCycle: () -> Unit) {
    val vm = laneLog(api, repo, "tray")
    val s by vm.state.collectAsState()
    val entries by repo.entries.collectAsState()
    var open by rememberSaveable { mutableStateOf<Lane?>(null) }
    // A new message moves on: the last tap's line goes.
    LaunchedEffect(turn) { vm.clear() }
    Column(Modifier.fillMaxWidth().padding(horizontal = 16.dp)) {
        open?.let { lane ->
            LaneChoices(lane, entries[lane.slug]?.let { lane.todayValue(it, LocalDate.now()) } != null, vm, voice, onMore = { onOpenTracker(lane.slug) }) { open = null }
        }
        LaneStatus(vm)
        androidx.compose.foundation.lazy.LazyRow(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            Lane.entries.forEach { lane -> item { PillButton(lane.label, kind = ButtonKind.Secondary, dot = look.of(lane.hue)) { open = if (open == lane) null else lane; vm.clear() } } }
            item { PillButton("Food", kind = ButtonKind.Secondary) { onOpenTracker("nutrition") } }
            item { PillButton("Symptom", kind = ButtonKind.Secondary) { onOpenTracker("symptoms") } }
            if (cycle) item { PillButton("Period", kind = ButtonKind.Secondary) { onOpenCycle() } }
            shortcuts.filter { it.id !in s.used }.forEach { item ->
                item { PillButton(if (item.detail.isBlank()) item.label else "${item.label}: ${item.detail}", kind = ButtonKind.Secondary, enabled = !s.busy) { vm.tap(item) } }
            }
        }
    }
}
