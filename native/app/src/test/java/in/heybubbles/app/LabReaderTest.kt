package `in`.heybubbles.app

import `in`.heybubbles.app.data.ReaderFiles
import `in`.heybubbles.app.data.parseReading
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.jsonObject
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

class LabReaderTest {
    private fun read(text: String) = parseReading(Json.parseToJsonElement(text).jsonObject)

    @Test fun onlyACleanNewRowStartsTickedAndABlockedOneNeverGoes() {
        val r = read("""{"date":"2026-12-01","dateFound":true,"lab":"City Lab","rows":[
            {"id":"a","ready":true,"blocked":false,"saved":false},{"id":"b","ready":false,"blocked":true,"saved":false},
            {"id":"c","ready":true,"blocked":false,"saved":true},{"id":"d","ready":true}]}""")
        // Row d does not say it is safe, so it counts as blocked.
        assertTrue(r.rows.first { it.id == "d" }.blocked)
        assertEquals(setOf("a", "d"), r.firstTicks())
        assertEquals(listOf("a"), r.chosen(setOf("a", "b", "c", "d")).map { it.id })
    }

    @Test fun thePageCanReadOnlyTheAppsOwnFiles() {
        assertEquals("reader/index.html" to "text/html", ReaderFiles.resolve("index.html"))
        assertEquals("reader/core/tesseract-core-simd-lstm.wasm.js", ReaderFiles.resolve("core/tesseract-core-lstm.wasm.js")?.first)
        assertEquals("reader/lang/eng.bin", ReaderFiles.resolve("lang/eng.traineddata.gz")?.first)
        listOf("../shared/report.jpg", "core/tesseract-core/../../x.js", "lang/hin.traineddata.gz", "other.js", "").forEach { assertNull(it, ReaderFiles.resolve(it)) }
    }
}
