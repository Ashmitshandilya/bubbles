package `in`.heybubbles.app.ui.screens.quit

import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import kotlinx.coroutines.launch
import kotlinx.serialization.json.JsonObject
import `in`.heybubbles.app.data.Api
import `in`.heybubbles.app.data.Purpose
import `in`.heybubbles.app.data.QuitState
import `in`.heybubbles.app.data.friendly
import `in`.heybubbles.app.data.obj
import `in`.heybubbles.app.data.parseQuit
import `in`.heybubbles.app.data.safetyLines
import `in`.heybubbles.app.data.str

/** The whole Quit page. Every write answers with the page as it now is, so there is one copy of it here. */
class QuitViewModel(private val api: Api) : ViewModel() {
    var state by mutableStateOf<QuitState?>(null)
        private set
    var failed by mutableStateOf(false)
        private set
    var busy by mutableStateOf(false)
        private set

    fun load() = viewModelScope.launch {
        failed = false
        try {
            val next = parseQuit(api.getJson("/quit"), api.json)
            if (next == null) failed = true else state = next
        } catch (e: Exception) {
            failed = true
        }
    }

    /** What the three alcohol answers mean. A failure shows nothing rather than a guess. */
    fun audit(body: JsonObject, onDone: (JsonObject) -> Unit) = viewModelScope.launch {
        runCatching { api.sendJson("POST", "/quit/audit", body) }.onSuccess(onDone)
    }

    fun turnOn(purpose: Purpose, onProblem: (String) -> Unit) = viewModelScope.launch {
        try { api.setConsent(purpose.id, true, purpose.textHash, "settings"); load() }
        catch (e: Exception) { onProblem("${e.friendly()} Nothing changed.") }
    }

    /**
     * One write. [onDone] gets the reply when it was saved; a typed word the server is worried about comes back as [onSafety] and nothing
     * is saved.
     */
    fun write(
        method: String, path: String, body: JsonObject? = null, onProblem: (String) -> Unit = {}, onSafety: (List<String>) -> Unit = {},
        onDone: (JsonObject) -> Unit = {},
    ) {
        if (busy) return
        busy = true
        viewModelScope.launch {
            try {
                val reply = api.sendJson(method, path, body)
                if (reply.str("status") == "not_saved") {
                    onSafety(safetyLines(reply.obj("safety")?.str("message")))
                } else {
                    val next = parseQuit(reply, api.json)
                    if (next == null) onProblem("That did not save. Nothing changed. Please try again.") else { state = next; onDone(reply) }
                }
            } catch (e: Exception) {
                onProblem(e.friendly())
            }
            busy = false
        }
    }
}
