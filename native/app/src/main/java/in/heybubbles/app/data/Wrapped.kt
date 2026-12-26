package `in`.heybubbles.app.data

import java.text.NumberFormat
import java.time.LocalDate
import java.time.format.DateTimeFormatter
import java.util.Locale
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.doubleOrNull

/**
 * Bubbles Wrapped (GET /me/wrapped). The words of every card are fixed on the server; the app adds only the intro, the finale and the
 * states around them, the same as the website.
 */
data class WrappedStat(val label: String, val number: Double?, val unit: String?, val text: String?)

data class WrappedCard(val id: String, val kicker: String, val lead: WrappedStat, val line: String, val stats: List<WrappedStat>, val items: List<String>, val note: String?)

data class Wrapped(
    val state: String, val year: Int, val firstWeeks: Boolean, val title: String, val cards: List<WrappedCard>,
    /** The only facts the share card may hold: how often the person showed up, never anything they logged. */
    val share: List<ShareLine>, val opensOn: String?,
)

data class ShareLine(val field: String, val value: String, val label: String)

private val SHARE_LABELS = listOf(
    "days_with_bubbles" to "days with Bubbles", "logging_days" to "days logged", "active_month" to "most active month",
    "longest_run" to "longest stretch in a row",
)

private fun JsonObject.words(key: String): String? = (this[key] as? JsonPrimitive)?.takeIf { it.isString }?.content?.takeIf { it.isNotBlank() }
private fun JsonObject.number(key: String): Double? = (this[key] as? JsonPrimitive)?.takeIf { !it.isString }?.doubleOrNull

private fun wrappedStat(r: JsonObject?): WrappedStat? {
    val label = r?.words("label") ?: return null
    return WrappedStat(label, r.number("number"), r.words("unit"), r.words("text"))
}

/** Null when the reply is not Wrapped. A card that cannot be read is left out, never guessed. */
fun parseWrapped(o: JsonObject): Wrapped? {
    val state = o.str("state")?.takeIf { it in listOf("ready", "thin", "hold", "unavailable", "closed") } ?: return null
    val cards = if (state != "ready") emptyList() else o.objs("cards").mapNotNull { c ->
        val id = c.words("id") ?: return@mapNotNull null
        val lead = wrappedStat(c.obj("lead")) ?: return@mapNotNull null
        val kicker = c.words("kicker") ?: return@mapNotNull null
        val line = c.words("line") ?: return@mapNotNull null
        WrappedCard(id, kicker, lead, line, c.objs("stats").mapNotNull(::wrappedStat), c.strs("items").filter { it.isNotBlank() }, c.words("note"))
    }
    val facts = o.obj("share")
    val share = SHARE_LABELS.mapNotNull { (field, label) ->
        val value = facts?.words(field)?.trim() ?: facts?.number(field)?.let(::fmtNum)
        value?.let { ShareLine(field, it, label) }
    }
    return Wrapped(state, o.int("year") ?: LocalDate.now().year, o.str("kind") == "first_weeks", o.words("title") ?: "Your year with Bubbles", cards, share, o.words("opens_on"))
}

/** Open from 15 December to 31 January, for the year ending or just ended. The server decides for real; this only hides the rows. */
data class WrappedWindow(val open: Boolean, val year: Int)

fun wrappedWindow(today: LocalDate): WrappedWindow = when {
    today.monthValue == 12 && today.dayOfMonth >= 15 -> WrappedWindow(true, today.year)
    today.monthValue == 1 -> WrappedWindow(true, today.year - 1)
    else -> WrappedWindow(false, today.year)
}

sealed interface WrappedScreenPage {
    data class Words(val title: String, val line: String, val finale: Boolean) : WrappedScreenPage
    data class One(val card: WrappedCard) : WrappedScreenPage
}

/** Intro, one screen per card that came back, then the finale. A page that is not ready has no screens. */
fun wrappedPages(w: Wrapped, list: Boolean): List<WrappedScreenPage> {
    if (w.state != "ready" || w.cards.isEmpty()) return emptyList()
    val intro = if (list) "A look back at your days with Bubbles, one after another." else "A look back at your days with Bubbles. Tap or swipe."
    val end = if (w.firstWeeks) "That was your start. Bubbles will be here for what comes next." else "That was your year. Bubbles will be here for the next one."
    return listOf(WrappedScreenPage.Words(w.title, intro, false)) + w.cards.map { WrappedScreenPage.One(it) } + WrappedScreenPage.Words("Thank you for the company", end, true)
}

/** The next screen; it stops at either end instead of wrapping. */
fun wrappedStep(index: Int, count: Int, direction: Int): Int = (index + direction).coerceIn(0, maxOf(count - 1, 0))

/** A tap on the left third goes back, the rest goes on. */
fun tapDirection(x: Float, width: Float): Int = if (width > 0 && x / width < 0.3f) -1 else 1

/** 1234 as "1,234" in the Indian grouping the website uses. */
fun countLabel(n: Double): String = NumberFormat.getIntegerInstance(Locale("en", "IN")).format(Math.round(n))

/** "15 December" for the day Wrapped opens. */
fun opensOnLabel(iso: String?): String =
    iso?.let { runCatching { LocalDate.parse(it.take(10)).format(DateTimeFormatter.ofPattern("d MMMM", Locale.UK)) }.getOrNull() } ?: "15 December"
