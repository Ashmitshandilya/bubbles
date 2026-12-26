package `in`.heybubbles.app.ui.screens.quit

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.unit.dp
import androidx.lifecycle.viewmodel.compose.viewModel
import `in`.heybubbles.app.data.Api
import `in`.heybubbles.app.data.QuitState
import `in`.heybubbles.app.ui.screens.dial
import `in`.heybubbles.app.ui.components.Problem
import `in`.heybubbles.app.ui.components.Small
import `in`.heybubbles.app.ui.components.Body
import `in`.heybubbles.app.ui.components.ButtonKind
import `in`.heybubbles.app.ui.components.Chip
import `in`.heybubbles.app.ui.components.GapNote
import `in`.heybubbles.app.ui.components.Heading
import `in`.heybubbles.app.ui.components.ListRow
import `in`.heybubbles.app.ui.components.PillButton
import `in`.heybubbles.app.ui.components.Section
import `in`.heybubbles.app.ui.components.Skeleton
import `in`.heybubbles.app.ui.screens.fitness.FitnessPage
import `in`.heybubbles.app.ui.theme.look

/**
 * Quit: a private plan to cut down or stop tobacco, alcohol or porn. Off until the person says yes. A slip is one small mark, never a
 * reset. The numbers and every sentence about safety come from the server. [urge] or [slip] open a habit's helper or slip note (Talk
 * links there).
 */
@OptIn(ExperimentalLayoutApi::class)
@Composable
fun QuitScreen(api: Api, onBack: () -> Unit, onOpenChoices: () -> Unit, urge: String? = null, slip: String? = null) {
    val vm = viewModel<QuitViewModel>(key = "quit${`in`.heybubbles.app.ui.LocalEpoch.current}") { QuitViewModel(api) }
    LaunchedEffect(Unit) { vm.load() }
    var pick by rememberSaveable { mutableStateOf(urge ?: slip) }
    var editing by rememberSaveable { mutableStateOf<String?>(null) }
    var helping by rememberSaveable { mutableStateOf(urge) }
    val state = vm.state
    val editHabit = state?.habits?.firstOrNull { it.id == editing }
    val helpPlan = state?.plans?.firstOrNull { it.habit == helping }

    if (state != null && editHabit != null) {
        PlanEditor(vm, state, editHabit, onClose = { saved -> if (saved) pick = editHabit.id; editing = null })
        return
    }
    if (state != null && helpPlan != null) {
        UrgeHelper(vm, state, helpPlan, onClose = { helping = null })
        return
    }

    FitnessPage(state?.name ?: "Quit", "Private", onBack) {
        Body("A plan to cut down or stop, at your pace. A slip is one small mark and never takes your progress away.")
        if (state == null) {
            if (vm.failed) {
                Body("Bubbles could not load this page. Check your connection and try again.")
                PillButton("Try again") { vm.load() }
            } else Skeleton(Modifier.fillMaxWidth().padding(vertical = 60.dp))
            return@FitnessPage
        }
        val purpose = state.consent
        if (purpose?.granted != true) {
            var problem by remember { mutableStateOf<String?>(null) }
            Section {
                Heading("Off for now")
                Body(purpose?.description ?: "Lets Bubbles keep a private plan for you.")
                Small(state.banner)
                PillButton("Turn on", enabled = purpose?.available == true) { problem = null; purpose?.let { p -> vm.turnOn(p) { problem = it } } }
                PillButton("Not now", kind = ButtonKind.Quiet, onClick = onBack)
                Problem(problem)
            }
            return@FitnessPage
        }

        val current = state.plans.firstOrNull { it.habit == pick } ?: state.plans.firstOrNull()
        Small(state.banner)
        state.hardWeek?.let { Body(it) }
        FlowRow(horizontalArrangement = Arrangement.spacedBy(8.dp), verticalArrangement = Arrangement.spacedBy(4.dp)) {
            state.plans.forEach { p -> Chip(state.habits.firstOrNull { it.id == p.habit }?.label ?: p.habit, p.habit == current?.habit) { pick = p.habit } }
        }
        state.habits.filter { h -> state.plans.none { it.habit == h.id } }.forEach { h ->
            PillButton("${if (state.plans.isEmpty()) "Start with" else "Add"} ${h.label.lowercase()}", kind = ButtonKind.Secondary) { editing = h.id }
        }
        if (state.plans.isEmpty()) {
            Section {
                GapNote("No plan yet.")
                Body("Choose one habit to start. ${if ("tobacco" in state.suggest) "You told Bubbles you use tobacco, so that is first in the list. " else ""}Nothing starts until you save a plan.")
            }
        }
        current?.let { plan ->
            PlanView(vm, state, plan, startSlip = slip == plan.habit, onUrge = { helping = plan.habit }, onEdit = { editing = plan.habit })
        }
        Settings(vm, state, onOpenChoices)
    }
}

@Composable
private fun Settings(vm: QuitViewModel, state: QuitState, onOpenChoices: () -> Unit) {
    val context = LocalContext.current
    var sure by remember { mutableStateOf(false) }
    var problem by remember { mutableStateOf<String?>(null) }
    fun run(method: String, path: String, body: kotlinx.serialization.json.JsonObject? = null) {
        problem = null
        vm.write(method, path, body, onProblem = { problem = it }) { sure = false }
    }
    val other = if (state.name == "Quit") "Habits" else "Quit"
    fun settings(shown: Boolean, name: String?) = kotlinx.serialization.json.buildJsonObject {
        put("shown", kotlinx.serialization.json.JsonPrimitive(shown))
        name?.let { put("name", kotlinx.serialization.json.JsonPrimitive(it)) }
    }
    Section {
        Heading("Help and privacy")
        Body("This stays private to you. It is never shown to a partner and never appears in a notification. Turn it off or delete everything in Your choices.")
        PillButton("Your choices", kind = ButtonKind.Quiet, onClick = onOpenChoices)
        Column {
            state.helplines.forEach { h ->
                // Helplines here are the server's fixed list and include long toll-free numbers.
                val number = h.number.filter { it.isDigit() || it == '+' }
                if (number.isEmpty()) Column(Modifier.padding(vertical = 8.dp)) { Body(h.name); Small(h.note) }
                else ListRow("${h.name}: ${h.number}", subtitle = h.note) { dial(context, number) }
            }
        }
        PillButton("Call it $other in the menu", kind = ButtonKind.Secondary, enabled = !vm.busy) { run("PUT", "/quit/settings", settings(true, other)) }
        PillButton(if (state.shown) "Hide from the menu" else "Show in the menu", kind = ButtonKind.Quiet, enabled = !vm.busy) {
            run("PUT", "/quit/settings", settings(!state.shown, null))
        }
        if (sure) PillButton("Yes, delete everything here", kind = ButtonKind.Danger, enabled = !vm.busy) { run("DELETE", "/quit") }
        else PillButton("Delete everything here", kind = ButtonKind.Quiet, enabled = !vm.busy) { sure = true }
        Problem(problem)
    }
}
