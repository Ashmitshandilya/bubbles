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
}
