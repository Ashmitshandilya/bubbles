package `in`.heybubbles.app.ui.screens.calm

import android.app.Activity
import android.os.SystemClock
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Slider
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.key
import androidx.compose.runtime.mutableDoubleStateOf
import androidx.compose.runtime.mutableFloatStateOf
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.unit.dp
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.lifecycle.viewmodel.compose.viewModel
import java.time.LocalDateTime
import kotlinx.coroutines.delay
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.put
import `in`.heybubbles.app.data.Api
import `in`.heybubbles.app.data.Breathing
import `in`.heybubbles.app.data.CalmSound
import `in`.heybubbles.app.data.bedtimeLine
import `in`.heybubbles.app.data.calmLinkLine
import `in`.heybubbles.app.data.calmMoodLine
import `in`.heybubbles.app.data.calmSessionBody
import `in`.heybubbles.app.data.calmSummary
import `in`.heybubbles.app.data.calmUsageLine
import `in`.heybubbles.app.data.clockLabel
import `in`.heybubbles.app.data.newCalmId
import `in`.heybubbles.app.data.nightEnding
import `in`.heybubbles.app.data.obj
import `in`.heybubbles.app.ui.components.Small
import `in`.heybubbles.app.ui.components.ButtonKind
import `in`.heybubbles.app.ui.components.Chip
import `in`.heybubbles.app.ui.components.GapNote
import `in`.heybubbles.app.ui.components.Heading
import `in`.heybubbles.app.ui.components.PillButton
import `in`.heybubbles.app.ui.components.Section
import `in`.heybubbles.app.ui.components.TimeField
import `in`.heybubbles.app.ui.screens.fitness.FitnessPage
import `in`.heybubbles.app.ui.screens.fitness.Load
import `in`.heybubbles.app.ui.screens.fitness.LoadGate
import `in`.heybubbles.app.ui.screens.fitness.Loader
import `in`.heybubbles.app.ui.screens.fitness.rememberLoad
import `in`.heybubbles.app.ui.screens.fitness.rememberSender
import `in`.heybubbles.app.ui.theme.look

@Composable
private fun Big(text: String) = Text(text, style = MaterialTheme.typography.headlineSmall)

@Composable
private fun Line(text: String) = Text(text, style = MaterialTheme.typography.bodyLarge)

@OptIn(ExperimentalLayoutApi::class)
@Composable
private fun Chips(content: @Composable () -> Unit) =
    FlowRow(horizontalArrangement = Arrangement.spacedBy(8.dp), verticalArrangement = Arrangement.spacedBy(4.dp)) { content() }

/** Breathing, a wind-down and sleep sounds. One tool at a time, and nothing starts until a tap. */
@Composable
fun CalmScreen(api: Api, onBack: () -> Unit, start: String = "breathe") {
    val context = LocalContext.current
    val app = context.applicationContext
    val vm = viewModel<CalmViewModel>(key = "calm${`in`.heybubbles.app.ui.LocalEpoch.current}") { CalmViewModel(api, app) }
    var tool by rememberSaveable { mutableStateOf(start) }
    var dim by rememberSaveable { mutableStateOf(false) }
    val overview = rememberLoad(api, "/calm/overview?days=30")
    val links = rememberLoad(api, "/wellness/associations?days=90")
    val saves = vm.saves
    var seen by rememberSaveable { mutableIntStateOf(saves) }
    LaunchedEffect(saves) { if (saves != seen) { seen = saves; overview.reload() } }
    // Leaving the page stops the sound (turning the phone does not).
    DisposableEffect(Unit) { onDispose { if ((context as? Activity)?.isChangingConfigurations != true) vm.leave() } }

    Box(Modifier.fillMaxSize()) {
        FitnessPage("Calm", "Spaces", onBack) {
            Line("A few minutes to slow down. Breathe, wind down for the night, or fall asleep to a soft sound.")
            Chips {
                listOf("breathe" to "Breathe", "winddown" to "Wind down", "sounds" to "Sleep sounds").forEach { (id, label) ->
                    Chip(label, tool == id) { if (tool != id) { vm.leave(); dim = false; tool = id } }
                }
            }
            when (tool) {
                "winddown" -> WindDown(api, vm, (overview.state as? Load.Ready)?.data?.obj("bedtime"), dim) { dim = it }
                "sounds" -> Sounds(vm)
                else -> Breathe(vm)
            }
            Evidence(overview, links)
        }
        // The dimmed screen still takes taps: this layer only darkens.
        if (dim) Box(Modifier.fillMaxSize().background(MaterialTheme.colorScheme.scrim.copy(alpha = 0.6f)))
    }
}

/** What happened to the save. The note after the lowest tap is shown plainly, never cheerfully. */
@Composable
private fun SaveNote(vm: CalmViewModel) {
    when (val s = vm.saved) {
        Saved.Idle -> Unit
        Saved.Saving -> Small("Saving…")
        is Saved.Done -> {
            Small("Saved to your calm log.")
            s.support?.let { Line(it) }
        }
        is Saved.Failed -> {
            Text(s.message, style = MaterialTheme.typography.bodyMedium, color = MaterialTheme.colorScheme.error)
            PillButton("Try again", kind = ButtonKind.Secondary) { vm.retry() }
        }
    }
}

