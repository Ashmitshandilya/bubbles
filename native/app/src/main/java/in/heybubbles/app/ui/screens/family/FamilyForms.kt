package `in`.heybubbles.app.ui.screens.family

import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import java.time.LocalDate
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.put
import `in`.heybubbles.app.data.FamilyOptions
import `in`.heybubbles.app.data.FamilyPerson
import `in`.heybubbles.app.data.PersonForm
import `in`.heybubbles.app.data.PersonView
import `in`.heybubbles.app.data.READING_LABEL
import `in`.heybubbles.app.data.READING_TYPES
import `in`.heybubbles.app.data.ReadingForm
import `in`.heybubbles.app.data.SKIP_REASONS
import `in`.heybubbles.app.data.SUGAR_WHEN
import `in`.heybubbles.app.data.medicineBody
import `in`.heybubbles.app.data.personBody
import `in`.heybubbles.app.data.personProblem
import `in`.heybubbles.app.data.readingBody
import `in`.heybubbles.app.data.readingProblem
import `in`.heybubbles.app.data.symptomBody
import `in`.heybubbles.app.data.visitBody
import `in`.heybubbles.app.ui.components.ButtonKind
import `in`.heybubbles.app.ui.components.Callout
import `in`.heybubbles.app.ui.components.CheckRow
import `in`.heybubbles.app.ui.components.ChoiceChips
import `in`.heybubbles.app.ui.components.DateField
import `in`.heybubbles.app.ui.components.FieldRow
import `in`.heybubbles.app.ui.components.MultiChips
import `in`.heybubbles.app.ui.components.PillButton
import `in`.heybubbles.app.ui.components.TimeField
import `in`.heybubbles.app.ui.screens.fitness.FitnessPage
import `in`.heybubbles.app.ui.components.Body
import `in`.heybubbles.app.ui.components.Problem
import `in`.heybubbles.app.ui.components.Small
import `in`.heybubbles.app.ui.theme.look

/** What a form has to show after a try: the safety answer (the text was not saved) or a plain problem. */
private class Answer {
    var problem by mutableStateOf<String?>(null)
    var safety by mutableStateOf<List<String>?>(null)

    fun send(vm: FamilyViewModel, method: String, path: String, body: JsonObject, onSaved: (PersonView?) -> Unit) {
        problem = null
        safety = null
        vm.write(method, path, body, onProblem = { problem = it }, onSafety = { safety = it }, onSaved = onSaved)
    }
}

@Composable
private fun Foot(vm: FamilyViewModel, answer: Answer, label: String, onSave: () -> Unit) {
    Problem(answer.problem)
    answer.safety?.let { lines ->
        Callout(look.urgent, urgent = true) {
            Text("This was not saved", style = MaterialTheme.typography.titleMedium)
            lines.forEach { Text(it, style = MaterialTheme.typography.bodyMedium) }
        }
    }
    PillButton(if (vm.busy) "Saving" else label, enabled = !vm.busy, onClick = onSave)
}

/** Add a person, or change the details of one already there. */
@Composable
internal fun PersonForm(vm: FamilyViewModel, options: FamilyOptions, person: FamilyPerson?, onClose: () -> Unit) {
    var f by remember {
        mutableStateOf(person?.let { PersonForm(it.name, it.ageBand, it.sex, it.conditions.map { c -> c.id }, it.note.orEmpty()) } ?: PersonForm())
    }
    val answer = remember { Answer() }
    FitnessPage(if (person == null) "Add a person" else "Change ${person.name}", "Caring for a parent", onClose) {
        FieldRow("Name or role", f.name, { f = f.copy(name = it) }, hint = "Like Mum, Papa or Nani. Up to 24 letters.", maxLength = 24)
        ChoiceChips("Age band", options.ageBands.map { it to it.replace("-", " to ") }, f.ageBand, { f = f.copy(ageBand = it) }, hint = "Adults only (18 and over).")
        ChoiceChips("Sex", options.sexes.map { it.id to it.label }, f.sex, { f = f.copy(sex = it) })
        MultiChips("What their doctor has already told the family (optional)", options.conditions.map { it.id to it.label }, f.conditions.toSet(), { f = f.copy(conditions = it.toList()) })
        FieldRow("A short note (optional)", f.note, { f = f.copy(note = it) }, hint = "Not for emergencies. For chest pain, trouble breathing, fainting or a stroke sign, call 112.", maxLength = 200)
        if (person == null) CheckRow("${f.name.trim().ifEmpty { "My parent" }} knows I keep these notes and is fine with it.", f.attested) { f = f.copy(attested = it) }
        Foot(vm, answer, if (person == null) "Add this person" else "Save changes") {
            val problem = personProblem(f, person == null)
            if (problem != null) answer.problem = problem
            else if (person == null) answer.send(vm, "POST", "/family/people", personBody(f, true)) { v -> vm.load(v?.person?.id); onClose() }
            else answer.send(vm, "PUT", "/family/people/${person.id}", personBody(f, false)) { onClose() }
        }
    }
}

