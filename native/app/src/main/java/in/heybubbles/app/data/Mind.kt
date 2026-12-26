package `in`.heybubbles.app.data

import java.time.LocalDate
import java.time.format.DateTimeFormatter
import java.util.Locale
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive

/** The support line shown wherever Mind talks about getting help (the same words as the website's). */
const val CRISIS_NOTE =
    "If you ever feel you might harm yourself, please reach out right away: in India call 112, or Tele-MANAS on 14416 (free, 24x7). Elsewhere, call your local emergency number."

/** The server answered a note with its safety message instead of saving it. */
data class SafetyReply(val message: String, val note: String)

fun safetyReply(o: JsonObject): SafetyReply? {
    if (o.str("status") != "safety") return null
    val message = o.str("message") ?: return null
    return SafetyReply(message, o.str("note")?.takeIf { it.isNotBlank() } ?: "Nothing was saved from this message.")
}

fun humanize(key: String): String = key.replace('_', ' ').trim().replaceFirstChar { it.uppercase() }

/** "12 Nov" (or "12 Nov 2026") for a server day; the text as sent when it is not one. */
fun shortDay(iso: String, year: Boolean = false): String =
    runCatching { LocalDate.parse(iso.take(10)).format(DateTimeFormatter.ofPattern(if (year) "d MMM yyyy" else "d MMM", Locale.getDefault())) }.getOrDefault(iso)

data class SupportTopic(val text: String, val steps: List<String>)

fun supportTopic(overview: JsonObject, key: String): SupportTopic? =
    overview.obj("support")?.obj(key)?.let { SupportTopic(it.str("text").orEmpty(), it.strs("steps")) }

/** One-tap scores: a single question, saved as a number only. */
class QuickScore(val kind: String, val question: String, val options: List<Pair<Int, String>>)

val QUICK_ANXIETY = QuickScore("anxiety", "How anxious do you feel right now?", (0..10).map { it to if (it == 0) "0 calm" else if (it == 10) "10 very" else "$it" })
val QUICK_LONELINESS = QuickScore("loneliness", "How often do you feel lonely?", listOf("Never", "Rarely", "Sometimes", "Often", "Almost always").mapIndexed { i, w -> i + 1 to w })

/** The question a topic hands to chat. */
const val ASK_LONELY = "I have been feeling lonely lately and I would like to talk about it."
const val ASK_APART = "I am missing someone and being apart is hard right now."

/** What the brain area says on Mind: the body map's four states in gentler words; none of them ever says "fine". */
fun softBrain(status: OrganStatus): String = when (status) {
    OrganStatus.NoData -> "Nothing to read yet. A check-in or two will start it."
    OrganStatus.Steady -> "Nothing stands out in what you have logged."
    OrganStatus.WorthWatching -> "Worth a gentle look. Small habits can help."
    OrganStatus.TalkToDoctor -> "Worth talking through with someone you trust or a doctor."
}

/** One exercise of the calm space. A breathing one has a [technique] the timed guide can run. */
data class MindExercise(val id: String, val name: String, val breathing: Boolean, val minutes: Int, val steps: List<String>, val technique: Technique?)

fun parseExercise(o: JsonObject): MindExercise? {
    val name = o.str("name") ?: return null
    val breathing = o.str("kind") == "breathing"
    val pattern = o.obj("pattern")
    fun step(key: String, label: String, from: Float, to: Float) = pattern?.num(key)?.takeIf { it >= 1 }?.let { BreathStep(label, it.toInt(), from, to) }
    val steps = listOfNotNull(step("inhale", "Breathe in", 0f, 1f), step("hold", "Hold gently", 1f, 1f), step("exhale", "Breathe out", 1f, 0f), step("hold_empty", "Rest", 0f, 0f))
    val id = o.str("id") ?: name
    return MindExercise(
        id, name, breathing && steps.isNotEmpty(), (o.int("minutes") ?: 1).coerceAtLeast(1), o.strs("steps"),
        if (breathing && steps.isNotEmpty()) Technique(id, name, "", steps) else null,
    )
}

/** The year as twelve rows of days: a level from 1 (rough) to 5 (great), or null for a day with no check-in (a gap, never "okay"). */
fun pixelMonths(pixels: JsonObject): List<List<Int?>> {
    val months = List(12) { mutableListOf<Int?>() }
    for (day in pixels.objs("days")) {
        val date = day.str("date")?.let { runCatching { LocalDate.parse(it) }.getOrNull() } ?: continue
        months[date.monthValue - 1].add(day.int("level")?.takeIf { it in 1..5 })
    }
    return months
}

val PIXEL_WORDS = listOf("Rough", "Low", "Okay", "Good", "Great")

/** Said for a screen reader instead of the squares. */
fun pixelSummary(pixels: JsonObject): String {
    val counts = pixels.obj("level_counts")
    val parts = PIXEL_WORDS.mapIndexed { i, w -> "$w ${(counts?.get((i + 1).toString()) as? JsonPrimitive)?.content ?: "0"}" }
    return "${pixels.int("logged_days") ?: 0} days with a check-in: ${parts.joinToString(", ")}."
}
