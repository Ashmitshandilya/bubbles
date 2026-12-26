package `in`.heybubbles.app.ui.screens.family

import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import kotlinx.coroutines.launch
import kotlinx.serialization.json.JsonObject
import `in`.heybubbles.app.data.Api
import `in`.heybubbles.app.data.FamilyOverview
import `in`.heybubbles.app.data.FamilySummary
import `in`.heybubbles.app.data.PersonView
import `in`.heybubbles.app.data.Purpose
import `in`.heybubbles.app.data.friendly
import `in`.heybubbles.app.data.obj
import `in`.heybubbles.app.data.parseFamily
import `in`.heybubbles.app.data.parsePersonView
import `in`.heybubbles.app.data.parseSummary
import `in`.heybubbles.app.data.safetyLines
import `in`.heybubbles.app.data.str

/** The family record. It is read and written only here; nothing from it goes to any other part of the app. */
class FamilyViewModel(private val api: Api) : ViewModel() {
    var overview by mutableStateOf<FamilyOverview?>(null)
        private set
    var view by mutableStateOf<PersonView?>(null)
        private set
    var pick by mutableStateOf<String?>(null)
        private set
    var failed by mutableStateOf(false)
        private set
    var busy by mutableStateOf(false)
        private set

    fun load(keep: String? = pick) = viewModelScope.launch {
        failed = false
        try {
            val next = parseFamily(api.getJson("/family"), api.json) ?: run { failed = true; return@launch }
            overview = next
            val id = next.people.firstOrNull { it.id == keep }?.id ?: next.people.firstOrNull()?.id
            pick = id
            if (view?.person?.id != id) view = null
            if (id != null) loadPerson(id)
        } catch (e: Exception) {
            failed = true
        }
    }

    fun choose(id: String) {
        pick = id
        view = null
        viewModelScope.launch { loadPerson(id) }
    }

    private suspend fun loadPerson(id: String) {
        try {
            val next = parsePersonView(api.getJson("/family/people/$id"))
            if (next == null) failed = true else if (pick == id) { view = next; failed = false }
        } catch (e: Exception) {
            failed = true
        }
    }

    /** Null when it could not be loaded. */
    suspend fun summary(id: String, days: Int): FamilySummary? = try {
        parseSummary(api.getJson("/family/people/$id/summary?days=$days"))
    } catch (e: Exception) {
        null
    }

    fun turnOn(purpose: Purpose, onProblem: (String) -> Unit) = viewModelScope.launch {
        try { api.setConsent(purpose.id, true, purpose.textHash, "settings"); load() }
        catch (e: Exception) { onProblem("${e.friendly()} Nothing changed.") }
    }

    /** One write. A safety answer means nothing was saved; otherwise the reply is the person as they now are. */
    fun write(
        method: String, path: String, body: JsonObject? = null, onProblem: (String) -> Unit, onSafety: (List<String>) -> Unit = {},
        onSaved: (PersonView?) -> Unit = {},
    ) {
        if (busy) return
        busy = true
        viewModelScope.launch {
            try {
                val reply = api.sendJson(method, path, body)
                if (reply.str("status") == "not_saved") {
                    val safety = reply.obj("safety")
                    onSafety(safetyLines(safety?.str("message") ?: safety?.str("action")))
                } else {
                    val next = parsePersonView(reply)
                    if (next != null) {
                        view = next
                        pick = next.person.id
                        overview = overview?.let { o -> o.copy(people = o.people.map { if (it.id == next.person.id) next.person else it }) }
                    }
                    onSaved(next)
                }
            } catch (e: Exception) {
                onProblem(e.friendly())
            }
            busy = false
        }
    }
}
