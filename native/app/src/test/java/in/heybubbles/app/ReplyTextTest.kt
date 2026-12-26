package `in`.heybubbles.app

import `in`.heybubbles.app.data.ReplyText
import org.junit.Assert.assertEquals
import org.junit.Test

/** The urgent and crisis replies must never show their Markdown marks. */
class ReplyTextTest {
    @Test
    fun headingsAndBoldLoseTheirMarksAndStayStrong() {
        val reply = "### Please get urgent help\n\nCall now.\n**Go to emergency care if:**\n- it gets worse"
        assertEquals("Please get urgent help\n\nCall now.\nGo to emergency care if:\n- it gets worse", ReplyText.plain(reply))
        assertEquals(listOf("Please get urgent help", "Go to emergency care if:"), ReplyText.spans(reply).filter { it.strong }.map { it.text })
    }

    @Test
    fun ordinaryTextIsUntouched() {
        listOf("I slept 7 hours.", "Ticket #4 and 2 * 3 = 6", "a) Never\nb) Often", "**not closed", "").forEach {
            assertEquals(it, ReplyText.plain(it))
        }
    }

    @Test
    fun linksToOwnPagesBecomeTheirWordsAndAreListed() {
        val reply = "Ride it out.\n\n[Open the urge helper](/quit?urge=tobacco)"
        assertEquals("Ride it out.\n\nOpen the urge helper", ReplyText.plain(reply))
        assertEquals(listOf("Open the urge helper" to "/quit?urge=tobacco"), ReplyText.links(reply))
        // An outside address is left as typed: nothing in a reply may open the web from a button.
        assertEquals("[x](https://example.com)", ReplyText.plain("[x](https://example.com)"))
    }

    @Test
    fun aLineThatIsOnlyAButtonsLinkIsNotRepeatedInTheWords() {
        val reply = "Ride it out.\n\n[Open the urge helper](/quit?urge=tobacco)"
        assertEquals("Ride it out.", ReplyText.withoutButtonLines(reply) { it.startsWith("/quit") })
        // A link inside a sentence, and a link with no button, stay in the words.
        assertEquals("See [Quit](/quit) today.", ReplyText.withoutButtonLines("See [Quit](/quit) today.") { true })
        assertEquals(reply, ReplyText.withoutButtonLines(reply) { false })
    }
}
