package `in`.heybubbles.app.ui.screens.calm

import android.content.Context
import android.media.AudioAttributes
import android.media.AudioFocusRequest
import android.media.AudioFormat
import android.media.AudioManager
import android.media.AudioTrack
import android.media.VolumeShaper
import android.os.Handler
import android.os.Looper
import `in`.heybubbles.app.data.CalmSound

/**
 * Plays one looping stretch of sound. The loop count ends it when the timer is up even if the app is asleep by then; the slow fade before
 * that is scheduled here. Another app taking the speaker (a call, music) stops it.
 */
class CalmPlayer(context: Context, private val onStolen: () -> Unit) {
    private val audio = context.getSystemService(Context.AUDIO_SERVICE) as AudioManager
    private val main = Handler(Looper.getMainLooper())
    private var track: AudioTrack? = null
    private var focus: AudioFocusRequest? = null
    private var shaper: VolumeShaper? = null

    private val attributes = AudioAttributes.Builder().setUsage(AudioAttributes.USAGE_MEDIA).setContentType(AudioAttributes.CONTENT_TYPE_MUSIC).build()

    private fun ramp(from: Float, to: Float, ms: Long) = VolumeShaper.Configuration.Builder()
        .setCurve(floatArrayOf(0f, 1f), floatArrayOf(from, to)).setDuration(ms)
        .setInterpolatorType(VolumeShaper.Configuration.INTERPOLATOR_TYPE_LINEAR).build()

    /** Starts [samples] looping for [minutes]. False when this phone cannot play it. */
    fun play(samples: FloatArray, minutes: Int, volume: Float): Boolean {
        release()
        return runCatching {
            val pcm = ShortArray(samples.size) { (samples[it] * Short.MAX_VALUE).toInt().coerceIn(Short.MIN_VALUE.toInt(), Short.MAX_VALUE.toInt()).toShort() }
            val t = AudioTrack.Builder().setAudioAttributes(attributes)
                .setAudioFormat(AudioFormat.Builder().setEncoding(AudioFormat.ENCODING_PCM_16BIT).setSampleRate(CalmSound.SAMPLE_RATE).setChannelMask(AudioFormat.CHANNEL_OUT_MONO).build())
                .setTransferMode(AudioTrack.MODE_STATIC).setBufferSizeInBytes(pcm.size * 2).build()
            track = t
            t.write(pcm, 0, pcm.size)
            t.setLoopPoints(0, pcm.size, CalmSound.loops(minutes, pcm.size))
            t.setVolume(volume.coerceIn(CalmSound.MIN_VOLUME, CalmSound.MAX_VOLUME) * CalmSound.HEADROOM)
            val request = AudioFocusRequest.Builder(AudioManager.AUDIOFOCUS_GAIN).setAudioAttributes(attributes)
                .setOnAudioFocusChangeListener({ change -> if (change == AudioManager.AUDIOFOCUS_LOSS || change == AudioManager.AUDIOFOCUS_LOSS_TRANSIENT) onStolen() }, main).build()
            focus = request
            audio.requestAudioFocus(request)
            shaper = t.createVolumeShaper(ramp(0f, 1f, CalmSound.RAMP_IN_MS)).also { it.apply(VolumeShaper.Operation.PLAY) }
            t.play()
            val total = minutes * 60
            val fade = CalmSound.fadeSeconds(total)
            main.postDelayed({ fadeOut(fade * 1000L) }, (total - fade) * 1000L)
            main.postDelayed(::release, total * 1000L + 500)
            true
        }.getOrElse { release(); false }
    }

    fun setVolume(volume: Float) { runCatching { track?.setVolume(volume.coerceIn(CalmSound.MIN_VOLUME, CalmSound.MAX_VOLUME) * CalmSound.HEADROOM) } }

    private fun fadeOut(ms: Long) {
        val t = track ?: return
        runCatching {
            val from = shaper?.volume ?: 1f
            shaper?.close()
            shaper = t.createVolumeShaper(ramp(from, 0f, ms)).also { it.apply(VolumeShaper.Operation.PLAY) }
        }
    }

    /** Fades out over three seconds and lets go. */
    fun stop() {
        main.removeCallbacksAndMessages(null)
        fadeOut(3000)
        main.postDelayed(::release, 3200)
    }

    /** Stops at once. */
    fun release() {
        main.removeCallbacksAndMessages(null)
        runCatching { shaper?.close() }
        runCatching { track?.stop() }
        runCatching { track?.release() }
        focus?.let { runCatching { audio.abandonAudioFocusRequest(it) } }
        shaper = null; track = null; focus = null
    }
}
