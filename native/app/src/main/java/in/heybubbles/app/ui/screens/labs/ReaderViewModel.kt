package `in`.heybubbles.app.ui.screens.labs

import android.annotation.SuppressLint
import android.content.Context
import android.net.Uri
import android.os.Handler
import android.os.Looper
import android.webkit.ConsoleMessage
import android.webkit.JavascriptInterface
import android.webkit.WebChromeClient
import android.webkit.WebResourceRequest
import android.webkit.WebResourceResponse
import android.webkit.WebView
import android.webkit.WebViewClient
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import androidx.webkit.WebViewAssetLoader
import java.io.File
import kotlinx.coroutines.Job
import kotlinx.coroutines.launch
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.jsonArray
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive
import `in`.heybubbles.app.data.Api
import `in`.heybubbles.app.data.LabReading
import `in`.heybubbles.app.data.ReaderFiles
import `in`.heybubbles.app.data.arr
import `in`.heybubbles.app.data.friendly
import `in`.heybubbles.app.data.parseReading
import `in`.heybubbles.app.data.str

sealed interface ReaderStage {
    data object Idle : ReaderStage
    data class Reading(val text: String, val progress: Float) : ReaderStage
    data object Confirm : ReaderStage
    data class Saving(val done: Int, val total: Int) : ReaderStage
    data class Done(val saved: Int) : ReaderStage
    data class Problem(val message: String) : ReaderStage
}

private const val HOST = "https://appassets.androidplatform.net"
private const val UNREADABLE = "I could not read that file on this phone. Try the PDF your lab sent, or a clearer photo."

/**
 * Reads a report on the phone. The file is handed to a page inside the app (the website's own reading code) that cannot reach the network,
 * and only the rows the person ticks are ever sent, through the same POST /health/labs as a result typed by hand.
 */
class ReaderViewModel(private val context: Context, private val api: Api) : ViewModel() {
    var stage by mutableStateOf<ReaderStage>(ReaderStage.Idle)
        private set
    var reading by mutableStateOf<LabReading?>(null)
        private set
    var ticked by mutableStateOf<Set<String>>(emptySet())
        private set
    var lab by mutableStateOf("")
    var failed by mutableStateOf("")
        private set

    /** The reader page. The screen keeps it attached (and tiny), because a scanned PDF is only drawn while the page is on screen. */
    var web by mutableStateOf<WebView?>(null)
        private set

    private val main = Handler(Looper.getMainLooper())
    private var run = 0
    private var edits = 0
    private var job: Job? = null

    /** A photo taken for this report. It is deleted as soon as the page has read it. */
    private var photo: File? = null
    /** Where the camera app was asked to put it (kept here so it survives the screen being rebuilt while the camera is open). */
    var photoUri: Uri? = null

    fun newPhoto(): File {
        dropPhoto()
        val dir = File(context.cacheDir, "shared").apply { mkdirs() }
        return File(dir, "report.jpg").also { photo = it }
    }

    private fun dropPhoto() { photo?.delete(); photo = null }

    fun problem(message: String) { close(); stage = ReaderStage.Problem(message) }

    fun reset() {
        close()
        dropPhoto()
        stage = ReaderStage.Idle
        reading = null; ticked = emptySet(); lab = ""; failed = ""
    }

    private fun close() {
        run++
        job?.cancel()
        web?.let { it.removeJavascriptInterface("Reader"); it.destroy() }
        web = null
    }

    override fun onCleared() { close(); dropPhoto() }

    fun read(source: Uri, isPdf: Boolean) {
        close()
        reading = null; failed = ""
        stage = ReaderStage.Reading("Getting ready", 0f)
        val mine = run
        job = viewModelScope.launch {
            val catalog: JsonObject
            try { catalog = api.getJson("/labs/catalog") } catch (e: Exception) { if (mine == run) problem(e.friendly()); return@launch }
            // What is already saved only stops a report being added twice, so a failed read of it does not stop the reading.
            val saved = runCatching { JsonArray(api.getJson("/health/labs?days=730").arr("entries")) }.getOrDefault(JsonArray(emptyList()))
            if (mine != run) return@launch
            runCatching { web = page(mine, source, isPdf, "bubblesReader.read($isPdf, $catalog, $saved)") }.onFailure { problem(UNREADABLE) }
        }
    }

