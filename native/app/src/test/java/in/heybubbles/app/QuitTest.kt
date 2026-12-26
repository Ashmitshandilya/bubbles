package `in`.heybubbles.app

import `in`.heybubbles.app.data.QuitProgress
import `in`.heybubbles.app.data.blankForm
import `in`.heybubbles.app.data.Habit
import `in`.heybubbles.app.data.gapWords
import `in`.heybubbles.app.data.leadingBlanks
import `in`.heybubbles.app.data.moneyWords
import `in`.heybubbles.app.data.parseQuit
import `in`.heybubbles.app.data.planBody
import `in`.heybubbles.app.data.quitLink
import `in`.heybubbles.app.data.surf
import `in`.heybubbles.app.data.unitsWords
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.jsonObject
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Test

class QuitTest {
    private val progress = QuitProgress(3, 2, 2, 0.1f, null, null, emptyList(), null, 0, null)

    @Test fun aDayWithoutACheckInIsSaidAsAGapAndNoNumberIsNotZero() {
        assertEquals("2 days not checked in", gapWords(progress))
        assertNull(moneyWords(null))
        assertEquals("No units logged this week", unitsWords(progress))
    }

    @Test fun linksOpenOnlyTheQuitPage() {
        assertEquals(null to null, quitLink("/quit"))
        assertEquals("tobacco" to null, quitLink("/quit?urge=tobacco"))
        assertEquals(null to "alcohol", quitLink("/quit?slip=alcohol"))
        assertEquals(null to null, quitLink("/quit?urge=other"))
        assertNull(quitLink("/family"))
    }

    @Test fun halfFilledIfThensAndEmptyReasonsAreLeftOut() {
        val form = blankForm(Habit("tobacco", "Tobacco", emptyList(), emptyList()), null).copy(goal = "quit", reasons = listOf(" ", "My lungs"), ifThen = listOf("If" to "", "after lunch" to "walk"), dailySpend = "")
        assertEquals(
            """{"goal":"quit","reasons":["My lungs"],"if_then":[{"when":"after lunch","then":"walk"}],"daily_spend":null,"forms":["smoking"]}""",
            planBody("tobacco", form).toString(),
        )
    }

    @Test fun thePageIsReadOnlyFromASuccessfulReply() {
        assertNull(parseQuit(Json.parseToJsonElement("""{"status":"not_saved"}""").jsonObject, Json))
        val s = parseQuit(Json.parseToJsonElement("""{"status":"success","menu":{"shown":true,"name":"Habits"}}""").jsonObject, Json)!!
        assertEquals("Habits", s.name)
        assertNull(s.consent)
    }

    @Test fun theWaveEndsAndTheMonthStartsUnderItsWeekday() {
        assertEquals(0f, surf(999).first)
        assertEquals(2, leadingBlanks("2026-12-01"))   // a Tuesday, Sunday first
        assertEquals(0, leadingBlanks(null))
    }
}
