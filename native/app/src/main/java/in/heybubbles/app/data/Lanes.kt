package `in`.heybubbles.app.data

import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import java.time.LocalDate
import java.util.Locale

/**
 * The four things a day is made of, as Today, Tell and Days show them. The same choices, numbers and words as the website
 * (frontend/app/lib/check-in.ts and insights/month.ts). A lane with nothing logged is a gap, never a zero.
 */
enum class Lane(val slug: String, val label: String, val word: String, val question: String) {
    Sleep("sleep", "Sleep", "sleep", "How long did you sleep?"),
    Mood("mood", "Mood", "mood", "How are you feeling?"),
    Water("hydration", "Water", "water", "How much water?"),
    Movement("activity", "Movement", "movement", "How long did you walk?");

    /** The number one entry adds to this lane, or null when it has none. */
    fun read(e: Entry): Double? = e.number(
        when (this) { Sleep, Movement -> "duration"; Mood -> "mood"; Water -> "volume" },
    )?.takeIf { it.isFinite() }
}

/** One value to tap: [said] is what the status line repeats once it is saved, [body] is what is sent. */
class Choice(val label: String, val said: String, val body: JsonObject)

/** The same five words and numbers as the Mood page. */
private val MOOD_WORDS = listOf(2 to "Awful", 4 to "Low", 6 to "Okay", 8 to "Good", 10 to "Great")

private fun body(vararg pairs: Pair<String, JsonPrimitive>) = JsonObject(mapOf(*pairs))

fun Lane.choices(today: LocalDate): List<Choice> = when (this) {
    Lane.Sleep -> listOf(5, 6, 7, 8, 9).map { Choice("$it h", "$it h of sleep", body("duration" to JsonPrimitive(it), "date" to JsonPrimitive(today.toString()))) }
    Lane.Mood -> MOOD_WORDS.map { (value, word) -> Choice(word, "mood: ${word.lowercase()}", body("mood" to JsonPrimitive(value))) }
    Lane.Water -> listOf(150, 250, 500).map { Choice("$it ml", "$it ml of water", body("volume" to JsonPrimitive(it))) }
    Lane.Movement -> listOf(10, 20, 30, 45, 60).map { Choice("$it min", "a $it minute walk", body("type" to JsonPrimitive("Walk"), "duration" to JsonPrimitive(it))) }
}

private fun oneDecimal(n: Double): String {
    val r = Math.round(n * 10) / 10.0
    return if (r % 1.0 == 0.0) r.toLong().toString() else String.format(Locale.US, "%.1f", r)
}

fun Lane.text(value: Double): String = when (this) {
    Lane.Sleep -> "${oneDecimal(value)} h"
    Lane.Mood -> "${oneDecimal(value)}/10"
    Lane.Water -> if (value >= 1000) "${oneDecimal(value / 1000)} L" else "${Math.round(value)} ml"
    Lane.Movement -> "${Math.round(value)} min"
}

/** Today's total (sleep, water, movement) or latest word (mood); null when nothing is logged today. Entries come newest first. */
fun Lane.todayValue(entries: List<Entry>, today: LocalDate): String? {
    val now = entries.filter { it.day == today }.mapNotNull { read(it) }
    if (now.isEmpty()) return null
    if (this == Lane.Mood) {
        val latest = now.first()
        return MOOD_WORDS.firstOrNull { it.first.toDouble() == latest }?.second ?: "${oneDecimal(latest)} / 10"
    }
    return text(now.sum())
}

/** The three totals the Today widget may show. A null is "not logged"; mood and anything sensitive never leave the app. */
data class WidgetDay(val date: LocalDate, val sleep: String?, val water: String?, val movement: String?)

/** Null until all three trackers have been read: unknown is not "not logged". */
fun widgetDay(entries: Map<String, List<Entry>>, today: LocalDate): WidgetDay? {
    val (sleep, water, move) = listOf(Lane.Sleep, Lane.Water, Lane.Movement).map { entries[it.slug] ?: return null }
    return WidgetDay(today, Lane.Sleep.todayValue(sleep, today), Lane.Water.todayValue(water, today), Lane.Movement.todayValue(move, today))
}
