package `in`.heybubbles.app

import `in`.heybubbles.app.data.PersonForm
import `in`.heybubbles.app.data.Reading
import `in`.heybubbles.app.data.ReadingForm
import `in`.heybubbles.app.data.clock12
import `in`.heybubbles.app.data.parsePersonView
import `in`.heybubbles.app.data.parseSummary
import `in`.heybubbles.app.data.personProblem
import `in`.heybubbles.app.data.readingBody
import `in`.heybubbles.app.data.readingProblem
import `in`.heybubbles.app.data.readingSeries
import `in`.heybubbles.app.data.splitReading
import `in`.heybubbles.app.data.summaryHtml
import java.time.LocalDate
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.jsonObject
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

class FamilyTest {
    private fun obj(t: String) = Json.parseToJsonElement(t).jsonObject

    @Test fun anUnfinishedReadingIsNotSent() {
        assertEquals("Enter both numbers from the blood pressure monitor.", readingProblem(ReadingForm("bp", "2026-12-26", systolic = "120")))
        assertEquals("The top number should be higher than the bottom number.", readingProblem(ReadingForm("bp", "2026-12-26", systolic = "70", diastolic = "90")))
        assertNull(readingProblem(ReadingForm("weight", "2026-12-26", kg = "62,5")))
        assertEquals("""{"type":"weight","date":"2026-12-26","kg":62.5}""", readingBody(ReadingForm("weight", "2026-12-26", kg = "62,5")).toString())
    }

    @Test fun addingAPersonAsksForTheirAgreement() {
        val f = PersonForm("Mum", "60-69", "female")
        assertEquals("Please confirm that Mum knows you keep these notes and is fine with it.", personProblem(f, adding = true))
        assertNull(personProblem(f, adding = false))
    }

    @Test fun aDayWithoutAReadingStaysAGap() {
        val series = readingSeries("bp", listOf(Reading("1", "bp", "2026-12-25", "08:00", "Blood pressure 128/82 mmHg", null)), LocalDate.parse("2026-12-26"), days = 3)
        assertEquals(listOf(null, 128.0, null), series)
        assertEquals("128/82" to "mmHg", splitReading("Blood pressure 128/82 mmHg"))
        assertEquals("8:05 pm", clock12("20:05"))
    }

    @Test fun aPersonsPageKeepsOnlyWhatItCanRead() {
        val v = parsePersonView(obj("""{"status":"success","person":{"id":"p","name":"Mum"},"latest":{"bp":{"type":"bp","date":"2026-12-26","text":"Blood pressure 190/120 mmHg","level":"urgent"}},
            "attention":[{"level":"urgent","title":"Very high","action":"Call a doctor now."},{"level":"other","action":"x"}]}"""))!!
        assertEquals(1, v.attention.size)
        assertEquals("urgent", v.latest.getValue("bp").level)
        assertFalse(v.latest.containsKey("sugar"))
        assertNull(parsePersonView(obj("""{"status":"not_saved"}""")))
    }

    @Test fun thePrintedSummaryEscapesEveryTypedWordAndShowsGaps() {
        val s = parseSummary(obj("""{"status":"success","person":{"id":"p","name":"<b>Mum</b>","age_band":"60-69","sex_label":"Female"},"window_days":30,"from":"2026-11-26","to":"2026-12-26",
            "readings":[{"type":"bp","label":"Blood pressure","gap":"No readings in these 30 days."}],"questions":[{"id":"q","text":"<script>x</script>"}],"note":"Not a diagnosis."}"""), day = { it })!!
        val html = summaryHtml(s)
        assertFalse(html.contains("<script>"))
        assertFalse(html.contains("<b>Mum"))
        assertTrue(html.contains("No readings in these 30 days."))
        assertTrue(html.contains("That is not the same as nothing happening."))
    }
}
