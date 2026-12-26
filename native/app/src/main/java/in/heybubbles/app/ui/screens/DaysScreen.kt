package `in`.heybubbles.app.ui.screens

import android.view.HapticFeedbackConstants
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.gestures.detectTapGestures
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.aspectRatio
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.ModalBottomSheet
import androidx.compose.material3.Slider
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.drawscope.DrawScope
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.platform.LocalView
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.semantics.stateDescription
import androidx.compose.ui.text.drawText
import androidx.compose.ui.text.rememberTextMeasurer
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import kotlinx.coroutines.launch
import `in`.heybubbles.app.data.Api
import `in`.heybubbles.app.data.Association
import `in`.heybubbles.app.data.Entry
import `in`.heybubbles.app.data.Lane
import `in`.heybubbles.app.data.MONTH_DAYS
import `in`.heybubbles.app.data.Month
import `in`.heybubbles.app.data.MonthDay
import `in`.heybubbles.app.data.Repo
import `in`.heybubbles.app.data.Trackers
import `in`.heybubbles.app.data.Voice
import `in`.heybubbles.app.data.buildMonth
import `in`.heybubbles.app.data.daySentence
import `in`.heybubbles.app.data.friendly
import `in`.heybubbles.app.data.longDay
import `in`.heybubbles.app.data.markShare
import `in`.heybubbles.app.data.text
import `in`.heybubbles.app.data.wrappedWindow
import `in`.heybubbles.app.ui.components.ButtonKind
import `in`.heybubbles.app.ui.components.Chip
import `in`.heybubbles.app.ui.components.Eyebrow
import `in`.heybubbles.app.ui.components.GapNote
import `in`.heybubbles.app.ui.components.ListRow
import `in`.heybubbles.app.ui.components.PillButton
import `in`.heybubbles.app.ui.components.Problem
import `in`.heybubbles.app.ui.components.ScreenTitle
import `in`.heybubbles.app.ui.components.Skeleton
import `in`.heybubbles.app.ui.components.Tag
import `in`.heybubbles.app.ui.theme.Hue
import `in`.heybubbles.app.ui.theme.look
import java.time.LocalDate
import kotlin.math.PI
import kotlin.math.atan2
import kotlin.math.cos
import kotlin.math.hypot
import kotlin.math.sin

private const val DEGREES = 270f / MONTH_DAYS   // the wheel runs three quarters round; the lane names stand in the last quarter
private val RINGS = listOf(132f, 110f, 88f, 66f)   // inner radius of each lane in a 320 box, outside first
private const val BAND = 18f

