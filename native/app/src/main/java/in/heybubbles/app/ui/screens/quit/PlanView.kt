package `in`.heybubbles.app.ui.screens.quit

import androidx.compose.foundation.Canvas
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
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
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.PathEffect
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.put
import `in`.heybubbles.app.data.CalendarDay
import `in`.heybubbles.app.data.QuitPlan
import `in`.heybubbles.app.data.QuitState
import `in`.heybubbles.app.data.SlipReply
import `in`.heybubbles.app.data.dayLabel
import `in`.heybubbles.app.data.fmtNum
import `in`.heybubbles.app.data.gapWords
import `in`.heybubbles.app.data.leadingBlanks
import `in`.heybubbles.app.data.moneyWords
import `in`.heybubbles.app.data.parseSlip
import `in`.heybubbles.app.data.ringWords
import `in`.heybubbles.app.data.shortDay
import `in`.heybubbles.app.data.unitsWords
import `in`.heybubbles.app.ui.components.Problem
import `in`.heybubbles.app.ui.components.Small
import `in`.heybubbles.app.ui.components.Body
import `in`.heybubbles.app.ui.components.ButtonKind
import `in`.heybubbles.app.ui.components.Callout
import `in`.heybubbles.app.ui.components.Chip
import `in`.heybubbles.app.ui.components.Eyebrow
import `in`.heybubbles.app.ui.components.FieldRow
import `in`.heybubbles.app.ui.components.GapNote
import `in`.heybubbles.app.ui.components.Heading
import `in`.heybubbles.app.ui.components.PillButton
import `in`.heybubbles.app.ui.components.Section
import `in`.heybubbles.app.ui.theme.Hue
import `in`.heybubbles.app.ui.theme.look

/** A number with its name and what it counts; no number is said as a gap, never as zero. */
@Composable
private fun Readout(label: String, value: String?, note: String, gap: String = "Not known yet") {
    Column(verticalArrangement = Arrangement.spacedBy(2.dp)) {
        Eyebrow(label)
        if (value != null) Text(value, style = MaterialTheme.typography.headlineMedium) else GapNote(gap)
        Small(note)
    }
}

/** A ring that only fills: days on track out of the days in the month. A slip takes nothing from it. */
@Composable
private fun Ring(value: Float, words: String) {
    val track = look.lineStrong
    val fill = look.accent
    Column(Modifier.fillMaxWidth().clearAndSetSemantics { contentDescription = words }, horizontalAlignment = Alignment.CenterHorizontally) {
        Canvas(Modifier.size(132.dp)) {
            val w = 9.dp.toPx()
            val box = Size(size.width - w, size.height - w)
            drawArc(track, 0f, 360f, false, Offset(w / 2, w / 2), box, style = Stroke(w))
            if (value > 0) drawArc(fill, -90f, 360f * value, false, Offset(w / 2, w / 2), box, style = Stroke(w, cap = StrokeCap.Round))
        }
        Text(words, style = MaterialTheme.typography.titleSmall, textAlign = TextAlign.Center, modifier = Modifier.padding(top = 8.dp))
    }
}

