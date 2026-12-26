package `in`.heybubbles.app.ui.screens.family

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.dp
import java.time.LocalDate
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.put
import `in`.heybubbles.app.data.Attention
import `in`.heybubbles.app.data.FamilyOptions
import `in`.heybubbles.app.data.PersonView
import `in`.heybubbles.app.data.READING_LABEL
import `in`.heybubbles.app.data.READING_TYPES
import `in`.heybubbles.app.data.SERIES_UNIT
import `in`.heybubbles.app.data.clock12
import `in`.heybubbles.app.data.entryRef
import `in`.heybubbles.app.data.readingSeries
import `in`.heybubbles.app.data.shortDay
import `in`.heybubbles.app.data.splitReading
import `in`.heybubbles.app.ui.components.ButtonKind
import `in`.heybubbles.app.ui.components.Callout
import `in`.heybubbles.app.ui.components.Chip
import `in`.heybubbles.app.ui.components.DayChart
import `in`.heybubbles.app.ui.components.Eyebrow
import `in`.heybubbles.app.ui.components.GapNote
import `in`.heybubbles.app.ui.components.Heading
import `in`.heybubbles.app.ui.components.PillButton
import `in`.heybubbles.app.ui.components.Section
import `in`.heybubbles.app.ui.components.Body
import `in`.heybubbles.app.ui.components.Problem
import `in`.heybubbles.app.ui.components.Small
import `in`.heybubbles.app.ui.theme.Hue
import `in`.heybubbles.app.ui.theme.look

/** The server's words as they came. An urgent card says what to do first; a "soon" card is calmer. */
@Composable
private fun AttentionCard(a: Attention) {
    Callout(if (a.urgent) look.urgent else look.watch, urgent = a.urgent) {
        Text(a.title, style = MaterialTheme.typography.titleMedium)
        a.what?.let { what -> Small(what + (a.date?.let { ", ${shortDay(it)}${a.time?.let { t -> " ${clock12(t)}" }.orEmpty()}" }.orEmpty())) }
        Text(a.action, style = MaterialTheme.typography.bodyLarge)
        a.lines.forEach { Text("• $it", style = MaterialTheme.typography.bodyMedium) }
        a.reason?.let { Small(it) }
    }
}

/** One saved line with a way to take it back. */
@Composable
private fun Entry(title: String, detail: String, enabled: Boolean, onRemove: () -> Unit) {
    Row(Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically) {
        Column(Modifier.weight(1f).padding(vertical = 6.dp)) {
            Text(title, style = MaterialTheme.typography.titleSmall)
            if (detail.isNotEmpty()) Small(detail)
        }
        PillButton("Remove", kind = ButtonKind.Quiet, enabled = enabled, onClick = onRemove)
    }
}