@Composable
private fun Breathe(vm: CalmViewModel) {
    var pick by rememberSaveable { mutableStateOf("paced") }
    var minutes by rememberSaveable { mutableIntStateOf(Breathing.DEFAULT_MINUTES) }
    var before by rememberSaveable { mutableStateOf<Int?>(null) }
    var after by rememberSaveable { mutableStateOf<Int?>(null) }
    var run by rememberSaveable { mutableStateOf<String?>(null) }
    var done by rememberSaveable { mutableDoubleStateOf(-1.0) }
    var early by rememberSaveable { mutableStateOf(false) }
    val technique = Breathing.TECHNIQUES.first { it.id == pick }
    fun keep(seconds: Double, mood: Int?) { run?.let { vm.save(calmSessionBody(it, pick, seconds, before, mood)) } }
    fun begin() { vm.clearSaved(); after = null; done = -1.0; early = false; run = newCalmId() }

    val id = run
    if (id != null && done < 0) {
        key(id) {
            BreathRun(
                technique, Breathing.runSeconds(technique.steps, minutes),
                onFinish = { done = it; keep(it, null) },
                onStop = { if (it < Breathing.MIN_SAVED_SECONDS) run = null else { early = true; done = it; keep(it, null) } },
            )
        }
    } else if (id != null) {
        Big(if (early) "That is fine. Take a moment before you carry on." else "Nicely done. Take a moment before you carry on.")
        MoodTap("How do you feel now? (optional)", after) { after = it; keep(done, it) }
        SaveNote(vm)
        PillButton("Go again") { begin() }
        PillButton("Done", kind = ButtonKind.Quiet) { run = null; done = -1.0; vm.clearSaved() }
    } else {
        Chips { Breathing.TECHNIQUES.forEach { t -> Chip(t.name, pick == t.id) { pick = t.id } } }
        Line(technique.how)
        Chips { Breathing.MINUTES.forEach { m -> Chip("$m min", minutes == m) { minutes = m } } }
        MoodTap("How do you feel right now? (optional)", before) { before = it }
        PillButton("Start") { begin() }
        Small("In words: ${Breathing.sentence(technique.steps)}.")
        Small(Breathing.SAY)
    }
}

private val WIND_STEPS = listOf("Dim", "Breathe", "Body scan", "Lights out")
private val BODY_SCAN = listOf(
    "Let your forehead and jaw soften.",
    "Drop your shoulders away from your ears.",
    "Let your arms and hands feel heavy.",
    "Notice your chest and belly rising and falling.",
    "Let your hips and legs get heavy.",
    "Let your feet relax. There is nothing left to do.",
)

/** Dim, breathe for three minutes, a body scan, then lights out. Nothing is saved until Lights out (and the bedtime only on its button). */
@Composable
private fun WindDown(api: Api, vm: CalmViewModel, bedtime: kotlinx.serialization.json.JsonObject?, dimmed: Boolean, onDim: (Boolean) -> Unit) {
    var step by rememberSaveable { mutableIntStateOf(0) }
    var line by rememberSaveable { mutableIntStateOf(0) }
    var before by rememberSaveable { mutableStateOf<Int?>(null) }
    var after by rememberSaveable { mutableStateOf<Int?>(null) }
    var time by rememberSaveable { mutableStateOf(LocalDateTime.now().let { "%02d:%02d".format(java.util.Locale.US, it.hour, it.minute) }) }
    var added by rememberSaveable { mutableStateOf(false) }
    var over by rememberSaveable { mutableStateOf(false) }
    var began by rememberSaveable { mutableStateOf(0L) }
    var session by rememberSaveable { mutableStateOf(newCalmId()) }
    val bed = rememberSender(api)

    fun next() {
        if (step == 0) began = SystemClock.elapsedRealtime()
        step = (step + 1).coerceAtMost(WIND_STEPS.lastIndex)
    }

    if (over) {
        Big("Good night.")
        SaveNote(vm)
        if (added) Small("Tonight's bedtime is in your sleep log.")
        PillButton("Start over", kind = ButtonKind.Quiet) {
            onDim(false); vm.clearSaved(); over = false; step = 0; line = 0; added = false; session = newCalmId()
        }
        return
    }

    Small("${step + 1} of ${WIND_STEPS.size} · ${WIND_STEPS[step]}")
    when (step) {
        0 -> {
            Big("Let us slow the evening down. It takes about five minutes.")
            Line("Put your phone on quiet, and turn the brightness down if you can.")
            PillButton(if (dimmed) "Brighten this screen" else "Dim this screen", kind = ButtonKind.Secondary) { onDim(!dimmed) }
            MoodTap("How do you feel right now? (optional)", before) { before = it }
            PillButton("Begin") { next() }
        }
        1 -> {
            val technique = Breathing.TECHNIQUES.first()
            BreathRun(technique, Breathing.runSeconds(technique.steps, 3), onFinish = { next() }, onStop = { next() })
            Small("Stop moves you on to the next step.")
        }
        2 -> {
            Big(BODY_SCAN[line])
            Small("${line + 1} of ${BODY_SCAN.size}. Take your time.")
            if (line < BODY_SCAN.lastIndex) PillButton("Next") { line++ } else PillButton("Done") { next() }
            if (line > 0) PillButton("Back", kind = ButtonKind.Quiet) { line-- }
            PillButton("Skip", kind = ButtonKind.Quiet) { next() }
        }
        else -> {
            Big("Ready for bed?")
            Line((bedtimeLine(bedtime)?.let { "$it. " } ?: "") + "Add tonight's bedtime to your sleep log if you like. It is only saved when you press the button.")
            TimeField("Bedtime", time) { time = it; added = false }
            PillButton(if (added) "Added to your sleep log" else "Add to my sleep log", kind = ButtonKind.Secondary, enabled = !added && !bed.busy.value) {
                val body = buildJsonObject { put("bedtime", time); put("date", nightEnding(LocalDateTime.now()).toString()) }
                bed.send("POST", "/wellness/sleep/log", body) { added = true }
            }
            bed.error.value?.let { Text(it, style = MaterialTheme.typography.bodyMedium, color = MaterialTheme.colorScheme.error) }
            MoodTap("How do you feel now? (optional)", after) { after = it }
            PillButton("Lights out") {
                over = true; onDim(true)
                val seconds = ((SystemClock.elapsedRealtime() - began) / 1000.0).coerceAtLeast(Breathing.MIN_SAVED_SECONDS.toDouble())
                vm.save(calmSessionBody(session, "winddown", seconds, before, after))
            }
        }
    }
}