/** One plan: the ring, today's tap, the urge helper, the month, what was reached and the person's own reasons. */
@OptIn(ExperimentalLayoutApi::class)
@Composable
internal fun PlanView(vm: QuitViewModel, state: QuitState, plan: QuitPlan, startSlip: Boolean, onUrge: () -> Unit, onEdit: () -> Unit) {
    var problem by remember(plan.habit) { mutableStateOf<String?>(null) }
    // From a Talk link the kind words were already said there, so only the one-tap note is asked.
    var slip by remember(plan.habit) { mutableStateOf(if (startSlip) SlipReply("", "", "What came just before it?") else null) }
    var units by rememberSaveable(plan.habit) { mutableStateOf("") }
    var removing by remember(plan.habit) { mutableStateOf(false) }
    val p = plan.progress

    plan.notes.forEach { Callout(look.watch) { Text(it, style = MaterialTheme.typography.bodyMedium) } }

    Section {
        Heading("This month")
        Ring(p.ring, ringWords(p))
        Readout("Longest run", "${p.longestRun} ${if (p.longestRun == 1) "day" else "days"}", "Days in a row you checked in on track")
        moneyWords(p.moneySaved)?.let { Readout("Money not spent", it, "From your own price, on days you checked in on track") }
        if (plan.habit == "alcohol") Readout("This week", p.unitsWeek?.let { "${fmtNum(it)} units" }, unitsWords(p), "No units logged")
        gapWords(p).takeIf { it.isNotEmpty() }?.let { GapNote(it) }
        plan.timeline?.let { Body(it) }
        plan.riskWindow?.let { Body(it) }
    }

    Section {
        Heading("Today")
        FlowRow(horizontalArrangement = Arrangement.spacedBy(8.dp), verticalArrangement = Arrangement.spacedBy(4.dp)) {
            state.statuses.forEach { s ->
                Chip(s.label, p.today == s.id) {
                    problem = null
                    val count = units.trim().replace(',', '.').toDoubleOrNull()?.takeIf { plan.habit == "alcohol" && it.isFinite() }
                    val body = buildJsonObject { put("habit", plan.habit); put("status", s.id); count?.let { put("count", it) } }
                    vm.write("POST", "/quit/checkin", body, onProblem = { problem = it }) { slip = parseSlip(it) }
                }
            }
        }
        if (plan.habit == "alcohol") FieldRow("Units today (optional)", units, { units = it }, number = true, hint = "One small 30 ml peg is about one unit")
        Problem(problem)
        slip?.let { said ->
            Callout(look.of(Hue.Mint)) {
                if (said.reply.isNotEmpty()) Text(said.reply, style = MaterialTheme.typography.titleSmall)
                if (said.next.isNotEmpty()) Text(said.next, style = MaterialTheme.typography.bodyMedium)
                Text(said.ask, style = MaterialTheme.typography.bodyMedium)
                FlowRow(horizontalArrangement = Arrangement.spacedBy(8.dp), verticalArrangement = Arrangement.spacedBy(4.dp)) {
                    state.triggers.forEach { t ->
                        Chip(t.label, false) {
                            val body = buildJsonObject { put("habit", plan.habit); put("trigger", t.id) }
                            vm.write("POST", "/quit/slip-note", body, onProblem = { problem = it }) { slip = null }
                        }
                    }
                }
                PillButton("Skip", kind = ButtonKind.Quiet) { slip = null }
            }
        }
        PillButton("I have an urge right now", onClick = onUrge)
    }

    Section {
        Heading("The month")
        MonthGrid(plan.calendar)
        Small("A filled dot is a day on track. A small ring is a slip. A dashed one is a day you did not check in.")
    }

    if (p.milestones.isNotEmpty()) {
        Section {
            Heading("Reached")
            p.milestones.forEach { m ->
                Column {
                    Text("${m.word} · ${shortDay(m.date)}", style = MaterialTheme.typography.titleSmall)
                    m.fact?.let { Small(it) }
                }
            }
            Small("Reached stays reached, whatever happens next.")
        }
    }

    Section {
        Heading("Your plan")
        val goal = state.habits.firstOrNull { it.id == plan.habit }?.goals?.firstOrNull { it.id == plan.goal }?.label ?: plan.goal
        Body(goal + (plan.goalText?.let { ": $it" } ?: ""))
        if (plan.reasons.isNotEmpty()) {
            Text("Your reasons", style = MaterialTheme.typography.titleSmall)
            plan.reasons.forEach { Body("• $it") }
        }
        if (plan.ifThen.isNotEmpty()) {
            Text("If, then", style = MaterialTheme.typography.titleSmall)
            plan.ifThen.forEach { (w, t) -> Body("• If $w, then $t.") }
        }
        PillButton("Change the plan", kind = ButtonKind.Secondary, onClick = onEdit)
        // Removing a plan deletes its log, so it takes a second tap.
        if (removing) PillButton("Yes, remove this plan and its log", kind = ButtonKind.Danger) { vm.write("DELETE", "/quit/plans/${plan.habit}", onProblem = { problem = it }) }
        else PillButton("Remove this plan", kind = ButtonKind.Quiet) { removing = true }
    }
}

@Composable
private fun MonthGrid(days: List<CalendarDay>) {
    val cells: List<CalendarDay?> = List(leadingBlanks(days.firstOrNull()?.date)) { null } + days
    Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
        cells.chunked(7).forEach { week ->
            Row(Modifier.fillMaxWidth()) {
                for (i in 0 until 7) Box(Modifier.weight(1f), contentAlignment = Alignment.Center) { week.getOrNull(i)?.let { Day(it) } }
            }
        }
    }
}

@Composable
private fun Day(d: CalendarDay) {
    val accent = look.accent
    val watch = look.watch
    val gap = look.gap
    val said = dayLabel(d)
    Column(Modifier.clearAndSetSemantics { contentDescription = said }, horizontalAlignment = Alignment.CenterHorizontally, verticalArrangement = Arrangement.spacedBy(2.dp)) {
        Small("${d.date.takeLast(2).toIntOrNull() ?: ""}")
        Canvas(Modifier.size(14.dp)) {
            val r = size.minDimension / 2 - 1.dp.toPx()
            val line = 2.dp.toPx()
            when (d.state) {
                "on_track" -> drawCircle(accent)
                "urge" -> { drawCircle(accent, r, alpha = 0.45f); drawCircle(accent, r, style = Stroke(line)) }
                "slip" -> drawCircle(watch, r * 0.65f, style = Stroke(line))
                else -> drawCircle(gap, r, style = Stroke(line, pathEffect = PathEffect.dashPathEffect(floatArrayOf(3.dp.toPx(), 2.dp.toPx()))))
            }
        }
    }
}
