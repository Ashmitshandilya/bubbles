package `in`.heybubbles.app

import `in`.heybubbles.app.data.opensOnLabel
import `in`.heybubbles.app.data.parseWrapped
import `in`.heybubbles.app.data.tapDirection
import `in`.heybubbles.app.data.wrappedPages
import `in`.heybubbles.app.data.wrappedWindow
import `in`.heybubbles.app.data.objs
import `in`.heybubbles.app.data.str
import `in`.heybubbles.app.data.bool
import `in`.heybubbles.app.data.int
import java.io.File
import java.time.LocalDate
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.jsonObject
import org.junit.Assert.assertEquals
import org.junit.Test

class WrappedTest {
    private fun wrapped(t: String) = parseWrapped(Json.parseToJsonElement(t).jsonObject)

    /** The same calendar the server and the website are held to. */
    @Test fun opensOnTheSameDaysAsTheServerAndTheWebsite() {
        val fixture = Json.parseToJsonElement(File("../../frontend/app/wrapped/window.fixture.json").readText()).jsonObject
        fixture.objs("cases").forEach { c ->
            val got = wrappedWindow(LocalDate.parse(c.str("today")!!))
            assertEquals(c.str("today"), c.bool("open") to c.int("year"), got.open to got.year)
        }
    }

    @Test fun theShareCardHoldsOnlyTheAllowedFacts() {
        val w = wrapped("""{"state":"ready","year":2026,"share":{"logging_days":40,"active_month":"June","sleep_hours":6,"mood":"low"},
            "cards":[{"id":"days","kicker":"Days","lead":{"label":"days","number":40},"line":"You were here."},{"id":"bad","kicker":"x"}]}""")!!
        assertEquals(listOf("logging_days" to "40", "active_month" to "June"), w.share.map { it.field to it.value })
        assertEquals(1, w.cards.size)
        assertEquals(3, wrappedPages(w, list = false).size)
    }

    @Test fun aPageThatIsNotReadyHasNoScreens() {
        assertEquals(0, wrappedPages(wrapped("""{"state":"thin","cards":[]}""")!!, list = true).size)
        assertEquals("15 December", opensOnLabel(null))
        assertEquals(-1, tapDirection(10f, 100f))
        assertEquals(1, tapDirection(60f, 100f))
    }
}
