package `in`.heybubbles.app

import `in`.heybubbles.app.data.OrganStatus
import `in`.heybubbles.app.data.pixelSummary
import `in`.heybubbles.app.data.safetyReply
import `in`.heybubbles.app.data.softBrain
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.jsonObject
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Test

class MindTest {
    private fun obj(t: String) = Json.parseToJsonElement(t).jsonObject

    @Test fun noBrainStateEverSaysAllIsFine() {
        OrganStatus.entries.forEach { s -> listOf("fine", "healthy", "normal").forEach { assertFalse(softBrain(s).lowercase().contains(it)) } }
    }

    @Test fun aSafetyAnswerSaysNothingWasSaved() {
        assertEquals("Nothing was saved from this message.", safetyReply(obj("""{"status":"safety","message":"Call 112."}"""))!!.note)
        assertNull(safetyReply(obj("""{"status":"success"}""")))
    }

    @Test fun aYearWithNoCheckInsCountsNothing() {
        assertEquals("0 days with a check-in: Rough 0, Low 0, Okay 0, Good 0, Great 0.", pixelSummary(obj("{}")))
    }
}