    @SuppressLint("SetJavaScriptEnabled")
    private fun page(mine: Int, source: Uri, isPdf: Boolean, start: String): WebView {
        val loader = WebViewAssetLoader.Builder()
            .addPathHandler("/reader/") { path ->
                val file = ReaderFiles.resolve(path) ?: return@addPathHandler null
                runCatching { WebResourceResponse(file.second, null, context.assets.open(file.first)) }.getOrNull()
            }
            .addPathHandler("/input/") { path ->
                if (path != "report") return@addPathHandler null
                runCatching { WebResourceResponse(if (isPdf) "application/pdf" else "image/jpeg", null, context.contentResolver.openInputStream(source)) }.getOrNull()
            }
            .build()
        return WebView(context).apply {
            settings.javaScriptEnabled = true
            settings.allowFileAccess = false
            settings.allowContentAccess = false
            settings.blockNetworkLoads = true
            webChromeClient = object : WebChromeClient() {
                override fun onConsoleMessage(m: ConsoleMessage): Boolean {
                    android.util.Log.d("LabReader", "${m.message()} (${m.sourceId().substringAfterLast('/')}:${m.lineNumber()})")
                    return true
                }
            }
            webViewClient = object : WebViewClient() {
                override fun shouldInterceptRequest(view: WebView, request: WebResourceRequest): WebResourceResponse? = loader.shouldInterceptRequest(request.url)
                override fun shouldOverrideUrlLoading(view: WebView, request: WebResourceRequest): Boolean = true
            }
            addJavascriptInterface(Listener(mine, start), "Reader")
            loadUrl("$HOST/reader/index.html")
        }
    }

    /** What the page says (it calls from its own thread). Anything from a read that was stopped is ignored. */
    private inner class Listener(private val mine: Int, private val start: String) {
        private fun post(block: () -> Unit) { main.post { if (mine == run) block() } }

        @JavascriptInterface fun ready() = post { web?.evaluateJavascript(start, null) }
        @JavascriptInterface fun progress(text: String, fraction: Double) = post { stage = ReaderStage.Reading(text, fraction.toFloat().coerceIn(0f, 1f)) }
        @JavascriptInterface fun problem(message: String) = post { dropPhoto(); this@ReaderViewModel.problem(message) }

        @JavascriptInterface fun done(state: String) = post {
            dropPhoto()
            val found = runCatching { parseReading(Json.parseToJsonElement(state).jsonObject) }.getOrNull()
            if (found == null) { this@ReaderViewModel.problem(UNREADABLE); return@post }
            reading = found; lab = found.lab; ticked = found.firstTicks(); failed = ""
            stage = ReaderStage.Confirm
        }
    }

    /** Runs a call on the page that answers with the new state. Only the answer to the newest call is kept, so typing never jumps back. */
    private fun ask(call: String) {
        val mine = run
        val order = ++edits
        web?.evaluateJavascript(call) { result ->
            if (mine != run || order != edits) return@evaluateJavascript
            val next = runCatching { parseReading(Json.parseToJsonElement(Json.parseToJsonElement(result).jsonPrimitive.content).jsonObject) }.getOrNull()
                ?: return@evaluateJavascript
            reading = next
            ticked = ticked.filter { id -> next.rows.any { it.id == id && !it.blocked } }.toSet()
        }
    }

    private fun quoted(s: String) = JsonPrimitive(s).toString()

    /** [field] is "name", "value" or "unit". The same checks as on first reading run again in the page. */
    fun edit(id: String, field: String, value: String) {
        reading = reading?.let { r ->
            r.copy(rows = r.rows.map {
                if (it.id != id) it else when (field) { "name" -> it.copy(name = value); "value" -> it.copy(value = value); else -> it.copy(unit = value) }
            })
        }
        ask("bubblesReader.edit(${quoted(id)}, ${quoted(field)}, ${quoted(value)})")
    }

    fun remove(id: String) {
        ticked = ticked - id
        reading = reading?.let { r -> r.copy(rows = r.rows.filter { it.id != id }) }
        ask("bubblesReader.remove(${quoted(id)})")
    }

    fun setDate(value: String) {
        reading = reading?.copy(date = value)
        ask("bubblesReader.setDate(${quoted(value)})")
    }

    fun toggle(id: String) { ticked = if (id in ticked) ticked - id else ticked + id }

    /** Sends the ticked rows one by one and stops at the first that fails, keeping what is left to try again. */
    fun save() {
        val r = reading ?: return
        val ids = r.chosen(ticked).map { it.id }
        if (r.date.isBlank() || ids.isEmpty() || stage != ReaderStage.Confirm) return
        stage = ReaderStage.Saving(0, ids.size); failed = ""
        val mine = run
        web?.evaluateJavascript("bubblesReader.bodies(${JsonArray(ids.map { JsonPrimitive(it) })}, ${quoted(lab)})") { result ->
            if (mine != run) return@evaluateJavascript
            val bodies = runCatching { Json.parseToJsonElement(result).jsonArray.map { it.jsonObject } }.getOrNull()
            if (bodies == null) { failed = "That didn't work."; stage = ReaderStage.Confirm; return@evaluateJavascript }
            job = viewModelScope.launch {
                var done = 0
                for (item in bodies) {
                    stage = ReaderStage.Saving(done, bodies.size)
                    try {
                        api.sendJson("POST", "/health/labs", item["body"] as JsonObject)
                        done++
                    } catch (e: Exception) {
                        failed = e.friendly()
                        break
                    }
                }
                if (mine != run) return@launch
                if (failed.isEmpty()) { close(); reading = null; ticked = emptySet(); stage = ReaderStage.Done(done) }
                else {
                    stage = ReaderStage.Confirm
                    // Those that reached Bubbles leave the list; the rest stay to try again.
                    bodies.take(done).mapNotNull { it.str("id") }.forEach { remove(it) }
                }
            }
        }
    }
}
