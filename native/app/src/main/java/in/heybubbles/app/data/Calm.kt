package `in`.heybubbles.app.data

import java.time.LocalDate
import java.time.LocalDateTime
import kotlin.math.ceil
import kotlin.math.floor
import kotlin.math.roundToInt
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.put

/** Breathing for Calm and Mind: a technique is a list of steps, and everything on screen is read from "how many seconds in". */
data class BreathStep(val label: String, val seconds: Int, /** How full the lungs are at the start and end, 0 to 1. */ val from: Float, val to: Float)

data class Technique(val id: String, val name: String, val how: String, val steps: List<BreathStep>)

data class BreathMoment(val step: BreathStep, val secondsLeft: Int, val fill: Float, val round: Int)

object Breathing {
    val TECHNIQUES = listOf(
        Technique("paced", "Slow breathing", "In for 5, out for 6. About 5.5 breaths a minute.", listOf(BreathStep("Breathe in", 5, 0f, 1f), BreathStep("Breathe out", 6, 1f, 0f))),
        Technique(
            "box", "Box breathing", "In 4, hold 4, out 4, rest 4.",
            listOf(BreathStep("Breathe in", 4, 0f, 1f), BreathStep("Hold gently", 4, 1f, 1f), BreathStep("Breathe out", 4, 1f, 0f), BreathStep("Rest", 4, 0f, 0f)),
        ),
        Technique(
            "sigh", "Cyclic sigh", "Two small breaths in through the nose, one long breath out.",
            listOf(BreathStep("Breathe in", 2, 0f, 0.75f), BreathStep("A second small breath in", 1, 0.75f, 1f), BreathStep("Breathe out slowly", 6, 1f, 0f)),
        ),
    )
    val MINUTES = listOf(2, 5, 10)
    const val DEFAULT_MINUTES = 5
    const val MIN_SAVED_SECONDS = 30
    const val SAY = "Many people find slow breathing calming. Stop and breathe normally if you feel dizzy or uncomfortable. This is a relaxation tool, not treatment."

    /** An empty breath is this much of a full one, so the bubble is never a dot. */
    const val SMALLEST = 0.55f
    fun scaleOf(fill: Float): Float = SMALLEST + (1 - SMALLEST) * fill.coerceIn(0f, 1f)

    fun cycleSeconds(steps: List<BreathStep>): Int = steps.sumOf { it.seconds }

    fun momentAt(steps: List<BreathStep>, elapsed: Double): BreathMoment? {
        val total = cycleSeconds(steps)
        if (steps.isEmpty() || total <= 0) return null
        val t = if (elapsed.isFinite()) elapsed.coerceAtLeast(0.0) else 0.0
        val round = floor(t / total).toInt()
        var within = t - round * total
        for ((index, step) in steps.withIndex()) {
            if (within < step.seconds || index == steps.lastIndex) {
                val progress = (within / step.seconds).coerceAtMost(1.0).toFloat()
                return BreathMoment(step, ceil(step.seconds - within).toInt().coerceAtLeast(1), step.from + (step.to - step.from) * progress, round)
            }
            within -= step.seconds
        }
        return null
    }

    /** A run is whole rounds, so it never stops half way through a breath. */
    fun runSeconds(steps: List<BreathStep>, minutes: Int): Int {
        val cycle = cycleSeconds(steps)
        return if (cycle > 0) (minutes * 60.0 / cycle).roundToInt().coerceAtLeast(1) * cycle else 0
    }

    fun sentence(steps: List<BreathStep>): String = steps.joinToString(", then ") { "${it.label.lowercase()} for ${it.seconds}" }
}

/** "0:42". */
fun clockLabel(seconds: Int): String = "${seconds.coerceAtLeast(0) / 60}:${(seconds.coerceAtLeast(0) % 60).toString().padStart(2, '0')}"

