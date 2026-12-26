package `in`.heybubbles.app.data

import kotlinx.serialization.json.JsonObject

/** One result the reader page found. Every judgement (ready, blocked, what to ask) is made by the website's reading code in that page. */
data class LabRow(
    val id: String, val known: Boolean, val name: String, val value: String, val unit: String, val printedRange: String,
    val ready: Boolean, val blocked: Boolean, val saved: Boolean,
    /** The unit most labs print for this test, or empty. */
    val usual: String, val useUsual: Boolean, val suggestion: String?, val questions: List<String>,
)

data class LabReading(val date: String, val dateFound: Boolean, val lab: String, val rows: List<LabRow>) {
    /** Ticked to begin with: what reads cleanly and is not saved yet. */
    fun firstTicks(): Set<String> = rows.filter { it.ready && !it.saved }.map { it.id }.toSet()

    /** What Save would send. A blocked or already saved row never goes, whatever is ticked. */
    fun chosen(ticked: Set<String>): List<LabRow> = rows.filter { it.id in ticked && !it.blocked && !it.saved }
}

/** The state the reader page hands back (native/reader/entry.ts). */
fun parseReading(o: JsonObject): LabReading = LabReading(
    date = o.str("date").orEmpty(),
    dateFound = o.bool("dateFound") != false,
    lab = o.str("lab").orEmpty(),
    rows = o.objs("rows").mapNotNull { r ->
        LabRow(
            id = r.str("id") ?: return@mapNotNull null,
            known = r.bool("known") == true,
            name = r.str("name").orEmpty(), value = r.str("value").orEmpty(), unit = r.str("unit").orEmpty(),
            printedRange = r.str("printedRange").orEmpty(),
            ready = r.bool("ready") == true,
            // A row the page did not call safe to save is treated as blocked, never as fine.
            blocked = r.bool("blocked") != false,
            saved = r.bool("saved") == true,
            usual = r.str("usual").orEmpty(), useUsual = r.bool("useUsual") == true,
            suggestion = r.str("suggestion"), questions = r.strs("questions"),
        )
    },
)

/** Which file inside the app answers a request from the reader page, and as what type. Nothing outside this list exists for the page. */
object ReaderFiles {
    private const val SCRIPT = "text/javascript"

    fun resolve(path: String): Pair<String, String>? = when {
        path == "index.html" -> "reader/index.html" to "text/html"
        path == "reader.js" || path == "worker.min.js" || path == "pdf.worker.min.mjs" -> "reader/$path" to SCRIPT
        // The text reader asks for whichever build suits the phone; the app carries one, which suits every phone it runs on.
        path.startsWith("core/tesseract-core") && path.endsWith(".js") && ".." !in path -> "reader/core/tesseract-core-simd-lstm.wasm.js" to SCRIPT
        path == "lang/eng.traineddata.gz" -> "reader/lang/eng.bin" to "application/octet-stream"
        else -> null
    }
}
