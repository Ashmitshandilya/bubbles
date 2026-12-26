package `in`.heybubbles.app.ui.screens.calm

import android.content.Context
import android.os.SystemClock
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.Job
import kotlinx.coroutines.launch
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock
import kotlinx.coroutines.withContext
import kotlinx.serialization.json.JsonObject
import `in`.heybubbles.app.data.Api
import `in`.heybubbles.app.data.CalmSound
import `in`.heybubbles.app.data.calmSessionBody
import `in`.heybubbles.app.data.friendly
import `in`.heybubbles.app.data.newCalmId
import `in`.heybubbles.app.data.str

/** What happened to the save of a calm session. */
sealed interface Saved {
    data object Idle : Saved
    data object Saving : Saved
    /** [support] is the server's note after the lowest mood tap, in its own words. */
    data class Done(val support: String?) : Saved
    data class Failed(val message: String) : Saved
}

data class PlayingSound(val id: String, val session: String, val minutes: Int, val startedAt: Long, val before: Int?) {
    val endsAt: Long get() = startedAt + minutes * 60_000L
}

data class EndedSound(val id: String, val session: String, val seconds: Double, val before: Int?)

class CalmViewModel(private val api: Api, context: Context) : ViewModel() {
    var saved by mutableStateOf<Saved>(Saved.Idle)
        private set
    /** Goes up after every save, so the counts below are read again. */
    var saves by mutableIntStateOf(0)
        private set

    private var latest: JsonObject? = null
    private var lastBody: JsonObject? = null
    private val lock = Mutex()

    /** Saves a session. A newer body (a mood added afterwards) replaces one still waiting, and the same id never counts twice. */
    fun save(body: JsonObject) {
        latest = body; lastBody = body
        saved = Saved.Saving
        viewModelScope.launch {
            lock.withLock {
                val next = latest ?: return@withLock
                latest = null
                try {
                    val reply = api.sendJson("POST", "/calm/sessions", next)
                    if (latest == null) saved = Saved.Done(reply.str("support"))
                    saves++
                } catch (e: Exception) {
                    if (latest == null) saved = Saved.Failed(e.friendly())
                }
            }
        }
    }

    fun retry() { lastBody?.let(::save) }
    fun clearSaved() { saved = Saved.Idle }

    // ---- sleep sounds -------------------------------------------------------------------------------------------------------------------
    private val player = CalmPlayer(context) { stopSound() }
    private var starting: Job? = null
    var preparing by mutableStateOf(false)
        private set
    var playing by mutableStateOf<PlayingSound?>(null)
        private set
    var ended by mutableStateOf<EndedSound?>(null)
        private set
    var soundProblem by mutableStateOf(false)
        private set

    fun play(id: String, minutes: Int, volume: Float, before: Int?) {
        if (preparing) return
        clearSaved(); ended = null; soundProblem = false; preparing = true
        starting = viewModelScope.launch {
            val samples = withContext(Dispatchers.Default) { CalmSound.render(id) }
            preparing = false
            if (!player.play(samples, minutes, volume)) { soundProblem = true; return@launch }
            val now = PlayingSound(id, newCalmId(), minutes, SystemClock.elapsedRealtime(), before)
            playing = now
            save(calmSessionBody(now.session, id, minutes * 60.0, before, null))
        }
    }

    fun setVolume(volume: Float) = player.setVolume(volume)

    /** The person pressed Stop (or another app took the speaker): fade out and keep the real length. */
    fun stopSound() {
        val now = playing ?: return
        player.stop()
        val seconds = (SystemClock.elapsedRealtime() - now.startedAt) / 1000.0
        save(calmSessionBody(now.session, now.id, seconds, now.before, null))
        finish(now, seconds)
    }

    /** The timer ran out. */
    fun timerEnded() { playing?.let { finish(it, it.minutes * 60.0) } }

    private fun finish(now: PlayingSound, seconds: Double) {
        playing = null
        ended = EndedSound(now.id, now.session, seconds, now.before)
    }

    fun clearEnded() { ended = null; clearSaved() }

    /** Leaving Calm stops the sound at once. */
    fun leave() {
        starting?.cancel(); preparing = false
        player.release()
        playing = null; ended = null; soundProblem = false
        clearSaved()
    }

    override fun onCleared() = player.release()
}