/** Your last 30 days as a wheel or as rows: four lanes, one mark a day. A day with nothing is drawn as a gap, never zero. */
@Composable
fun DaysScreen(api: Api, repo: Repo, onOpenTracker: (String) -> Unit, onOpenSection: (String) -> Unit) {
    val entries by repo.entries.collectAsState()
    var patterns by remember { mutableStateOf<List<Association>>(emptyList()) }
    var gaps by remember { mutableStateOf<List<String>>(emptyList()) }
    val cached = remember { api.cachedToday() }
    LaunchedEffect(Unit) {
        repo.loadMissing()
        // Patterns are a bonus: if they fail, the month still works.
        runCatching { api.associations() }.getOrNull()?.let { found ->
            patterns = found.insights.take(3)
            gaps = found.gaps.mapNotNull { it.readable() }
        }
    }
    val voice = Voice(look.dark)
    var rows by rememberSaveable { mutableStateOf(false) }
    var picked by rememberSaveable { mutableIntStateOf(MONTH_DAYS - 1) }
    var sheet by rememberSaveable { mutableStateOf(false) }
    val view = LocalView.current
    val month = remember(entries) { buildMonth(entries, LocalDate.now()) }
    val day = month.days[picked]
    fun pick(i: Int) {
        val next = i.coerceIn(0, MONTH_DAYS - 1)
        if (next != picked) { picked = next; view.performHapticFeedback(HapticFeedbackConstants.CLOCK_TICK) }
    }

    Column(Modifier.fillMaxWidth().verticalScroll(rememberScrollState()).padding(bottom = 16.dp)) {
        ScreenTitle("Days", "Your last 30 days", attitude = true)
        val page = Modifier.padding(horizontal = 20.dp)
        Row(page, horizontalArrangement = Arrangement.spacedBy(8.dp), verticalAlignment = Alignment.CenterVertically) {
            Chip("Wheel", !rows) { rows = false }
            Chip("Rows", rows) { rows = true }
            Box(Modifier.weight(1f))
            TextButton({ onOpenSection("track") }) { Text("All trackers") }
        }
        if (Lane.entries.none { it.slug in entries }) {
            Skeleton(page.fillMaxWidth().height(300.dp))
        } else {
            if (rows) Rows(month, picked, ::pick, page) else Wheel(month, picked, ::pick, onOpen = { sheet = true }, modifier = page)
            Row(page, verticalAlignment = Alignment.CenterVertically) {
                TextButton({ pick(picked - 1) }, Modifier.semantics { contentDescription = "Day before" }, enabled = picked > 0) { Text("‹") }
                Slider(
                    picked.toFloat(), { pick(Math.round(it)) }, Modifier.weight(1f).semantics { contentDescription = "Day"; stateDescription = "${longDay(day.date)}. ${daySentence(day)}" },
                    valueRange = 0f..(MONTH_DAYS - 1).toFloat(),
                )
                TextButton({ pick(picked + 1) }, Modifier.semantics { contentDescription = "Day after" }, enabled = picked < MONTH_DAYS - 1) { Text("›") }
            }
            Column(page, verticalArrangement = Arrangement.spacedBy(6.dp)) {
                Text(longDay(day.date), style = MaterialTheme.typography.titleLarge)
                Lane.entries.forEach { lane ->
                    val value = day.values[lane]
                    Row(Modifier.fillMaxWidth()) {
                        Text(lane.label, Modifier.weight(1f), style = MaterialTheme.typography.bodyLarge, color = look.of(lane.hue))
                        Text(
                            if (value != null) lane.text(value) else if (lane in day.unknown) "not shown" else "not logged",
                            style = MaterialTheme.typography.bodyLarge, color = if (value != null) look.ink else look.muted,
                        )
                    }
                }
                PillButton("Open this day", kind = ButtonKind.Secondary) { sheet = true }
            }
        }

        Column(page.padding(top = 24.dp)) {
            Eyebrow(voice.ask)
            ListRow("Am I sleeping enough?", dot = look.of(Hue.Violet)) { onOpenTracker("sleep") }
            ListRow("When do headaches happen?", dot = look.of(Hue.Alert)) { onOpenTracker("symptoms") }
            ListRow("What moves together?", dot = look.of(Hue.Sky)) { onOpenSection("patterns") }
            val wrapped = wrappedWindow(LocalDate.now())
            if (wrapped.open) ListRow("Your Wrapped ${wrapped.year}", subtitle = "A look back at your days with Bubbles", dot = look.accent) { onOpenSection("wrapped") }
            val bodyMap by repo.bodyMapOpen.collectAsState()
            if (bodyMap) ListRow("Body map", subtitle = "See it in 3D", dot = look.of(Hue.Mint)) { onOpenSection("body") }
        }

        if (patterns.isNotEmpty()) Column(page.padding(top = 24.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
            Eyebrow("Patterns in your logs")
            patterns.forEach { p ->
                if (p.strength.isNotBlank()) Tag(p.strength.replaceFirstChar { it.uppercase() } + " link", look.of(Hue.Violet))
                Text(p.text, style = MaterialTheme.typography.bodyLarge)
            }
        }
        cached?.checked?.let { Text(it, page.padding(top = 16.dp), style = MaterialTheme.typography.bodyMedium, color = look.muted) }

        // Missing data is a gap, never "healthy": say what Bubbles doesn't know yet.
        val missing = (gaps + cached?.gaps.orEmpty()).distinct().take(4)
        if (missing.isNotEmpty()) Column(page.padding(top = 24.dp)) {
            Eyebrow("Not enough yet")
            missing.forEach { GapNote(it) }
        }
    }

    if (sheet) DaySheet(api, repo, day, entries) { sheet = false }
}

@Composable
private fun Wheel(month: Month, picked: Int, onPick: (Int) -> Unit, onOpen: () -> Unit, modifier: Modifier) {
    val look = look
    val measurer = rememberTextMeasurer()
    val names = MaterialTheme.typography.labelSmall.copy(color = look.muted)
    val hub = MaterialTheme.typography.titleLarge.copy(color = look.ink)
    val picker = androidx.compose.runtime.rememberUpdatedState(onPick)
    val opener = androidx.compose.runtime.rememberUpdatedState(onOpen)
    Box(modifier.fillMaxWidth().aspectRatio(1f)) {
        Canvas(
            Modifier.fillMaxWidth().aspectRatio(1f)
                .semantics { contentDescription = "Your last 30 days as a wheel. Use the slider below to hear each day." }
                .pointerInput(Unit) {
                    detectTapGestures { at ->
                        val dx = at.x - size.width / 2f
                        val dy = at.y - size.height / 2f
                        if (hypot(dx, dy) < 52f * size.width / 320f) opener.value() else {
                            val angle = ((atan2(dx, -dy) * 180 / PI.toFloat()) + 360f) % 360f
                            if (angle < 270f) picker.value((angle / DEGREES).toInt())
                        }
                    }
                },
        ) {
            val u = size.width / 320f
            month.days.forEachIndexed { i, d ->
                val from = i * DEGREES + 0.7f
                val sweep = DEGREES - 1.4f
                Lane.entries.forEachIndexed { ring, lane ->
                    val value = d.values[lane]
                    val r = RINGS[ring]
                    if (value != null) {
                        band(u, r, BAND, from, sweep, look.of(lane.hue).copy(alpha = 0.16f))
                        band(u, r, BAND * markShare(value, month.top.getValue(lane)), from, sweep, look.of(lane.hue))
                    } else if (lane !in d.unknown) {
                        drawCircle(look.gap, 1.6f * u, polar(u, r + BAND / 2, from + sweep / 2))
                    }
                }
            }
            band(u, 62f, 91f, picked * DEGREES, DEGREES, look.ink.copy(alpha = 0.14f))
            Lane.entries.forEachIndexed { ring, lane ->
                val text = measurer.measure(lane.label, names)
                drawText(text, topLeft = Offset(150f * u - text.size.width, (160f - RINGS[ring] - BAND / 2) * u - text.size.height / 2f))
            }
            drawCircle(look.surface, 50f * u, center)
            drawCircle(look.accent, 50f * u, center, style = Stroke(1.dp.toPx()))
            val label = measurer.measure("${month.days[picked].date.dayOfMonth} ${month.days[picked].date.month.getDisplayName(java.time.format.TextStyle.SHORT, java.util.Locale.getDefault())}", hub)
            drawText(label, topLeft = Offset(center.x - label.size.width / 2f, center.y - label.size.height / 2f))
        }
    }
}

private fun DrawScope.polar(u: Float, r: Float, degrees: Float): Offset {
    val a = degrees * PI.toFloat() / 180f
    return Offset(center.x + r * u * sin(a), center.y - r * u * cos(a))
}

/** A ring segment from radius [inner] outwards by [width], starting at [from] degrees clockwise from the top. */
private fun DrawScope.band(u: Float, inner: Float, width: Float, from: Float, sweep: Float, colour: androidx.compose.ui.graphics.Color) {
    val r = (inner + width / 2) * u
    drawArc(colour, from - 90f, sweep, useCenter = false, topLeft = center - Offset(r, r), size = Size(r * 2, r * 2), style = Stroke(width * u))
}

@Composable
private fun Rows(month: Month, picked: Int, onPick: (Int) -> Unit, modifier: Modifier) {
    Column(modifier, verticalArrangement = Arrangement.spacedBy(14.dp)) {
        Lane.entries.forEach { lane ->
            Column {
                Text("${lane.label}: ${month.logged.getValue(lane)} of $MONTH_DAYS days", style = MaterialTheme.typography.titleSmall)
                Row(Modifier.fillMaxWidth().height(48.dp).padding(top = 4.dp), horizontalArrangement = Arrangement.spacedBy(2.dp), verticalAlignment = Alignment.Bottom) {
                    month.days.forEachIndexed { i, d ->
                        val value = d.values[lane]
                        val gap = value == null && lane !in d.unknown
                        Box(
                            Modifier.weight(1f).fillMaxHeight()
                                .background(if (i == picked) look.ink.copy(alpha = 0.14f) else androidx.compose.ui.graphics.Color.Transparent)
                                .clickable { onPick(i) },
                            contentAlignment = Alignment.BottomCenter,
                        ) {
                            if (value != null) Box(Modifier.fillMaxWidth().fillMaxHeight(markShare(value, month.top.getValue(lane))).background(look.of(lane.hue), RoundedCornerShape(3.dp)))
                            else if (gap) Box(Modifier.fillMaxWidth().height(6.dp).border(1.dp, look.gap, RoundedCornerShape(3.dp)))
                        }
                    }
                }
            }
        }
    }
}

/** One day's own logs, each with Remove. */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
private fun DaySheet(api: Api, repo: Repo, day: MonthDay, entries: Map<String, List<Entry>>, onClose: () -> Unit) {
    val scope = rememberCoroutineScope()
    var remove by remember { mutableStateOf<Pair<String, String>?>(null) }
    var problem by remember { mutableStateOf<String?>(null) }
    ModalBottomSheet(onDismissRequest = onClose) {
        Column(Modifier.fillMaxWidth().verticalScroll(rememberScrollState()).navigationBarsPadding().padding(horizontal = 24.dp).padding(bottom = 16.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
            Text(longDay(day.date), style = MaterialTheme.typography.headlineSmall)
            Text(daySentence(day), style = MaterialTheme.typography.bodyMedium, color = look.muted)
            Trackers.all.forEach { spec ->
                entries[spec.slug].orEmpty().filter { it.day == day.date }.forEach { e ->
                    Row(Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically) {
                        Column(Modifier.weight(1f)) {
                            Text(spec.title, style = MaterialTheme.typography.titleSmall, color = look.of(spec.hue))
                            Text(spec.line(e), style = MaterialTheme.typography.bodyMedium)
                        }
                        TextButton({ remove = spec.slug to e.id }, Modifier.semantics { contentDescription = "Remove ${spec.title}" }) { Text("Remove") }
                    }
                }
            }
            Problem(problem)
        }
    }
    remove?.let { (slug, id) ->
        AlertDialog(
            onDismissRequest = { remove = null },
            title = { Text("Remove this entry?") },
            text = { Text("It is deleted from your record.") },
            confirmButton = {
                TextButton({
                    remove = null
                    problem = null
                    scope.launch { try { api.deleteEntry(slug, id); repo.reload(slug) } catch (e: Exception) { problem = e.friendly() } }
                }) { Text("Remove") }
            },
            dismissButton = { TextButton({ remove = null }) { Text("Keep it") } },
        )
    }
}
