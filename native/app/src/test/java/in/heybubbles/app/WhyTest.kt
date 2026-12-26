package `in`.heybubbles.app

import `in`.heybubbles.app.data.parseWhy
import `in`.heybubbles.app.data.whyPath
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.jsonObject
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Test

class WhyTest {
    private fun why(text: String) = parseWhy(Json.parseToJsonElement(text).jsonObject)

    @Test fun readsTheAnswerAsSent() {
        val w = why("""{"state":"ready","feeling":{"key":"tired"},"feelings":[{"key":"tired","label":"Tired"}],"headline":"Less sleep than usual.",
            "changed":[{"name":"Sleep","today":"5 h","usual":"7 h","level":"low","at":0.2},{"name":"Water","today":"6","usual":"6","level":"odd"}],
            "before":[{"text":"Short nights came first.","record":"4 of 6 days"}],"gaps":[{"text":"No meals logged."}],
            "step":{"text":"Drink a glass of water.","log":"hydration"},"note":"Not a diagnosis.","urgent":"Call 112."}""")!!
        assertEquals("lower than usual", w.changed[0].levelWord)
        assertEquals("about usual", w.changed[1].levelWord)
        assertEquals("hydration", w.stepLog)
        assertEquals(listOf("No meals logged."), w.gaps)
    }

    @Test fun anythingElseIsNotAnAnswer() {
        assertNull(why("""{"state":"success"}"""))
        assertNull(why("""{}"""))
    }

    @Test fun theFeelingIsEncoded() {
        assertEquals("/me/why", whyPath(null))
        assertEquals("/me/why?feeling=low+mood", whyPath("low mood"))
    }
}
