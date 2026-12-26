package `in`.heybubbles.app

import `in`.heybubbles.app.data.Entry
import `in`.heybubbles.app.data.Lane
import `in`.heybubbles.app.data.Menu
import `in`.heybubbles.app.data.Voice
import `in`.heybubbles.app.data.buildMonth
import `in`.heybubbles.app.data.choices
import `in`.heybubbles.app.data.daySentence
import `in`.heybubbles.app.data.liveLines
import `in`.heybubbles.app.data.markShare
import `in`.heybubbles.app.data.nextVisit
import `in`.heybubbles.app.data.ribbonDays
import `in`.heybubbles.app.data.roomsFor
import `in`.heybubbles.app.data.text
import `in`.heybubbles.app.data.todayValue
import `in`.heybubbles.app.data.widgetDay
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test
import java.time.LocalDate

private val TODAY: LocalDate = LocalDate.of(2026, 12, 26)

private fun entry(back: Long, vararg values: Pair<String, Number>) = TODAY.minusDays(back).toString().let { date ->
    Entry("e$back", date, JsonObject(values.associate { (k, v) -> k to JsonPrimitive(v) }))
}

/** Today's lanes, the month on Days, the 7-day ribbon and the rooms: the website's rules (month.test.ts, check-in, places). */
class DaysTest {
    @Test fun aDayWithNothingIsAGapNeverZero() {
        val month = buildMonth(mapOf("sleep" to listOf(entry(0, "duration" to 6), entry(0, "duration" to 1)), "mood" to listOf(entry(0, "mood" to 6), entry(0, "mood" to 8)), "hydration" to emptyList()), TODAY)
        assertEquals(30, month.days.size)
        val today = month.days.last()
        assertEquals(7.0, today.values.getValue(Lane.Sleep), 0.0)
        assertEquals(7.0, today.values.getValue(Lane.Mood), 0.0)
        assertNull(today.values[Lane.Water])
        assertTrue(Lane.Water !in today.unknown)
        // Movement never loaded: unknown, not "not logged".
        assertTrue(Lane.Movement in today.unknown)
        assertEquals("Sleep 7 h and mood 7/10. Water not logged. Movement not shown here.", daySentence(today))
        assertEquals("Sleep, mood and water not logged. Movement not shown here.", daySentence(month.days.first()))
        assertEquals(1, month.logged.getValue(Lane.Sleep))
    }

    @Test fun daysOlderThanAFullReadAreNotShown() {
        val rows = (0 until 200).map { entry((it % 10).toLong(), "volume" to 100) }
        val month = buildMonth(mapOf("hydration" to rows), TODAY)
        assertEquals(2000.0, month.days.last().values.getValue(Lane.Water), 0.0)
        assertTrue(Lane.Water in month.days.first().unknown)
        assertTrue(Lane.Water in month.days[month.days.size - 10].unknown)
    }

    @Test fun marksAndWords() {
        assertEquals(0.18f, markShare(1.0, 100.0))
        assertEquals("1.3 L", Lane.Water.text(1300.0))
        assertEquals("250 ml", Lane.Water.text(250.0))
        assertEquals("30 min", Lane.Movement.text(30.0))
    }

    @Test fun laneValuesAreTodaysOnly() {
        assertNull(Lane.Sleep.todayValue(listOf(entry(1, "duration" to 8)), TODAY))
        assertEquals("Good", Lane.Mood.todayValue(listOf(entry(0, "mood" to 8), entry(0, "mood" to 2)), TODAY))
        assertEquals("7 / 10", Lane.Mood.todayValue(listOf(entry(0, "mood" to 7)), TODAY))
        assertEquals("500 ml", Lane.Water.todayValue(listOf(entry(0, "volume" to 250), entry(0, "volume" to 250)), TODAY))
        assertEquals("2026-12-26", (Lane.Sleep.choices(TODAY).first().body["date"] as JsonPrimitive).content)
    }

    @Test fun theRibbonSaysWhatWasLogged() {
        val days = ribbonDays(mapOf("sleep" to listOf(entry(0, "duration" to 7)), "nutrition" to listOf(entry(0, "calories" to 300))), TODAY)
        assertEquals(7, days.size)
        assertEquals(2, days.last().level)
        assertTrue(days.last().label.endsWith("sleep and meals logged"))
        assertTrue(days.first().label.endsWith("not logged"))
    }

    @Test fun roomsFollowTheSetupAndPartnerStaysReachable() {
        val (main, also) = roomsFor(Menu(sections = setOf("care"), hidden = setOf("cycle", "fitness"), cycleVisible = false), communityOpen = false)
        assertTrue(main.none { it.id == "cycle" || it.id == "fitness" || it.id == "community" })
        assertEquals("mind", main.first().id)
        assertEquals(listOf("quit", "partner"), also.map { it.id })
        val (mine, _) = roomsFor(Menu(sections = setOf("cycle"), quitShown = true), communityOpen = true)
        assertEquals("cycle", mine.first().id)
        // Until the server has answered, Cycle stays hidden.
        assertTrue(roomsFor(Menu(), communityOpen = false).first.none { it.id == "cycle" })
    }

    @Test fun roomLinesComeOnlyFromLogs() {
        assertTrue(liveLines(emptyMap(), emptyList(), null, TODAY).isEmpty())
        val lines = liveLines(mapOf("mood" to listOf(entry(1, "mood" to 6))), emptyList(), 14, TODAY)
        assertEquals("Mood last logged yesterday.", lines["mind"])
        assertEquals("Day 14 since your last period started.", lines["cycle"])
        val visit = Entry("v", TODAY.minusDays(3).toString(), JsonObject(mapOf("recommendations" to JsonPrimitive("Next visit: 2027-01-05"))))
        assertEquals(LocalDate.of(2027, 1, 5), nextVisit(listOf(visit), TODAY))
    }

    @Test fun theWidgetWaitsForAllThreeAndNeverGuesses() {
        assertNull(widgetDay(mapOf("sleep" to emptyList(), "hydration" to emptyList()), TODAY))
        val day = widgetDay(mapOf("sleep" to listOf(entry(0, "duration" to 7)), "hydration" to emptyList(), "activity" to emptyList()), TODAY)!!
        assertEquals("7 h", day.sleep)
        assertNull(day.water)
    }

    @Test fun moodReadsTheSameAtNight() {
        assertEquals(Voice(false).saved(Lane.Mood, "mood: low"), Voice(true).saved(Lane.Mood, "mood: low"))
        assertEquals("Locked in: 7 h of sleep.", Voice(true).saved(Lane.Sleep, "7 h of sleep"))
        assertEquals("Good morning, Asha.", Voice(false).greeting("Good morning", "Asha"))
    }
}