/** Every other form for one person. [which] is its name, with what it needs after a bar. */
@Composable
internal fun FamilyForm(vm: FamilyViewModel, options: FamilyOptions, view: PersonView, which: String, onClose: () -> Unit) {
    val person = view.person
    val parts = which.split("|")
    when (parts[0]) {
        "edit" -> PersonForm(vm, options, person, onClose)
        "reading" -> ReadingPage(vm, options, person, parts.getOrElse(1) { "bp" }, onClose)
        "symptom" -> SymptomPage(vm, options, person, onClose)
        "visit" -> VisitPage(vm, person, onClose)
        "question" -> QuestionPage(vm, person, onClose)
        "medicine" -> MedicinePage(vm, person, onClose)
        "skip" -> SkipPage(vm, options, view, parts.getOrElse(1) { "" }, parts.getOrElse(2) { "" }, onClose)
        "summary" -> SummaryScreen(vm, person, parts.getOrElse(1) { "30" }.toIntOrNull() ?: 30, onClose)
        "remove" -> RemovePage(vm, person, onClose)
        else -> onClose()
    }
}

private fun path(person: FamilyPerson, rest: String) = "/family/people/${person.id}/$rest"

@Composable
private fun ReadingPage(vm: FamilyViewModel, options: FamilyOptions, person: FamilyPerson, start: String, onClose: () -> Unit) {
    var f by remember { mutableStateOf(ReadingForm(start, LocalDate.now().toString())) }
    val answer = remember { Answer() }
    FitnessPage("A reading for ${person.name}", "Caring for a parent", onClose) {
        ChoiceChips("What was measured", READING_TYPES.map { it to READING_LABEL.getValue(it) }, f.type, { f = f.copy(type = it); answer.problem = null })
        when (f.type) {
            "bp" -> {
                FieldRow("Top number", f.systolic, { f = f.copy(systolic = it) }, number = true, suffix = "mmHg")
                FieldRow("Bottom number", f.diastolic, { f = f.copy(diastolic = it) }, number = true, suffix = "mmHg")
            }
            "sugar" -> {
                FieldRow("Blood sugar", f.value, { f = f.copy(value = it) }, number = true)
                ChoiceChips("Unit", listOf("mg/dL" to "mg/dL", "mmol/L" to "mmol/L"), f.unit, { f = f.copy(unit = it) })
                ChoiceChips("When was it taken?", options.sugarWhen.map { it to (SUGAR_WHEN[it] ?: it) }, f.whenTaken, { f = f.copy(whenTaken = it) })
            }
            "weight" -> FieldRow("Weight", f.kg, { f = f.copy(kg = it) }, number = true, suffix = "kg")
            else -> FieldRow("Pulse", f.bpm, { f = f.copy(bpm = it) }, number = true, suffix = "per minute")
        }
        DateField("Day", f.date, { f = f.copy(date = it) })
        TimeField("Time", f.time, { f = f.copy(time = it) })
        Small("Leave the time empty for now.")
        Foot(vm, answer, "Save reading") {
            val problem = readingProblem(f)
            if (problem != null) answer.problem = problem else answer.send(vm, "POST", path(person, "entries"), readingBody(f)) { onClose() }
        }
    }
}

@Composable
private fun SymptomPage(vm: FamilyViewModel, options: FamilyOptions, person: FamilyPerson, onClose: () -> Unit) {
    var symptom by remember { mutableStateOf("") }
    var note by remember { mutableStateOf("") }
    val answer = remember { Answer() }
    FitnessPage("What you noticed in ${person.name}", "Caring for a parent", onClose) {
        ChoiceChips("Symptoms", options.symptoms.map { it.id to it.label }, symptom, { symptom = it })
        FieldRow("A short note (optional)", note, { note = it }, maxLength = 200)
        Foot(vm, answer, "Save") {
            if (symptom.isEmpty()) answer.problem = "Choose what you noticed."
            else answer.send(vm, "POST", path(person, "entries"), symptomBody(symptom, note, LocalDate.now().toString())) { onClose() }
        }
    }
}

@Composable
private fun VisitPage(vm: FamilyViewModel, person: FamilyPerson, onClose: () -> Unit) {
    var who by remember { mutableStateOf("") }
    var note by remember { mutableStateOf("") }
    var date by remember { mutableStateOf(LocalDate.now().toString()) }
    val answer = remember { Answer() }
    FitnessPage("A visit for ${person.name}", "Caring for a parent", onClose) {
        FieldRow("Who they saw", who, { who = it }, maxLength = 80)
        DateField("Day", date, { date = it })
        FieldRow("What was said (optional)", note, { note = it }, maxLength = 400)
        Foot(vm, answer, "Save visit") {
            if (who.isBlank() && note.isBlank()) answer.problem = "Add who they saw or a short note."
            else answer.send(vm, "POST", path(person, "entries"), visitBody(who, note, date)) { onClose() }
        }
    }
}

