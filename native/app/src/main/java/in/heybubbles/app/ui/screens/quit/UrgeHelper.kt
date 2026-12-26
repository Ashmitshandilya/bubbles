package `in`.heybubbles.app.ui.screens.quit

import androidx.compose.animation.core.animateFloatAsState
import androidx.compose.animation.core.tween
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Slider
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.key
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.geometry.CornerRadius
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.unit.dp
import kotlinx.coroutines.delay
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.put
import `in`.heybubbles.app.data.QuitPlan
import `in`.heybubbles.app.data.QuitState
import `in`.heybubbles.app.data.SURF_SECONDS
import `in`.heybubbles.app.data.clockLabel
import `in`.heybubbles.app.data.surf
import `in`.heybubbles.app.data.urgeBreath
import `in`.heybubbles.app.ui.components.Problem
import `in`.heybubbles.app.ui.components.Small
import `in`.heybubbles.app.ui.components.Body
import `in`.heybubbles.app.ui.components.ButtonKind
import `in`.heybubbles.app.ui.components.Chip
import `in`.heybubbles.app.ui.components.GapNote
import `in`.heybubbles.app.ui.components.PillButton
import `in`.heybubbles.app.ui.screens.calm.motionOff
import `in`.heybubbles.app.ui.screens.fitness.FitnessPage
import `in`.heybubbles.app.ui.theme.look

private val TOOLS = listOf("surf" to "Watch it", "breathe" to "Breathe", "wait" to "Wait ten minutes", "reasons" to "My reasons")

/** Watch the urge rise and fall, breathe, wait ten minutes, or read your own reasons. Then log it in a few taps if you want. */
@OptIn(ExperimentalLayoutApi::class)
@Composable
internal fun UrgeHelper(vm: QuitViewModel, state: QuitState, plan: QuitPlan, onClose: () -> Unit) {
    var tool by rememberSaveable { mutableStateOf("surf") }
    var logging by rememberSaveable { mutableStateOf(false) }
    var level by rememberSaveable { mutableIntStateOf(5) }
    var trigger by rememberSaveable { mutableStateOf<String?>(null) }
    var helped by rememberSaveable { mutableStateOf<String?>(null) }
    var problem by remember { mutableStateOf<String?>(null) }

    FitnessPage("Urge helper", "Private", onClose) {
        Body("An urge rises, peaks and passes, usually within a few minutes. You do not have to act on it.")
        FlowRow(horizontalArrangement = Arrangement.spacedBy(8.dp), verticalArrangement = Arrangement.spacedBy(4.dp)) {
            TOOLS.forEach { (id, label) -> Chip(label, tool == id) { tool = id } }
        }
        if (tool == "reasons") {
            if (plan.reasons.isEmpty()) GapNote("You have not written any reasons yet. You can add them in your plan.")
            else plan.reasons.forEach { Body("• $it") }
        } else key(tool) { UrgeTimer(tool) }
        if (tool != "reasons") plan.ifThen.firstOrNull()?.let { (w, t) -> Small("Your plan: if $w, then $t.") }

        if (!logging) {
            PillButton("Log this urge", kind = ButtonKind.Secondary) { logging = true }
            PillButton("Close", kind = ButtonKind.Quiet, onClick = onClose)
        } else {
            Text("How strong, from 1 to 10: $level", style = MaterialTheme.typography.titleSmall)
            Slider(level.toFloat(), { level = Math.round(it) }, Modifier.semantics { contentDescription = "How strong the urge is" }, valueRange = 1f..10f, steps = 8)
            Text("What set it off", style = MaterialTheme.typography.titleSmall)
            FlowRow(horizontalArrangement = Arrangement.spacedBy(8.dp), verticalArrangement = Arrangement.spacedBy(4.dp)) {
                state.triggers.forEach { t -> Chip(t.label, trigger == t.id) { trigger = if (trigger == t.id) null else t.id } }
            }
            Text("What helped", style = MaterialTheme.typography.titleSmall)
            FlowRow(horizontalArrangement = Arrangement.spacedBy(8.dp), verticalArrangement = Arrangement.spacedBy(4.dp)) {
                state.helped.forEach { t -> Chip(t.label, helped == t.id) { helped = if (helped == t.id) null else t.id } }
            }
            Problem(problem)
            PillButton(if (vm.busy) "Saving" else "Save", enabled = !vm.busy) {
                problem = null
                val body = buildJsonObject { put("habit", plan.habit); put("intensity", level); trigger?.let { put("trigger", it) }; helped?.let { put("helped", it) } }
                vm.write("POST", "/quit/urges", body, onProblem = { problem = it }) { onClose() }
            }
            PillButton("Not now", kind = ButtonKind.Quiet, onClick = onClose)
        }
    }
}

/** A countdown with a wave: it follows the urge, the breath or the ten minutes. Still when the phone's animations are off. */
@Composable
private fun UrgeTimer(tool: String) {
    var running by rememberSaveable { mutableStateOf(false) }
    var seconds by rememberSaveable { mutableIntStateOf(0) }
    val total = when (tool) { "wait" -> 600; "surf" -> SURF_SECONDS; else -> 60 }
    val over = seconds >= total
    LaunchedEffect(running) {
        while (running && seconds < total) { delay(1000); seconds++ }
        running = false
    }
    val (breathingIn, breathLeft) = urgeBreath(seconds)
    val (surfHeight, surfWords) = surf(seconds)
    val height = when {
        seconds == 0 && !running -> 0.2f
        tool == "surf" -> surfHeight
        tool == "breathe" -> if (breathingIn) 0.9f else 0.25f
        else -> (seconds / 600f).coerceAtMost(1f)
    }
    // Read where it is drawn, so the moving wave redraws without recomposing the screen every frame.
    val wave = animateFloatAsState(0.08f + 0.92f * height, tween(if (motionOff()) 0 else 1000), label = "wave")
    val fill = look.wash(look.accent)
    val frame = look.raised
    Canvas(Modifier.fillMaxWidth().height(140.dp)) {
        val corner = CornerRadius(22.dp.toPx())
        drawRoundRect(frame, cornerRadius = corner)
        val level = wave.value
        drawRoundRect(fill, Offset(0f, size.height * (1 - level)), Size(size.width, size.height * level), corner)
    }
    val words = when (tool) {
        "surf" -> if (running || seconds > 0) surfWords else "Sit comfortably and watch the urge like a wave. It rises, peaks and falls."
        "breathe" -> when {
            over -> "That was a minute of slow breathing. Notice how you feel."
            !running && seconds == 0 -> "Breathe in for four, out for six. One minute."
            breathingIn -> "Breathe in, $breathLeft"
            else -> "Breathe out slowly, $breathLeft"
        }
        else -> if (over) "Ten minutes. Many urges are gone by now. How does it feel?" else "Do something small for ten minutes: drink water, walk, wash your face. The urge may ease."
    }
    Text(clockLabel((total - seconds).coerceAtLeast(0)), style = MaterialTheme.typography.headlineMedium)
    Body(words)
    if (over) PillButton("Start again") { seconds = 0; running = true }
    else PillButton(if (running) "Pause" else if (seconds > 0) "Keep going" else "Start") { running = !running }
}
