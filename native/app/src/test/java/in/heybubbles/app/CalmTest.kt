package `in`.heybubbles.app

import `in`.heybubbles.app.data.Breathing
import `in`.heybubbles.app.data.CalmSound
import `in`.heybubbles.app.data.bedtimeLine
import `in`.heybubbles.app.data.calmSessionBody
import `in`.heybubbles.app.data.nightEnding
import java.time.LocalDateTime
import kotlin.math.abs
import kotlin.random.Random
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.jsonObject
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

class CalmTest {
    @Test fun aRunIsWholeRoundsAndTheStepsFollowTheClock() {
        val box = Breathing.TECHNIQUES.first { it.id == "box" }.steps
        assertEquals(0, Breathing.runSeconds(box, 2) % 16)
        assertEquals("Breathe in", Breathing.momentAt(box, 0.0)!!.step.label)
        assertEquals("Hold gently", Breathing.momentAt(box, 4.5)!!.step.label)
        assertEquals(1, Breathing.momentAt(box, 17.0)!!.round)
    }

    @Test fun aNightIsDatedByTheMorningItEnds() {
        assertEquals("2026-12-27", nightEnding(LocalDateTime.of(2026, 12, 26, 23, 0)).toString())
        assertEquals("2026-12-26", nightEnding(LocalDateTime.of(2026, 12, 26, 1, 0)).toString())
    }

    @Test fun bedtimeIsSaidOnlyWhenTheServerSentOne() {
        fun line(t: String) = bedtimeLine(Json.parseToJsonElement(t).jsonObject)
        assertEquals("Your usual bedtime is 23:10", line("""{"bedtime":"23:10","winddown":"22:40","basis":"your logs"}"""))
        assertNull(line("""{"bedtime":"23:10"}"""))
        assertNull(bedtimeLine(null))
    }

    @Test fun aSessionNeverGoesAsZeroMinutes() {
        assertEquals("0.5", calmSessionBody("x", "breathe", 5.0, null, null)["minutes"].toString())
    }

    @Test fun everySoundIsQuietEnoughAndTheTimerCoversItsMinutes() {
        CalmSound.SOUNDS.forEach { sound ->
            val loop = CalmSound.render(sound.id, Random(1))
            assertTrue(sound.id, loop.isNotEmpty() && loop.all { it.isFinite() && abs(it) <= 0.901f })
            val played = (CalmSound.loops(15, loop.size) + 1L) * loop.size
            assertTrue(sound.id, played >= 15L * 60 * CalmSound.SAMPLE_RATE)
        }
    }
}