@Composable
private fun Sounds(vm: CalmViewModel) {
    var pick by rememberSaveable { mutableStateOf("rain") }
    var timer by rememberSaveable { mutableIntStateOf(CalmSound.DEFAULT_TIMER) }
    var volume by rememberSaveable { mutableFloatStateOf(CalmSound.START_VOLUME) }
    var before by rememberSaveable { mutableStateOf<Int?>(null) }
    var after by rememberSaveable { mutableStateOf<Int?>(null) }
    var left by rememberSaveable { mutableIntStateOf(0) }
    fun name(id: String) = CalmSound.SOUNDS.first { it.id == id }.name
    fun play() { after = null; vm.play(pick, timer, volume, before) }
    val now = vm.playing
    val ended = vm.ended

    LaunchedEffect(now) {
        if (now == null) return@LaunchedEffect
        while (true) {
            left = ((now.endsAt - SystemClock.elapsedRealtime() + 999) / 1000).toInt().coerceAtLeast(0)
            if (left == 0) break
            delay(1000)
        }
        vm.timerEnded()
    }

    @Composable
    fun volumeSlider() {
        Small("Volume")
        Slider(
            volume, { volume = it; vm.setVolume(it) }, Modifier.semantics { contentDescription = "Volume" },
            valueRange = CalmSound.MIN_VOLUME..CalmSound.MAX_VOLUME,
        )
    }

    if (now != null) {
        Big(name(now.id))
        Line("It fades out by itself in ${clockLabel(left)}.")
        volumeSlider()
        PillButton("Stop", kind = ButtonKind.Secondary) { vm.stopSound() }
        SaveNote(vm)
    } else if (ended != null) {
        Big("${name(ended.id)} has stopped.")
        MoodTap("How do you feel now? (optional)", after) { after = it; vm.save(calmSessionBody(ended.session, ended.id, ended.seconds, ended.before, it)) }
        SaveNote(vm)
        PillButton("Play again") { play() }
        PillButton("Done", kind = ButtonKind.Quiet) { vm.clearEnded() }
    } else {
        Chips { CalmSound.SOUNDS.forEach { s -> Chip(s.name, pick == s.id) { pick = s.id } } }
        Line(CalmSound.SOUNDS.first { it.id == pick }.how)
        Chips { CalmSound.TIMERS.forEach { m -> Chip("$m min", timer == m) { timer = m } } }
        volumeSlider()
        MoodTap("How do you feel right now? (optional)", before) { before = it }
        PillButton(if (vm.preparing) "Getting the sound ready…" else "Play", enabled = !vm.preparing) { play() }
        if (vm.soundProblem) Text("This phone cannot play sound here. Nothing was started.", style = MaterialTheme.typography.bodyMedium, color = MaterialTheme.colorScheme.error)
        Small("Sound starts only when you press Play, and fades out when the timer ends. It is made on your device, nothing is downloaded. It stops if you leave this page, so keep it open while you fall asleep.")
    }
}

/** Plain counts of what was done and tapped, then the one link sentence if the association engine has one. */
@Composable
private fun Evidence(overview: Loader, links: Loader) {
    Section {
        Heading("What your logs say")
        LoadGate(overview) { data ->
            val summary = calmSummary(data)
            if (summary.count == 0) GapNote("Nothing here yet. Try a slow breath, and this fills in.")
            else {
                Line(calmUsageLine(summary))
                Line(calmMoodLine(summary))
                (links.state as? Load.Ready)?.let { Line(calmLinkLine(it.data)) }
            }
        }
    }
}
