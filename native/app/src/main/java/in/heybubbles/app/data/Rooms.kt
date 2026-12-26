package `in`.heybubbles.app.data

import java.time.LocalDate
import java.time.temporal.ChronoUnit

/** What stands inside Spaces, as on the website (lib/places.ts, spaces/live.ts). [id] is the screen it opens. */
data class Room(val id: String, val title: String, val about: String, val action: String)

private val ROOMS = listOf(
    Room("cycle", "Cycle", "Periods, phases and what moves with them.", "Open cycle"),
    Room("care", "Care", "Get ready for a visit, with your records in one place.", "Prepare"),
    Room("calm", "Calm", "Breathing, a wind-down and sleep sounds.", "Breathe"),
    Room("mind", "Mind", "How you have been feeling, and a check-in.", "Check in"),
    Room("fitness", "Fitness", "A plan for food and movement that fits you.", "Today's plan"),
    Room("orbit", "Orbit", "The people close to you, thought through.", "Open"),
    Room("family", "Family", "Notes and reminders for a parent you look after.", "Open"),
    Room("quit", "Quit", "Support to cut down or stop, at your pace.", "Open"),
    Room("community", "Community", "Read and ask.", "Open"),
)

private val PARTNER = Room("partner", "Partner sharing", "Choose what one trusted person can see.", "Open")

/**
 * The person's rooms: [first] as cards with their own first (Cycle if they have it, else Quit, else Mind), [second] as single lines.
 * Nobody is shown a room their setup hides. Until the server has answered, Cycle stays hidden. Partner sharing is always reachable,
 * because someone may be shared with whatever their own setup is.
 */
fun roomsFor(menu: Menu, communityOpen: Boolean): Pair<List<Room>, List<Room>> {
    val hidden = menu.hidden.toMutableSet()
    if (!menu.cycleVisible || menu.sections?.contains("cycle") != true) hidden += "cycle"
    if (!communityOpen) hidden += "community"
    val open = ROOMS.filter { it.id == "quit" || it.id !in hidden }.map { if (it.id == "quit") it.copy(title = menu.quitName) else it }
    fun quiet(r: Room) = r.id == "community" || (r.id == "quit" && !menu.quitShown)
    val main = open.filterNot(::quiet)
    val own = main.firstOrNull { it.id == "cycle" } ?: main.firstOrNull { it.id == "quit" } ?: main.firstOrNull { it.id == "mind" }
    return (if (own != null) listOf(own) + (main - own) else main) to (open.filter(::quiet) + PARTNER)
}

private fun ago(day: LocalDate, today: LocalDate): String = when (val n = ChronoUnit.DAYS.between(day, today)) {
    0L -> "today"
    1L -> "yesterday"
    else -> "$n days ago"
}

private fun latest(entries: List<Entry>?, today: LocalDate): LocalDate? = entries.orEmpty().mapNotNull { it.day }.filter { !it.isAfter(today) }.maxOrNull()

/** The next booked visit (a visit's own date, or the "next visit" line in its notes), or null. */
fun nextVisit(visits: List<Entry>, today: LocalDate): LocalDate? {
    val next = Regex("""Next visit:\s*(\d{4}-\d{2}-\d{2})""")
    return visits.flatMap { v ->
        listOfNotNull(v.day, v.text("recommendations")?.let { next.find(it) }?.groupValues?.get(1)?.let { runCatching { LocalDate.parse(it) }.getOrNull() })
    }.filter { !it.isBefore(today) }.minOrNull()
}

/** One true line per room, from what the person logged. No data, no line: the room then says what it is for. */
fun liveLines(entries: Map<String, List<Entry>>, visits: List<Entry>, cycleDay: Int?, today: LocalDate): Map<String, String> = buildMap {
    cycleDay?.let { put("cycle", "Day $it since your last period started.") }
    nextVisit(visits, today)?.let { put("care", "Next visit ${shortDate(it)}.") }
    latest(entries["mood"], today)?.let { put("mind", "Mood last logged ${ago(it, today)}.") }
    latest(entries["activity"], today)?.let { put("fitness", "Movement last logged ${ago(it, today)}.") }
}

fun shortDate(day: LocalDate): String = day.format(java.time.format.DateTimeFormatter.ofPattern("d MMM", java.util.Locale.getDefault()))
