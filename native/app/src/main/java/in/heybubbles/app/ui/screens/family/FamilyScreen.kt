package `in`.heybubbles.app.ui.screens.family

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.dp
import androidx.lifecycle.viewmodel.compose.viewModel
import `in`.heybubbles.app.data.Api
import `in`.heybubbles.app.data.FamilyOverview
import `in`.heybubbles.app.ui.components.ButtonKind
import `in`.heybubbles.app.ui.components.CheckRow
import `in`.heybubbles.app.ui.components.Chip
import `in`.heybubbles.app.ui.components.GapNote
import `in`.heybubbles.app.ui.components.Heading
import `in`.heybubbles.app.ui.components.PillButton
import `in`.heybubbles.app.ui.components.Section
import `in`.heybubbles.app.ui.components.Skeleton
import `in`.heybubbles.app.ui.screens.fitness.FitnessPage
import `in`.heybubbles.app.ui.components.Body
import `in`.heybubbles.app.ui.components.Problem
import `in`.heybubbles.app.ui.components.Small

/** Caring for a parent: off until the carer says yes, up to two adults, and apart from the carer's own logs, insights and chat. */
@OptIn(ExperimentalLayoutApi::class)
@Composable
fun FamilyScreen(api: Api, onBack: () -> Unit, onOpenChoices: () -> Unit) {
    val vm = viewModel<FamilyViewModel>(key = "family${`in`.heybubbles.app.ui.LocalEpoch.current}") { FamilyViewModel(api) }
    LaunchedEffect(Unit) { vm.load() }
    var form by rememberSaveable { mutableStateOf<String?>(null) }
    val overview = vm.overview
    val view = vm.view

    val open = form
    if (open != null && overview != null && overview.consent?.granted == true) {
        if (open == "add") { PersonForm(vm, overview.options, null) { form = null }; return }
        if (view != null) { FamilyForm(vm, overview.options, view, open) { form = null }; return }
    }

    FitnessPage("Caring for a parent", "Kept apart from your own", onBack) {
        Body("A small record for someone you look after, kept apart from your own, and a clear summary to bring to their doctor.")
        if (overview == null) {
            if (vm.failed) {
                Body("Bubbles could not load this page. Check your connection and try again.")
                PillButton("Try again") { vm.load() }
            } else Skeleton(Modifier.fillMaxWidth().padding(vertical = 60.dp))
            return@FitnessPage
        }
        if (overview.consent?.granted != true) {
            Consent(vm, overview, onBack)
            return@FitnessPage
        }
        FlowRow(horizontalArrangement = Arrangement.spacedBy(8.dp), verticalArrangement = Arrangement.spacedBy(4.dp)) {
            overview.people.forEach { p -> Chip(p.name, p.id == vm.pick) { vm.choose(p.id) } }
        }
        if (overview.people.size < overview.options.maxPeople) {
            PillButton(if (overview.people.isEmpty()) "Add the first person" else "Add another person", kind = ButtonKind.Secondary) { form = "add" }
        }
        if (vm.failed) {
            Problem("Something did not load. Try again in a moment.")
            PillButton("Try again", kind = ButtonKind.Secondary) { vm.load() }
        }
        if (overview.people.isEmpty()) {
            Section {
                GapNote("No one added yet.")
                Body("You can keep notes for up to ${overview.options.maxPeople} adults you look after. Each person has to know and agree.")
            }
        } else if (view == null && !vm.failed) {
            Skeleton(Modifier.fillMaxWidth().padding(vertical = 60.dp))
        } else if (view != null && view.person.id == vm.pick) {
            PersonPanel(vm, overview.options, view) { form = it }
        }
        Small("Turn this off or delete everything in Your choices.")
        PillButton("Your choices", kind = ButtonKind.Quiet, onClick = onOpenChoices)
    }
}

/** The yes. It quotes the exact wording shown (the text hash) and asks for the promise that the person knows and agrees. */
@Composable
private fun Consent(vm: FamilyViewModel, overview: FamilyOverview, onBack: () -> Unit) {
    var sure by remember { mutableStateOf(false) }
    var problem by remember { mutableStateOf<String?>(null) }
    val purpose = overview.consent
    Section {
        Heading("Off for now")
        Body(purpose?.description ?: "Lets you keep a small, separate record for someone you care for.")
        if (overview.keptPeople > 0) {
            Body("Notes for ${if (overview.keptPeople == 1) "one person are" else "${overview.keptPeople} people are"} kept but hidden. Say yes again to open them, or delete them in Your choices.")
        }
        CheckRow("My parent knows I keep these notes and is fine with it.", sure) { sure = it }
        Problem(problem)
        PillButton("Turn on", enabled = sure && purpose?.available == true) { problem = null; purpose?.let { p -> vm.turnOn(p) { problem = it } } }
        PillButton("Not now", kind = ButtonKind.Quiet, onClick = onBack)
    }
}
