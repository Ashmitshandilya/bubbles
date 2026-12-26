package `in`.heybubbles.app.ui.screens.mind

import androidx.compose.foundation.Canvas
import androidx.compose.foundation.ExperimentalFoundationApi
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.relocation.BringIntoViewRequester
import androidx.compose.foundation.relocation.bringIntoViewRequester
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Slider
import androidx.compose.material3.Switch
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.key
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateMapOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.geometry.CornerRadius
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.semantics.stateDescription
import androidx.compose.ui.unit.dp
import java.time.LocalDate
import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.put
import `in`.heybubbles.app.data.ASK_APART
import `in`.heybubbles.app.data.ASK_LONELY
import `in`.heybubbles.app.data.Api
import `in`.heybubbles.app.data.Breathing
import `in`.heybubbles.app.data.CRISIS_NOTE
import `in`.heybubbles.app.data.MindExercise
import `in`.heybubbles.app.data.OrganStatus
import `in`.heybubbles.app.data.PIXEL_WORDS
import `in`.heybubbles.app.data.QUICK_ANXIETY
import `in`.heybubbles.app.data.QUICK_LONELINESS
import `in`.heybubbles.app.data.QuickScore
import `in`.heybubbles.app.data.SafetyReply
import `in`.heybubbles.app.data.bool
import `in`.heybubbles.app.data.effectiveStatus
import `in`.heybubbles.app.data.humanize
import `in`.heybubbles.app.data.int
import `in`.heybubbles.app.data.obj
import `in`.heybubbles.app.data.objs
import `in`.heybubbles.app.data.parseExercise
import `in`.heybubbles.app.data.pixelMonths
import `in`.heybubbles.app.data.pixelSummary
import `in`.heybubbles.app.data.safetyReply
import `in`.heybubbles.app.data.shortDay
import `in`.heybubbles.app.data.softBrain
import `in`.heybubbles.app.data.str
import `in`.heybubbles.app.data.strs
import `in`.heybubbles.app.data.supportTopic
import `in`.heybubbles.app.ui.components.Body
import `in`.heybubbles.app.ui.components.Small
import `in`.heybubbles.app.ui.components.Problem
import `in`.heybubbles.app.ui.components.BubbleCard
import `in`.heybubbles.app.ui.components.ButtonKind
import `in`.heybubbles.app.ui.components.Callout
import `in`.heybubbles.app.ui.components.Chip
import `in`.heybubbles.app.ui.components.ChoiceChips
import `in`.heybubbles.app.ui.components.GapNote
import `in`.heybubbles.app.ui.components.Heading
import `in`.heybubbles.app.ui.components.MultiChips
import `in`.heybubbles.app.ui.components.PillButton
import `in`.heybubbles.app.ui.components.Rule
import `in`.heybubbles.app.ui.components.Section
import `in`.heybubbles.app.ui.components.Tag
import `in`.heybubbles.app.ui.screens.calm.BreathRun
import `in`.heybubbles.app.ui.screens.fitness.FitnessPage
import `in`.heybubbles.app.ui.screens.fitness.Load
import `in`.heybubbles.app.ui.screens.fitness.LoadGate
import `in`.heybubbles.app.ui.screens.fitness.rememberLoad
import `in`.heybubbles.app.ui.screens.fitness.rememberSender
import `in`.heybubbles.app.ui.theme.Hue
import `in`.heybubbles.app.ui.theme.look

@Composable
private fun Steps(steps: List<String>) = steps.forEachIndexed { i, s -> Text("${i + 1}. $s", style = MaterialTheme.typography.bodyMedium) }

/** The deterministic safety engine answered instead of saving. It is shown first, plainly, and brought onto the screen. */
@OptIn(ExperimentalFoundationApi::class)
@Composable
private fun SafetyCard(reply: SafetyReply, onClose: () -> Unit) {
    val into = remember { BringIntoViewRequester() }
    LaunchedEffect(reply) { into.bringIntoView() }
    Callout(look.urgent, Modifier.bringIntoViewRequester(into), urgent = true) {
        Text("Please read this first", style = MaterialTheme.typography.titleLarge)
        Text(reply.message, style = MaterialTheme.typography.titleSmall)
        Small(reply.note)
        PillButton("I've read this", kind = ButtonKind.Secondary, onClick = onClose)
    }
}