/** One person: what needs attention first, today's medicines, the latest readings (a missing one is a gap) and everything noted. */
@OptIn(ExperimentalLayoutApi::class)
@Composable
internal fun PersonPanel(vm: FamilyViewModel, options: FamilyOptions, view: PersonView, open: (String) -> Unit) {
    val person = view.person
    val base = "/family/people/${person.id}"
    var chart by rememberSaveable { mutableStateOf("bp") }
    var problem by remember(person.id) { mutableStateOf<String?>(null) }
    fun remove(path: String) { problem = null; vm.write("DELETE", "$base/$path", onProblem = { problem = it }) }
    fun given(scheduleId: String, time: String?) {
        problem = null
        val body = buildJsonObject { put("schedule_id", scheduleId); time?.let { put("time", it) }; put("status", "given") }
        vm.write("POST", "$base/doses", body, onProblem = { problem = it })
    }

    Problem(problem)
    view.attention.forEach { AttentionCard(it) }

    Section {
        Heading("Today's medicines")
        if (view.medicines.isEmpty()) {
            GapNote("No medicines added yet.")
            PillButton("Add a medicine", kind = ButtonKind.Secondary) { open("medicine") }
        } else {
            view.doses.forEach { d ->
                Column {
                    Text(d.name + (d.doseLabel?.let { ", $it" } ?: ""), style = MaterialTheme.typography.titleSmall)
                    Small(clock12(d.time) + when (d.status) { "taken" -> " · Given"; "skipped" -> " · Skipped"; else -> "" })
                    if (d.status != "taken" && d.status != "skipped") FlowRow(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                        PillButton("Given", enabled = !vm.busy) { given(d.scheduleId, d.time) }
                        PillButton("Skip", kind = ButtonKind.Secondary, enabled = !vm.busy) { open("skip|${d.scheduleId}|${d.time}") }
                    }
                }
            }
            view.asNeeded.forEach { m ->
                Column {
                    Text(m.name + (m.doseLabel?.let { ", $it" } ?: ""), style = MaterialTheme.typography.titleSmall)
                    Small("Only when needed" + if (m.takenToday > 0) ". Given ${m.takenToday} ${if (m.takenToday == 1) "time" else "times"} today." else ".")
                    PillButton("Given now", kind = ButtonKind.Secondary, enabled = !vm.busy) { given(m.scheduleId, null) }
                }
            }
            if (view.doses.isEmpty() && view.asNeeded.isEmpty()) GapNote("Nothing is scheduled for today.")
        }
    }

    Section {
        Heading("Readings")
        PillButton("Add a reading") { open("reading|bp") }
        READING_TYPES.forEach { t ->
            val r = view.latest[t]
            Column {
                Eyebrow(READING_LABEL.getValue(t), color = look.of(Hue.Sky))
                if (r != null) {
                    val (value, unit) = splitReading(r.text)
                    Row(verticalAlignment = Alignment.Bottom) {
                        Text(value, style = MaterialTheme.typography.headlineMedium)
                        Text(unit, Modifier.padding(start = 4.dp, bottom = 4.dp), style = MaterialTheme.typography.labelMedium, color = look.muted)
                    }
                    Small(shortDay(r.date) + (if (r.time.isNotEmpty()) ", ${clock12(r.time)}" else "") + when (r.level) { "urgent" -> ". Needs urgent care."; "soon" -> ". Worth a mention."; else -> "" })
                } else {
                    GapNote("No reading yet")
                    PillButton("Add one", kind = ButtonKind.Quiet) { open("reading|$t") }
                }
            }
        }
        FlowRow(horizontalArrangement = Arrangement.spacedBy(8.dp), verticalArrangement = Arrangement.spacedBy(4.dp)) {
            READING_TYPES.forEach { t -> Chip(READING_LABEL.getValue(t), chart == t) { chart = t } }
        }
        val series = readingSeries(chart, view.recent, LocalDate.now())
        val count = series.count { it != null }
        Text("${READING_LABEL.getValue(chart)}, last 30 days", style = MaterialTheme.typography.titleSmall)
        if (count == 0) GapNote("No reading in these 30 days.") else {
            DayChart(series, look.accent)
            val values = series.filterNotNull()
            Small("${SERIES_UNIT.getValue(chart)}. Lowest ${`in`.heybubbles.app.data.fmtNum(values.min())}, highest ${`in`.heybubbles.app.data.fmtNum(values.max())}. $count of 30 days have a reading.")
        }
        view.recent.take(6).forEach { r ->
            Entry(r.text, shortDay(r.date) + if (r.time.isNotEmpty()) ", ${clock12(r.time)}" else "", !vm.busy) { remove("entries/${entryRef(r.date, r.id)}") }
        }
    }

    Section {
        Heading("What you noticed")
        PillButton("Add", kind = ButtonKind.Secondary) { open("symptom") }
        if (view.symptoms.isEmpty()) GapNote("Nothing noted yet. That is not the same as nothing happening.")
        view.symptoms.take(6).forEach { s -> Entry(s.label, shortDay(s.date) + (s.note?.let { ". $it" } ?: ""), !vm.busy) { remove("entries/${entryRef(s.date, s.id)}") } }
    }

    Section {
        Heading("Medicines")
        PillButton("Add", kind = ButtonKind.Secondary) { open("medicine") }
        if (view.medicines.isEmpty()) GapNote("No medicines added yet.")
        view.medicines.forEach { m -> Entry(m.name + (m.doseLabel?.let { ", $it" } ?: ""), m.describe, !vm.busy) { remove("medicines/${m.id}") } }
        Small("Bubbles keeps what you enter. It never changes a dose or suggests a medicine.")
    }

    Section {
        Heading("Visits")
        PillButton("Add a visit", kind = ButtonKind.Secondary) { open("visit") }
        if (view.visits.isEmpty()) GapNote("No visits noted yet.")
        view.visits.take(5).forEach { v -> Entry(v.who ?: "A visit", shortDay(v.date) + (v.note?.let { ". $it" } ?: ""), !vm.busy) { remove("entries/${entryRef(v.date, v.id)}") } }
        Heading("Questions for the next visit")
        PillButton("Add a question", kind = ButtonKind.Secondary) { open("question") }
        if (view.questions.isEmpty()) GapNote("No questions yet.")
        view.questions.forEach { q -> Entry(q.text, "", !vm.busy) { remove("questions/${q.id}") } }
    }

    Section {
        Heading("A summary for the doctor")
        Body("Readings with ${person.name}'s own trend, the medicines and how often they were given, what you noticed, visits and your questions. It is a page you can print or save as a PDF.")
        options.summaryDays.forEachIndexed { i, d -> PillButton("Last $d days", kind = if (i == 0) ButtonKind.Primary else ButtonKind.Secondary) { open("summary|$d") } }
    }

    Section {
        Heading("About ${person.name}")
        Small(listOf(person.ageBand.replace("-", " to "), person.sexLabel, person.conditions.joinToString(", ") { it.label }).filter { it.isNotEmpty() }.joinToString(" · "))
        person.note?.let { Small(it) }
        PillButton("Change details", kind = ButtonKind.Secondary) { open("edit") }
        PillButton("Remove ${person.name}", kind = ButtonKind.Quiet) { open("remove") }
        Small("Notes you keep here stay apart from your own. They are not used in your insights, your chat or by any outside AI.")
    }
}
