package `in`.heybubbles.app.ui.screens.calm

import android.provider.Settings
import android.os.SystemClock
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.derivedStateOf
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableDoubleStateOf
import androidx.compose.runtime.mutableFloatStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.runtime.withFrameNanos
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalView
import androidx.compose.ui.semantics.LiveRegionMode
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.liveRegion
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import kotlinx.coroutines.delay
import `in`.heybubbles.app.data.BreathMoment
import `in`.heybubbles.app.data.Breathing
import `in`.heybubbles.app.data.CALM_MOODS
import `in`.heybubbles.app.data.Technique
import `in`.heybubbles.app.data.clockLabel
import `in`.heybubbles.app.ui.components.ButtonKind
import `in`.heybubbles.app.ui.components.Chip
import `in`.heybubbles.app.ui.components.PillButton
import `in`.heybubbles.app.ui.theme.look

/** True when the phone's "remove animations" setting is on. */
@Composable
fun motionOff(): Boolean {
    val context = LocalContext.current
    return remember { Settings.Global.getFloat(context.contentResolver, Settings.Global.ANIMATOR_DURATION_SCALE, 1f) == 0f }
}

/** "How do you feel?" as five taps, optional. Tapping the chosen one again clears it. */
@OptIn(ExperimentalLayoutApi::class)
@Composable
fun MoodTap(legend: String, value: Int?, onChange: (Int?) -> Unit) {
    Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
        Text(legend, style = MaterialTheme.typography.titleSmall)
        FlowRow(horizontalArrangement = Arrangement.spacedBy(8.dp), verticalArrangement = Arrangement.spacedBy(4.dp)) {
            CALM_MOODS.forEach { (v, label) -> Chip(label, value == v) { onChange(if (value == v) null else v) } }
        }
    }
}

/**
 * One breathing run: it starts when shown, and the words, the count and the bubble are all read from one clock. With animations off
 * there is no bubble, and the count is the whole picture.
 */
@Composable
fun BreathRun(technique: Technique, totalSeconds: Int, onFinish: (Double) -> Unit, onStop: (Double) -> Unit) {
    var elapsed by rememberSaveable(technique.id, totalSeconds) { mutableDoubleStateOf(0.0) }
    var paused by rememberSaveable(technique.id, totalSeconds) { mutableStateOf(false) }
    var told by rememberSaveable(technique.id, totalSeconds) { mutableStateOf(false) }
    var moment by remember { mutableStateOf<BreathMoment?>(Breathing.momentAt(technique.steps, elapsed)) }
    var shown by remember { mutableStateOf(elapsed.toInt()) }
    val scale = remember { mutableFloatStateOf(Breathing.scaleOf(moment?.fill ?: 0f)) }
    val still = motionOff()
    // Read through a derived value: `elapsed` changes every frame, and the page is only redrawn when this flips.
    val done by remember(technique.id, totalSeconds) { derivedStateOf { elapsed >= totalSeconds } }

    val view = LocalView.current
    DisposableEffect(paused, done) {
        view.keepScreenOn = !paused && !done
        onDispose { view.keepScreenOn = false }
    }

    LaunchedEffect(technique.id, totalSeconds, paused) {
        if (paused) return@LaunchedEffect
        var last = SystemClock.elapsedRealtime()
        while (elapsed < totalSeconds) {
            if (still) delay(250) else withFrameNanos { }
            val now = SystemClock.elapsedRealtime()
            elapsed = (elapsed + (now - last) / 1000.0).coerceAtMost(totalSeconds.toDouble())
            last = now
            val m = Breathing.momentAt(technique.steps, elapsed) ?: break
            scale.floatValue = Breathing.scaleOf(m.fill)
            // The words change once a second at most, so only the bubble moves every frame.
            if (m.step != moment?.step || m.secondsLeft != moment?.secondsLeft) moment = m
            shown = elapsed.toInt()
        }
    }
    LaunchedEffect(done) { if (done && !told) { told = true; onFinish(totalSeconds.toDouble()) } }

    val m = moment ?: return
    val word = if (done) "Done" else m.step.label
    Column(Modifier.fillMaxWidth(), verticalArrangement = Arrangement.spacedBy(10.dp), horizontalAlignment = Alignment.CenterHorizontally) {
        Box(Modifier.fillMaxWidth().height(240.dp), contentAlignment = Alignment.Center) {
            if (!still) Box(Modifier.size(220.dp).graphicsLayer { scaleX = scale.floatValue; scaleY = scale.floatValue }.background(look.wash(look.accent), CircleShape))
            // A screen reader hears each new step, not each second.
            Column(
                Modifier.clearAndSetSemantics { contentDescription = if (paused) "Paused" else word; liveRegion = LiveRegionMode.Polite },
                horizontalAlignment = Alignment.CenterHorizontally,
            ) {
                Text(word, style = MaterialTheme.typography.headlineSmall, textAlign = TextAlign.Center)
                if (!done) Text("${m.secondsLeft}", style = MaterialTheme.typography.headlineLarge)
            }
        }
        Text("${technique.name} · round ${m.round + 1} · ${clockLabel(shown)} of ${clockLabel(totalSeconds)}", style = MaterialTheme.typography.bodySmall, color = look.muted)
        if (!done) {
            PillButton(if (paused) "Resume" else "Pause") { paused = !paused }
            PillButton("Stop", kind = ButtonKind.Secondary) { onStop(elapsed) }
        }
    }
}