/** A closed row that opens in place; what is inside is only loaded once it is opened. */
@Composable
private fun Fold(title: String, content: @Composable () -> Unit) {
    var open by rememberSaveable(title) { mutableStateOf(false) }
    Column(Modifier.fillMaxWidth()) {
        Rule()
        Row(
            Modifier.fillMaxWidth().clickable(role = Role.Button) { open = !open }.heightIn(min = 56.dp)
                .semantics { stateDescription = if (open) "Open" else "Closed" },
            verticalAlignment = Alignment.CenterVertically,
        ) {
            Text(title, Modifier.weight(1f), style = MaterialTheme.typography.titleMedium)
            Text(if (open) "▾" else "›", style = MaterialTheme.typography.headlineSmall, color = look.muted)
        }
        if (open) Column(Modifier.padding(bottom = 16.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) { content() }
    }
}

/** Mind: one check-in up front, then closed rows. Nothing here labels a person or diagnoses. */
@Composable
fun MindScreen(api: Api, onBack: () -> Unit, onTalk: (String) -> Unit, onOpenMoodLog: () -> Unit, onOpenBody: (() -> Unit)?) {
    val overview = rememberLoad(api, "/wellness/mind/overview?days=30")
    val insights = rememberLoad(api, "/wellness/mind/insights?days=90")
    var panic by rememberSaveable { mutableStateOf(false) }
    // The page keeps what it has while the counts are read again after a save.
    var shown by remember { mutableStateOf<JsonObject?>(null) }
    (overview.state as? Load.Ready)?.let { shown = it.data }

    FitnessPage("Mind", "Check in", onBack) {
        val o = shown
        if (o == null) { LoadGate(overview) {}; return@FitnessPage }
        val first = (insights.state as? Load.Ready)?.data?.objs("insights")?.firstOrNull()?.str("text")
        Text(first ?: "Take a breath. How are you, right now?", style = MaterialTheme.typography.headlineSmall)

        CheckIn(api, o, onSaved = overview.reload)

        if (panic) PanicFlow(api, o, onClose = { panic = false })
        else PillButton("Feeling panicky? Breathe with me", kind = ButtonKind.Secondary) { panic = true }

        Column {
            Fold("Anxiety check-in") {
                QuickCheck(api, QUICK_ANXIETY, onSaved = overview.reload) { talk ->
                    if (talk) PillButton("Breathe with me", kind = ButtonKind.Secondary) { panic = true }
                }
                Screens(api, o.obj("screen"), onSaved = overview.reload)
            }
            Fold("Loneliness check-in") {
                supportTopic(o, "loneliness")?.let { t ->
                    Body(t.text)
                    QuickCheck(api, QUICK_LONELINESS, onSaved = overview.reload)
                    Steps(t.steps)
                    PillButton("Talk it over with Bubbles", kind = ButtonKind.Secondary) { onTalk(ASK_LONELY) }
                }
            }
            Fold("Missing someone / apart") {
                supportTopic(o, "apart")?.let { t ->
                    Body(t.text)
                    Steps(t.steps)
                    PillButton("Talk it over with Bubbles", kind = ButtonKind.Secondary) { onTalk(ASK_APART) }
                }
            }
            Fold("Breathe and ground") {
                PillButton("Panicky right now? One tap", kind = ButtonKind.Secondary) { panic = true }
                CalmSpace(api)
            }
            Fold("Journal") { Journal(api) }
            Fold("Patterns") { Patterns(api) }
            Fold("Your brain on the body map") { Brain(api, onOpenBody) }
        }
        Small("Mood tracking is for your own insight and doesn't replace support from a professional. The older simple form is still under Mood.")
        PillButton("Mood log", kind = ButtonKind.Quiet, onClick = onOpenMoodLog)
    }
}

/** Pick a face, say what you did and add a note if you like. Urgent wording gets the safety message and nothing is saved. */
@OptIn(ExperimentalLayoutApi::class)
@Composable
private fun CheckIn(api: Api, overview: JsonObject, onSaved: () -> Unit) {
    val send = rememberSender(api)
    var face by rememberSaveable { mutableStateOf<Int?>(null) }
    var acts by rememberSaveable { mutableStateOf(listOf<String>()) }
    var notes by rememberSaveable { mutableStateOf("") }
    var stress by rememberSaveable { mutableStateOf<Int?>(null) }
    var anxiety by rememberSaveable { mutableStateOf<Int?>(null) }
    var more by rememberSaveable { mutableStateOf(false) }
    var missing by remember { mutableStateOf(false) }
    var saved by remember { mutableStateOf(false) }
    var support by remember { mutableStateOf<String?>(null) }
    var safety by remember { mutableStateOf<SafetyReply?>(null) }

    safety?.let { SafetyCard(it) { safety = null } }
    Section {
        Heading("How are you feeling right now?")
        overview.obj("today")?.int("n")?.let { Small("Checked in $it ${if (it == 1) "time" else "times"} today") }
        FlowRow(horizontalArrangement = Arrangement.spacedBy(8.dp), verticalArrangement = Arrangement.spacedBy(4.dp)) {
            overview.objs("faces").forEach { f ->
                val n = f.int("face") ?: return@forEach
                Chip(f.str("label").orEmpty(), face == n) { face = n; missing = false; saved = false }
            }
        }
        MultiChips("What have you been up to? (optional)", overview.strs("activities").map { it to humanize(it) }, acts.toSet(), { acts = it.toList() })
        PillButton(if (more) "Hide stress and anxiety" else "Add stress or anxiety (optional)", kind = ButtonKind.Quiet) { more = !more }
        if (more) {
            Level("Stress today", stress) { stress = it }
            Level("Anxiety today", anxiety) { anxiety = it }
        }
        OutlinedTextField(
            notes, { notes = it.take(1000) }, Modifier.fillMaxWidth(), label = { Text("Anything to add? (optional)") },
            placeholder = { Text("Just for you. A few words are plenty.") }, shape = MaterialTheme.shapes.medium, minLines = 2,
        )
        if (missing) Problem("Pick the face that fits best first.")
        send.error.value?.let { Problem("$it Your check-in is still here.") }
        PillButton(if (send.busy.value) "Saving…" else "Save check-in", enabled = !send.busy.value) {
            val picked = face
            if (picked == null) { missing = true; return@PillButton }
            val body = buildJsonObject {
                put("face", picked)
                put("activities", JsonArray(acts.map { JsonPrimitive(it) }))
                if (notes.isNotBlank()) put("notes", notes.trim())
                stress?.let { put("stress", it) }
                anxiety?.let { put("anxiety", it) }
            }
            saved = false; support = null
            send.send("POST", "/wellness/mind/checkin", body) { reply ->
                safety = safetyReply(reply)
                if (safety == null) {
                    saved = true; support = reply.str("support")
                    face = null; acts = emptyList(); notes = ""; stress = null; anxiety = null
                    onSaved()
                }
            }
        }
        if (saved) Callout(look.of(Hue.Mint)) {
            Text("Check-in saved", style = MaterialTheme.typography.titleSmall)
            support?.let { Text(it, style = MaterialTheme.typography.bodyMedium) }
        }
        overview.str("note")?.let { Small(it) }
    }
}

@Composable
private fun Level(label: String, value: Int?, onChange: (Int) -> Unit) {
    val said = if (value == null) "Not set" else "$value of 10"
    Column {
        Text("$label: $said", style = MaterialTheme.typography.titleSmall)
        Slider((value ?: 5).toFloat(), { onChange(Math.round(it)) }, Modifier.semantics { contentDescription = label; stateDescription = said }, valueRange = 0f..10f, steps = 9)
    }
}

/** A calm sentence, a longer-exhale guide that starts at once, and the support line. */
@Composable
private fun PanicFlow(api: Api, overview: JsonObject, onClose: () -> Unit) {
    val topic = supportTopic(overview, "panic") ?: return
    val exercises = rememberLoad(api, "/wellness/mind/exercises")
    BubbleCard(Modifier.fillMaxWidth()) {
        Column(Modifier.fillMaxWidth().padding(16.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
            Text(topic.text, style = MaterialTheme.typography.headlineSmall)
            LoadGate(exercises) { data ->
                data.objs("exercises").mapNotNull(::parseExercise).firstOrNull { it.breathing }?.let { Guide(it, autoStart = true) }
            }
            Steps(topic.steps)
            Small(CRISIS_NOTE)
            PillButton("I feel a bit better", kind = ButtonKind.Secondary, onClick = onClose)
        }
    }
}

@Composable
private fun Guide(exercise: MindExercise, autoStart: Boolean = false) {
    val technique = exercise.technique ?: return
    var running by rememberSaveable(exercise.id) { mutableStateOf(autoStart) }
    var done by rememberSaveable(exercise.id) { mutableStateOf(false) }
    var round by rememberSaveable(exercise.id) { mutableIntStateOf(0) }
    Small("Pattern: ${Breathing.sentence(technique.steps)}. ${Breathing.cycleSeconds(technique.steps)} seconds a round, about ${exercise.minutes} minutes.")
    if (running) key(round) {
        BreathRun(technique, Breathing.runSeconds(technique.steps, exercise.minutes), onFinish = { done = true; running = false }, onStop = { running = false })
    } else {
        if (done) Body("Nicely done. Take a moment before you carry on.")
        PillButton(if (done) "Go again" else "Start") { done = false; round++; running = true }
    }
}

@Composable
private fun CalmSpace(api: Api) {
    val exercises = rememberLoad(api, "/wellness/mind/exercises")
    LoadGate(exercises) { data ->
        Column(verticalArrangement = Arrangement.spacedBy(12.dp)) {
            data.str("note")?.let { Small(it) }
            data.objs("exercises").mapNotNull(::parseExercise).forEach { e ->
                var guide by rememberSaveable(e.id) { mutableStateOf(false) }
                BubbleCard(Modifier.fillMaxWidth()) {
                    Column(Modifier.fillMaxWidth().padding(14.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                        Text(e.name, style = MaterialTheme.typography.titleMedium)
                        Tag("${if (e.breathing) "Breathing" else "Grounding"} · about ${e.minutes} min", look.of(if (e.breathing) Hue.Sky else Hue.Mint))
                        Steps(e.steps)
                        if (e.breathing) {
                            PillButton(if (guide) "Close the guide" else "Open the timed guide", kind = ButtonKind.Secondary) { guide = !guide }
                            if (guide) Guide(e)
                        }
                    }
                }
            }
        }
    }
}

/** A single question saved as a number; the answer is the server's own kind sentence. */
@OptIn(ExperimentalLayoutApi::class)
@Composable
private fun QuickCheck(api: Api, spec: QuickScore, onSaved: () -> Unit, after: @Composable (Boolean) -> Unit = {}) {
    val send = rememberSender(api)
    var picked by rememberSaveable(spec.kind) { mutableStateOf<Int?>(null) }
    var result by remember { mutableStateOf<JsonObject?>(null) }
    Text(spec.question, style = MaterialTheme.typography.titleSmall)
    FlowRow(horizontalArrangement = Arrangement.spacedBy(8.dp), verticalArrangement = Arrangement.spacedBy(4.dp)) {
        spec.options.forEach { (value, label) ->
            Chip(label, picked == value) {
                if (send.busy.value) return@Chip
                picked = value
                val body = buildJsonObject { put("kind", spec.kind); put("answers", JsonArray(listOf(JsonPrimitive(value)))) }
                send.send("POST", "/wellness/mind/screen", body) { result = it; onSaved() }
            }
        }
    }
    send.error.value?.let { Problem("$it Tap a number to try again.") }
    result?.let { r ->
        Callout(look.of(Hue.Violet)) {
            Text("Thank you for checking in", style = MaterialTheme.typography.titleSmall)
            Text(r.str("message").orEmpty(), style = MaterialTheme.typography.bodyMedium)
        }
        after(r.bool("suggest_talking_to_someone") == true)
    }
}

private val SCREEN_KINDS = listOf(
    Triple("phq2", "Mood check-in", "2 questions about interest and low mood"),
    Triple("gad2", "Worry check-in", "2 questions about worry and feeling on edge"),
)

/** The two-question check-ins. The questions, the answers and the reply are all the server's words. */
@Composable
private fun Screens(api: Api, due: JsonObject?, onSaved: () -> Unit) {
    val load = rememberSender(api)
    val send = rememberSender(api)
    var questions by remember { mutableStateOf<JsonObject?>(null) }
    var result by remember { mutableStateOf<JsonObject?>(null) }
    var missing by remember { mutableStateOf(false) }
    val answers = remember { mutableStateMapOf<Int, Int>() }

    Heading("Gentle check-ins")
    Small("Two short questions that sometimes help you notice how things have been. This is a check-in, not a medical assessment, and it can't tell you if something is wrong.")
    if (due != null) {
        Small(
            if (due.bool("due") == true) "A check-in is available if you'd like one."
            else "You did one on ${due.str("last")?.let { shortDay(it) } ?: "recently"}. The next is offered after about ${due.int("every_days") ?: 14} days, but you can do one any time.",
        )
    }
    val q = questions
    if (q == null) {
        SCREEN_KINDS.forEach { (kind, title, blurb) ->
            BubbleCard(Modifier.fillMaxWidth(), onClick = {
                result = null; answers.clear(); missing = false
                load.send("GET", "/wellness/mind/screen?kind=$kind") { questions = it }
            }) {
                Column(Modifier.fillMaxWidth().padding(14.dp)) {
                    Text(title, style = MaterialTheme.typography.titleSmall)
                    Small(blurb)
                }
            }
        }
        Problem(load.error.value)
    } else {
        val asked = q.strs("questions")
        val options = q.objs("options").mapNotNull { o -> o.int("value")?.let { it.toString() to o.str("label").orEmpty() } }
        q.str("intro")?.takeIf { it.isNotBlank() }?.let { Body(it) }
        asked.forEachIndexed { i, text ->
            ChoiceChips(text, options, answers[i]?.toString().orEmpty(), { answers[i] = it.toInt(); missing = false })
        }
        if (missing) Problem("Please answer each question. You can take your time.")
        send.error.value?.let { Problem("$it Your answers are still here.") }
        q.str("note")?.let { Small(it) }
        PillButton(if (send.busy.value) "Saving…" else "See my check-in", enabled = !send.busy.value) {
            if (asked.indices.any { answers[it] == null }) { missing = true; return@PillButton }
            val body = buildJsonObject { put("kind", q.str("kind").orEmpty()); put("answers", JsonArray(asked.indices.map { JsonPrimitive(answers[it]) })) }
            send.send("POST", "/wellness/mind/screen", body) { result = it; questions = null; onSaved() }
        }
        PillButton("Not now", kind = ButtonKind.Quiet) { questions = null }
    }
    result?.let { r ->
        Callout(look.of(Hue.Violet)) {
            Text("Thank you for checking in", style = MaterialTheme.typography.titleMedium)
            Text(r.str("message").orEmpty(), style = MaterialTheme.typography.bodyLarge)
            Small("Your answers added up to ${r.int("score")} of ${r.int("max_score")}. This is not a diagnosis.")
            PillButton("Close", kind = ButtonKind.Quiet) { result = null }
        }
    }
    Small(CRISIS_NOTE)
}

/** Text only. "Keep this private from AI" (on to begin with) keeps an entry away from every AI feature. */
@Composable
private fun Journal(api: Api) {
    val list = rememberLoad(api, "/wellness/mind/journal?limit=30")
    val send = rememberSender(api)
    var text by rememberSaveable { mutableStateOf("") }
    var keepPrivate by rememberSaveable { mutableStateOf(true) }
    var empty by remember { mutableStateOf(false) }
    var said by remember { mutableStateOf<String?>(null) }
    var safety by remember { mutableStateOf<SafetyReply?>(null) }

    safety?.let { SafetyCard(it) { safety = null } }
    OutlinedTextField(
        text, { text = it.take(5000); empty = false }, Modifier.fillMaxWidth(), label = { Text("What's on your mind?") },
        placeholder = { Text("Write as much or as little as you like.") }, shape = MaterialTheme.shapes.medium, minLines = 5,
        supportingText = { Text("${text.length} / 5000") },
    )
    Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(12.dp)) {
        Column(Modifier.weight(1f)) {
            Text("Keep this private from AI", style = MaterialTheme.typography.titleSmall)
            Small(if (keepPrivate) "This entry stays out of any AI features." else "Bubbles' AI features may use this entry to understand you better.")
        }
        Switch(keepPrivate, { keepPrivate = it }, Modifier.semantics { contentDescription = "Keep this private from AI" })
    }
    if (empty) Problem("Write something first.")
    send.error.value?.let { Problem("$it What you wrote is still here.") }
    PillButton(if (send.busy.value) "Saving…" else "Save entry", enabled = !send.busy.value) {
        if (text.isBlank()) { empty = true; return@PillButton }
        said = null
        send.send("POST", "/wellness/mind/journal", buildJsonObject { put("text", text.trim()); put("local_only", keepPrivate) }) { reply ->
            safety = safetyReply(reply)
            if (safety == null) { text = ""; said = reply.str("note") ?: "Saved privately."; list.reload() }
        }
    }
    said?.let { Small(it) }
    LoadGate(list) { data ->
        val entries = data.objs("entries")
        if (entries.isEmpty()) GapNote("No entries yet. Your entries will appear here. Only you can see them.")
        else Column(verticalArrangement = Arrangement.spacedBy(10.dp)) { entries.forEach { e -> key(e.str("id")) { JournalEntry(api, e, list.reload) } } }
    }
}

@Composable
private fun JournalEntry(api: Api, entry: JsonObject, onDeleted: () -> Unit) {
    val send = rememberSender(api)
    var confirm by remember { mutableStateOf(false) }
    val id = entry.str("id") ?: return
    BubbleCard(Modifier.fillMaxWidth()) {
        Column(Modifier.fillMaxWidth().padding(14.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
            Small("${shortDay(entry.str("date").orEmpty(), true)} · ${if (entry.bool("local_only") != false) "Private from AI" else "AI features may use this"}")
            Body(entry.str("text").orEmpty())
            if (!confirm) PillButton("Delete", kind = ButtonKind.Quiet) { confirm = true }
            else {
                Text("Delete this entry for good?", style = MaterialTheme.typography.titleSmall)
                PillButton("Yes, delete", kind = ButtonKind.Danger, enabled = !send.busy.value) { send.send("DELETE", "/wellness/mind/journal/$id") { onDeleted() } }
                PillButton("Keep it", kind = ButtonKind.Secondary) { confirm = false }
            }
            Problem(send.error.value)
        }
    }
}

/** The year in little squares, then the person's own patterns. A day with no check-in stays empty. */
@OptIn(ExperimentalLayoutApi::class)
@Composable
private fun Patterns(api: Api) {
    val thisYear = LocalDate.now().year
    var year by rememberSaveable { mutableIntStateOf(thisYear) }
    val pixels = rememberLoad(api, "/wellness/mind/pixels?year=$year")
    val insights = rememberLoad(api, "/wellness/mind/insights?days=90")
    val colours = listOf(look.of(Hue.Alert), look.of(Hue.Peach), look.of(Hue.Amber), look.of(Hue.Sky), look.of(Hue.Mint))
    val gap = look.line

    Heading("Year in pixels")
    Row(verticalAlignment = Alignment.CenterVertically) {
        PillButton("◀ ${year - 1}", kind = ButtonKind.Quiet) { year-- }
        Text("$year", Modifier.padding(horizontal = 12.dp), style = MaterialTheme.typography.titleMedium)
        PillButton("${year + 1} ▶", kind = ButtonKind.Quiet, enabled = year < thisYear) { year++ }
    }
    LoadGate(pixels) { data ->
        if ((data.int("logged_days") ?: 0) == 0) GapNote("No check-ins in $year yet. Each check-in colours one square.")
        else {
            val months = pixelMonths(data)
            val said = pixelSummary(data)
            Canvas(Modifier.fillMaxWidth().height(168.dp).semantics { contentDescription = said }) {
                val w = size.width / 31
                val h = size.height / 12
                months.forEachIndexed { m, days ->
                    days.forEachIndexed { d, level ->
                        drawRoundRect(level?.let { colours[it - 1] } ?: gap, Offset(d * w, m * h), Size(w - 2.dp.toPx(), h - 2.dp.toPx()), CornerRadius(2.dp.toPx()))
                    }
                }
            }
            FlowRow(horizontalArrangement = Arrangement.spacedBy(8.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
                PIXEL_WORDS.forEachIndexed { i, w -> Tag(w, colours[i]) }
            }
            Small("One row a month, January at the top. A faint square is a day with no check-in.")
        }
    }
    Heading("Your own patterns")
    LoadGate(insights) { data ->
        val found = data.objs("insights")
        if (found.isEmpty()) Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
            GapNote("Not enough check-ins yet")
            data.strs("data_gaps").forEach { Small(it) }
        } else Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
            found.forEach { i ->
                Callout(look.accent) {
                    Text(i.str("text").orEmpty(), style = MaterialTheme.typography.bodyLarge)
                    Small("${if (i.str("confidence") == "moderate") "A steadier pattern" else "An early pattern"} · ${i.int("with_n")} days with it, ${i.int("without_n")} without")
                }
            }
        }
    }
}

@Composable
private fun Brain(api: Api, onOpenBody: (() -> Unit)?) {
    val map = rememberLoad(api, "/organs/map")
    LoadGate(map) { data ->
        val brain = data.objs("organs").firstOrNull { it.str("organ_id") == "brain" }
        Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
            Body(softBrain(brain?.let(::effectiveStatus) ?: OrganStatus.NoData))
            if (onOpenBody != null) PillButton("Open on the body map", kind = ButtonKind.Secondary, onClick = onOpenBody)
        }
    }
}
