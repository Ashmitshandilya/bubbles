package `in`.heybubbles.app.ui.screens.quit

import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.put
import `in`.heybubbles.app.data.Habit
import `in`.heybubbles.app.data.PlanForm
import `in`.heybubbles.app.data.QuitState
import `in`.heybubbles.app.data.blankForm
import `in`.heybubbles.app.data.bool
import `in`.heybubbles.app.data.planBody
import `in`.heybubbles.app.data.str
import `in`.heybubbles.app.ui.components.Problem
import `in`.heybubbles.app.ui.components.Body
import `in`.heybubbles.app.ui.components.ButtonKind
import `in`.heybubbles.app.ui.components.Callout
import `in`.heybubbles.app.ui.components.CheckRow
import `in`.heybubbles.app.ui.components.ChoiceChips
import `in`.heybubbles.app.ui.components.FieldRow
import `in`.heybubbles.app.ui.components.MultiChips
import `in`.heybubbles.app.ui.components.PillButton
import `in`.heybubbles.app.ui.screens.fitness.FitnessPage
import `in`.heybubbles.app.ui.theme.look

/** Make or change one plan. Typed words are checked on the server before they are kept; for alcohol the doctor line shows before any date. */
@Composable
internal fun PlanEditor(vm: QuitViewModel, state: QuitState, habit: Habit, onClose: (saved: Boolean) -> Unit) {
    val plan = state.plans.firstOrNull { it.habit == habit.id }
    var form by remember(habit.id) { mutableStateOf(blankForm(habit, plan)) }
    var problem by remember { mutableStateOf<String?>(null) }
    var safety by remember { mutableStateOf<List<String>?>(null) }
    var doctor by remember { mutableStateOf<List<String>>(emptyList()) }

    // Ask the server what the three answers mean as soon as they are all given.
    if (habit.id == "alcohol") LaunchedEffect(form.answers, form.daily) {
        if (form.answers.any { it == null }) return@LaunchedEffect
        val body = buildJsonObject { put("answers", JsonArray(form.answers.map { JsonPrimitive(it) })); put("daily", form.daily) }
        vm.audit(body) { reply ->
            doctor = if (reply.bool("doctor_first") == true) listOfNotNull(reply.str("line"), reply.str("watch")) else emptyList()
        }
    }

    FitnessPage("${habit.label} plan", "Private", { onClose(false) }) {
        if (habit.id in state.suggest && plan == null) Body("You told Bubbles you use tobacco, so it is first here. Nothing starts until you save.")
        ChoiceChips("What do you want?", habit.goals.map { it.id to it.label }, form.goal, { form = form.copy(goal = it) })
        if (habit.id == "tobacco") MultiChips("Which kind?", habit.forms.map { it.id to it.label }, form.forms.toSet(), { form = form.copy(forms = it.toList()) })
        if (habit.id == "porn") FieldRow("In your own words", form.goalText, { form = form.copy(goalText = it) }, hint = "For example: I want to watch less.", maxLength = 140)
        if (habit.id == "alcohol") {
            Text("Three short questions about alcohol", style = MaterialTheme.typography.titleMedium)
            state.audit.forEachIndexed { i, q ->
                ChoiceChips(q.text, q.options.mapIndexed { v, o -> v.toString() to o }, form.answers.getOrNull(i)?.toString().orEmpty(), { v ->
                    form = form.copy(answers = form.answers.mapIndexed { j, a -> if (j == i) v.toInt() else a })
                })
            }
            CheckRow("I drink every day", form.daily) { form = form.copy(daily = it) }
            if (doctor.isNotEmpty()) Callout(look.watch) { doctor.forEach { Text(it, style = MaterialTheme.typography.bodyMedium) } }
            if (form.goal == "cut_down") FieldRow("Units a week you are aiming for", form.unitsWeek, { form = form.copy(unitsWeek = it) }, number = true)
        }
        if (habit.id != "porn") {
            FieldRow("Rupees spent in a usual day (optional)", form.dailySpend, { form = form.copy(dailySpend = it) }, number = true, hint = "Used only to show money not spent, on days you check in on track.")
        }
        Reasons(form) { form = it }
        Text("If, then (optional)", style = MaterialTheme.typography.titleMedium)
        form.ifThen.forEachIndexed { i, pair ->
            FieldRow("If ${i + 1}", pair.first, { v -> form = form.copy(ifThen = form.ifThen.mapIndexed { j, x -> if (j == i) v to x.second else x }) }, hint = "If I finish lunch", maxLength = 140)
            FieldRow("Then ${i + 1}", pair.second, { v -> form = form.copy(ifThen = form.ifThen.mapIndexed { j, x -> if (j == i) x.first to v else x }) }, hint = "then I walk for five minutes", maxLength = 140)
        }
        if (form.ifThen.size < 3) PillButton("Add an if-then", kind = ButtonKind.Quiet) { form = form.copy(ifThen = form.ifThen + ("" to "")) }
        Problem(problem)
        safety?.let { lines ->
            Callout(look.urgent, urgent = true) {
                Text("This was not saved", style = MaterialTheme.typography.titleMedium)
                lines.forEach { Text(it, style = MaterialTheme.typography.bodyMedium) }
            }
        }
        PillButton(if (vm.busy) "Saving" else if (plan != null) "Save the plan" else "Start this plan", enabled = !vm.busy) {
            problem = null; safety = null
            vm.write("PUT", "/quit/plans/${habit.id}", planBody(habit.id, form), onProblem = { problem = it }, onSafety = { safety = it }) { onClose(true) }
        }
    }
}

@Composable
private fun Reasons(form: PlanForm, onChange: (PlanForm) -> Unit) {
    Text("Your reasons", style = MaterialTheme.typography.titleMedium)
    form.reasons.forEachIndexed { i, r ->
        FieldRow("Reason ${i + 1}", r, { v -> onChange(form.copy(reasons = form.reasons.mapIndexed { j, x -> if (j == i) v else x })) }, hint = "Why this matters to you", maxLength = 140)
    }
    if (form.reasons.size < 5) PillButton("Add a reason", kind = ButtonKind.Quiet) { onChange(form.copy(reasons = form.reasons + "")) }
}