val CALM_MOODS = listOf(1 to "Very low", 2 to "Low", 3 to "Okay", 4 to "Good", 5 to "Great")

/** The body of POST /calm/sessions. The same id again replaces the session, so a retry never counts twice. */
fun calmSessionBody(id: String, kind: String, seconds: Double, moodBefore: Int?, moodAfter: Int?): JsonObject = buildJsonObject {
    put("id", id)
    put("kind", kind)
    put("minutes", ((seconds.coerceAtLeast(0.0) / 60 * 10).roundToInt() / 10.0).coerceAtLeast(0.5))
    moodBefore?.let { put("mood_before", it) }
    moodAfter?.let { put("mood_after", it) }
}

fun newCalmId(): String = java.util.UUID.randomUUID().toString().replace("-", "")

/** "Lights out": tonight's bedtime is dated by the morning it ends. From noon on that is tomorrow; after midnight it is today. */
fun nightEnding(now: LocalDateTime): LocalDate = if (now.hour >= 12) now.toLocalDate().plusDays(1) else now.toLocalDate()

/** The bedtime Bubbles knows, said the way the website says it; null unless the server sent one. */
fun bedtimeLine(o: JsonObject?): String? {
    val bedtime = o?.str("bedtime")?.takeIf { Regex("\\d{2}:\\d{2}").matches(it) } ?: return null
    if (o.str("winddown").isNullOrBlank()) return null
    return "Your ${if (o.str("basis") == "your chosen bedtime") "chosen" else "usual"} bedtime is $bedtime"
}

data class CalmSummary(val days: Int, val count: Int, val minutes: Double, val daysUsed: Int, val rated: Int, val better: Int, val same: Int, val worse: Int)

fun calmSummary(overview: JsonObject): CalmSummary {
    val s = overview.obj("summary") ?: JsonObject(emptyMap())
    fun n(k: String) = s.num(k)?.takeIf { it.isFinite() && it >= 0 } ?: 0.0
    return CalmSummary(n("days").toInt().takeIf { it > 0 } ?: 30, n("count").toInt(), n("minutes"), n("days_used").toInt(), n("rated").toInt(), n("better").toInt(), n("same").toInt(), n("worse").toInt())
}

private fun plural(n: Int, one: String) = "$n ${if (n == 1) one else one + "s"}"
private fun minutesText(m: Double) = if (m < 60) "${m.roundToInt()} minutes" else "${fmtNum((m / 6).roundToInt() / 10.0)} hours"

fun calmUsageLine(s: CalmSummary): String =
    if (s.count == 0) "Nothing here yet. Your first session will show up here."
    else "${plural(s.count, "session")} on ${plural(s.daysUsed, "day")} in the last ${s.days} days, about ${minutesText(s.minutes)} in all."

/** What people tapped before and after: counted, not explained. */
fun calmMoodLine(s: CalmSummary): String {
    if (s.rated < 3) return "Tap how you feel before and after a few sessions, and this shows how they went for you."
    val parts = listOf(s.better to "${s.better} of ${s.rated} felt better", s.same to "${s.same} felt the same", s.worse to "${s.worse} felt lower").filter { it.first > 0 }.map { it.second }
    return "Of the ${s.rated} sessions where you tapped before and after: ${parts.joinToString(", ")}."
}

private const val CALM_LINK_ID = "calm_minutes->sleep_hours"
private const val CALM_LINK_WAIT = "Bubbles checks whether calm time and your sleep move together once you have logged both on enough days. It will say so only if the pattern holds up, and it will never say calm time is the cause."

/** The association engine's own sentence about calm time and sleep, its "more days needed" text, or the plain wait. */
fun calmLinkLine(associations: JsonObject): String {
    fun mine(key: String) = associations.objs(key).firstOrNull { it.str("id") == CALM_LINK_ID }?.str("text")?.takeIf { it.isNotBlank() }
    return mine("insights") ?: mine("gaps") ?: CALM_LINK_WAIT
}