@Composable
private fun QuestionPage(vm: FamilyViewModel, person: FamilyPerson, onClose: () -> Unit) {
    var text by remember { mutableStateOf("") }
    val answer = remember { Answer() }
    FitnessPage("A question for the next visit", "Caring for a parent", onClose) {
        Body("What do you want to ask ${person.name}'s doctor?")
        FieldRow("Your question", text, { text = it }, maxLength = 200)
        Foot(vm, answer, "Save question") {
            if (text.isBlank()) answer.problem = "Write the question first."
            else answer.send(vm, "POST", path(person, "questions"), buildJsonObject { put("text", text.trim()) }) { onClose() }
        }
    }
}

@Composable
private fun MedicinePage(vm: FamilyViewModel, person: FamilyPerson, onClose: () -> Unit) {
    var name by remember { mutableStateOf("") }
    var dose by remember { mutableStateOf("") }
    var asNeeded by remember { mutableStateOf(false) }
    var times by remember { mutableStateOf(listOf("08:00")) }
    val answer = remember { Answer() }
    FitnessPage("A medicine for ${person.name}", "Caring for a parent", onClose) {
        FieldRow("Medicine", name, { name = it }, maxLength = 120)
        FieldRow("Dose (optional)", dose, { dose = it }, hint = "As written on the pack or by the doctor", maxLength = 80)
        ChoiceChips("How often", listOf("set" to "At set times", "needed" to "Only when needed"), if (asNeeded) "needed" else "set", { asNeeded = it == "needed" })
        if (!asNeeded) {
            Text("Times each day", style = MaterialTheme.typography.titleSmall)
            times.forEachIndexed { i, t ->
                TimeField("Time ${i + 1}", t, { v -> times = times.mapIndexed { j, x -> if (j == i) v else x } })
                if (times.size > 1) PillButton("Remove time ${i + 1}", kind = ButtonKind.Quiet) { times = times.filterIndexed { j, _ -> j != i } }
            }
            if (times.size < 8) PillButton("Add a time", kind = ButtonKind.Secondary) { times = times + "20:00" }
        }
        Small("Bubbles keeps what you enter. It never changes a dose or suggests a medicine.")
        Foot(vm, answer, "Save medicine") {
            if (name.isBlank()) answer.problem = "Enter the name of the medicine."
            else if (!asNeeded && times.all { it.isEmpty() }) answer.problem = "Add at least one time."
            else answer.send(vm, "POST", path(person, "medicines"), medicineBody(name, dose, asNeeded, times)) { onClose() }
        }
    }
}

@Composable
private fun SkipPage(vm: FamilyViewModel, options: FamilyOptions, view: PersonView, scheduleId: String, time: String, onClose: () -> Unit) {
    var reason by remember { mutableStateOf("other") }
    val answer = remember { Answer() }
    val name = view.doses.firstOrNull { it.scheduleId == scheduleId && it.time == time }?.name
    FitnessPage(name?.let { "Skipped: $it" } ?: "Skipped", "Caring for a parent", onClose) {
        ChoiceChips("Why it was skipped", options.skipReasons.map { it to (SKIP_REASONS[it] ?: it) }, reason, { reason = it })
        Small("No judgement. If a medicine is causing problems, mention it to the doctor or pharmacist.")
        Foot(vm, answer, "Save") {
            val body = buildJsonObject { put("schedule_id", scheduleId); put("time", time); put("status", "skipped"); put("reason", reason) }
            answer.send(vm, "POST", path(view.person, "doses"), body) { onClose() }
        }
    }
}

@Composable
private fun RemovePage(vm: FamilyViewModel, person: FamilyPerson, onClose: () -> Unit) {
    var problem by remember { mutableStateOf<String?>(null) }
    FitnessPage("Remove ${person.name}?", "Caring for a parent", onClose) {
        Body("This deletes everything about ${person.name}: the details, readings, medicines, symptoms, visits, questions and any reminders. It cannot be undone.")
        Problem(problem)
        PillButton(if (vm.busy) "Removing" else "Delete everything about ${person.name}", kind = ButtonKind.Danger, enabled = !vm.busy) {
            problem = null
            vm.write("DELETE", "/family/people/${person.id}", onProblem = { problem = it }) { vm.load(null); onClose() }
        }
        PillButton("Keep", kind = ButtonKind.Secondary, onClick = onClose)
    }
}
