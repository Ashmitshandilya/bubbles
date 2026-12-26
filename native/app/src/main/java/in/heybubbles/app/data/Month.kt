package `in`.heybubbles.app.data

import java.time.LocalDate
import java.time.format.DateTimeFormatter
import java.time.format.TextStyle
import java.util.Locale

/**
 * The last 30 days on Days, and the last 7 on Today. The same rules as the website (insights/month.ts, dashboard/ribbon.ts):
 * a day with nothing is "not logged" (never zero), and a day older than what was loaded is "not shown".
 */
const val MONTH_DAYS = 30

/** A tracker read stops at this many rows on the server, so days older than the last row are unknown, not empty. */
private const val ROW_LIMIT = 200

/** [values] holds the lanes logged that day; [unknown] the lanes that could not be read that far back. Neither means "not logged". */
data class MonthDay(val date: LocalDate, val values: Map<Lane, Double>, val unknown: Set<Lane>)

data class Month(
    val days: List<MonthDay>,
    /** Days with a value, per lane. */
    val logged: Map<Lane, Int>,
    /** What fills a lane's mark completely: a fixed scale for mood, else the most in this window (with a floor). */
    val top: Map<Lane, Double>,
)

private val FLOOR = mapOf(Lane.Sleep to 9.0, Lane.Mood to 10.0, Lane.Water to 2000.0, Lane.Movement to 30.0)

/** [entries] has a key for every tracker that loaded; a missing key is a tracker that could not be read. */
fun buildMonth(entries: Map<String, List<Entry>>, today: LocalDate): Month {
    val dates = (MONTH_DAYS - 1 downTo 0).map { today.minusDays(it.toLong()) }
    val values = dates.map { mutableMapOf<Lane, Double>() }
    val unknown = dates.map { mutableSetOf<Lane>() }
    val logged = Lane.entries.associateWith { 0 }.toMutableMap()
    val top = FLOOR.toMutableMap()
    for (lane in Lane.entries) {
        val list = entries[lane.slug]
        val byDay = list.orEmpty().mapNotNull { e -> val d = e.day; val v = lane.read(e); if (d != null && v != null) d to v else null }
            .groupBy({ it.first }, { it.second })
        val oldest = if (list != null && list.size >= ROW_LIMIT) list.mapNotNull { it.day }.minOrNull() else null
        dates.forEachIndexed { i, date ->
            if (list == null || (oldest != null && !date.isAfter(oldest))) { unknown[i] += lane; return@forEachIndexed }
            val day = byDay[date] ?: return@forEachIndexed
            val value = if (lane == Lane.Mood) day.average() else day.sum()
            values[i][lane] = value
            logged[lane] = logged.getValue(lane) + 1
            top[lane] = maxOf(top.getValue(lane), value)
        }
    }
    return Month(dates.indices.map { MonthDay(dates[it], values[it], unknown[it]) }, logged, top)
}

/** A logged mark is never so small that it reads as empty. */
fun markShare(value: Double, top: Double): Float = (value / top).coerceIn(0.18, 1.0).toFloat()

internal fun words(list: List<String>): String = if (list.size < 2) list.joinToString("") else list.dropLast(1).joinToString(", ") + " and " + list.last()

/** "Sleep 6 h and mood 7/10. Water and movement not logged." */
fun daySentence(day: MonthDay): String {
    val have = Lane.entries.mapNotNull { l -> day.values[l]?.let { "${l.word} ${l.text(it)}" } }
    val missing = Lane.entries.filter { it !in day.values && it !in day.unknown }.map { it.word }
    val unknown = Lane.entries.filter { it in day.unknown }.map { it.word }
    return listOf(
        words(have),
        if (missing.size == Lane.entries.size) "nothing logged" else if (missing.isNotEmpty()) "${words(missing)} not logged" else "",
        if (unknown.isNotEmpty()) "${words(unknown)} not shown here" else "",
    ).filter { it.isNotEmpty() }.joinToString(" ") { it.replaceFirstChar(Char::uppercase) + "." }
}

fun longDay(date: LocalDate): String = date.format(DateTimeFormatter.ofPattern("EEEE d MMMM", Locale.getDefault()))

private val RIBBON = listOf("sleep" to "sleep", "mood" to "mood", "hydration" to "water", "activity" to "movement", "nutrition" to "meals")

/** [level]: 0 = nothing logged, 1 = one kind, 2 = two or three, 3 = four or five. */
data class RibbonDay(val date: LocalDate, val short: String, val label: String, val level: Int)

fun ribbonDays(entries: Map<String, List<Entry>>, today: LocalDate): List<RibbonDay> {
    val logged = RIBBON.associate { (slug, _) -> slug to entries[slug].orEmpty().mapNotNull { it.day }.toSet() }
    return (6 downTo 0).map { back ->
        val date = today.minusDays(back.toLong())
        val kinds = RIBBON.filter { date in logged.getValue(it.first) }.map { it.second }
        val name = date.dayOfWeek.getDisplayName(TextStyle.FULL, Locale.getDefault())
        RibbonDay(
            date, date.dayOfWeek.getDisplayName(TextStyle.NARROW, Locale.getDefault()),
            "$name: " + if (kinds.isEmpty()) "not logged" else "${words(kinds)} logged",
            when (kinds.size) { 0 -> 0; 1 -> 1; 2, 3 -> 2; else -> 3 },
        )
    }
}
