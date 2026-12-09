package `in`.heybubbles.app

import `in`.heybubbles.app.data.SseParser
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Test

class SseParserTest {
    private fun events(vararg lines: String) = SseParser().let { p -> lines.mapNotNull { p.feed(it) } }

    @Test fun readsNamedDeltaEvent() {
        val e = events("event: delta", """data: {"text":"Hi"}""", "")
        assertEquals(1, e.size)
        assertEquals("delta", e[0].event)
        assertEquals("""{"text":"Hi"}""", e[0].data)
    }

    @Test fun commentPingsAreIgnored() {
        val e = events(": ping", "", "event: done", "data: {}", "")
        assertEquals(listOf("done"), e.map { it.event })
    }

    @Test fun unnamedEventIsMessage() {
        assertEquals("message", events("data: x", "")[0].event)
    }

    @Test fun multiLineDataJoinsWithNewlines() {
        assertEquals("a\nb", events("data: a", "data: b", "")[0].data)
    }

    @Test fun blankLineWithoutDataProducesNothing() {
        assertNull(events("", "").firstOrNull())
    }

    @Test fun twoEventsInOneStream() {
        val e = events("event: delta", "data: one", "", "event: delta", "data: two", "")
        assertEquals(listOf("one", "two"), e.map { it.data })
    }
}
