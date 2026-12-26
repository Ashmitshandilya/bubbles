package `in`.heybubbles.app.data

import kotlin.math.PI
import kotlin.math.abs
import kotlin.math.exp
import kotlin.math.floor
import kotlin.math.ln
import kotlin.math.sin
import kotlin.random.Random

/**
 * The sleep sounds, drawn into one looping stretch each on the phone (no audio files, nothing fetched). The same recipes as the website's
 * app/lib/calm-audio.ts.
 */
object CalmSound {
    class Sound(val id: String, val name: String, val how: String)

    val SOUNDS = listOf(
        Sound("brown", "Brown noise", "A deep, soft rumble."),
        Sound("pink", "Pink noise", "Like a steady, soft hush."),
        Sound("rain", "Rain", "Steady rain with soft drops."),
        Sound("sea", "Sea", "Slow swells, one after another."),
        Sound("drone", "Low drone", "A warm, low hum."),
    )
    val TIMERS = listOf(15, 30, 60)
    const val DEFAULT_TIMER = 30
    const val MIN_VOLUME = 0.1f
    const val MAX_VOLUME = 0.8f
    const val START_VOLUME = 0.4f
    /** What reaches the speaker is the slider times this, so the top of the slider is still a soft sound. */
    const val HEADROOM = 0.5f
    const val SAMPLE_RATE = 22050
    const val RAMP_IN_MS = 2500L
    private const val SEAM_SECONDS = 0.25
    private const val TWO_PI = PI * 2

    /** The last stretch of the timer is a slow fade: a fifth of it, between 15 and 40 seconds. */
    fun fadeSeconds(totalSeconds: Int): Int = (totalSeconds / 5).coerceIn(15, 40)

    /** How many extra times the loop plays so that the sound ends by itself once the timer is up. */
    fun loops(minutes: Int, loopSamples: Int): Int = ((minutes * 60L * SAMPLE_RATE + loopSamples - 1) / loopSamples - 1).toInt().coerceAtLeast(0)

    private fun normalise(out: FloatArray): FloatArray {
        var peak = 0f
        for (v in out) peak = maxOf(peak, abs(v))
        val scale = if (peak > 0) 0.9f / peak else 1f
        for (i in out.indices) out[i] *= scale
        return out
    }

    /** Blends the last stretch into the first, so a loop has no click. */
    private fun seam(out: FloatArray) {
        val len = minOf((SAMPLE_RATE * SEAM_SECONDS).toInt(), out.size / 2)
        for (i in 0 until len) {
            val t = i.toFloat() / len
            val at = out.size - len + i
            out[at] = out[at] * (1 - t) + out[i] * t
        }
    }

    private fun noise(brown: Boolean, random: Random, seconds: Int): FloatArray {
        val out = FloatArray(SAMPLE_RATE * seconds)
        fun white() = random.nextDouble() * 2 - 1
        if (brown) {
            var last = 0.0
            for (i in out.indices) { last = (last + 0.02 * white()) / 1.02; out[i] = last.toFloat() }
        } else {
            var b0 = 0.0; var b1 = 0.0; var b2 = 0.0; var b3 = 0.0; var b4 = 0.0; var b5 = 0.0; var b6 = 0.0
            for (i in out.indices) {
                val w = white()
                b0 = 0.99886 * b0 + w * 0.0555179
                b1 = 0.99332 * b1 + w * 0.0750759
                b2 = 0.969 * b2 + w * 0.153852
                b3 = 0.8665 * b3 + w * 0.3104856
                b4 = 0.55 * b4 + w * 0.5329522
                b5 = -0.7616 * b5 - w * 0.016898
                out[i] = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + w * 0.5362).toFloat()
                b6 = w * 0.115926
            }
        }
        seam(out)
        return normalise(out)
    }

    /** Three low notes a fifth apart under a slow swell. Whole numbers of cycles fit the 16 seconds, so it loops without a seam. */
    private fun drone(): FloatArray {
        val seconds = 16
        val out = FloatArray(SAMPLE_RATE * seconds)
        for (i in out.indices) {
            val t = i.toDouble() / SAMPLE_RATE
            val swell = 0.82 + 0.18 * sin(TWO_PI * t / seconds)
            out[i] = (swell * (0.5 * sin(TWO_PI * 55 * t) + 0.3 * sin(TWO_PI * 82.5 * t) + 0.2 * sin(TWO_PI * 110 * t))).toFloat()
        }
        return normalise(out)
    }

    /** Brown noise through a low-pass that opens as each wave rises, under a swell: a wave about every ten seconds. */
    private fun sea(random: Random): FloatArray {
        val src = noise(true, random, 20)
        val out = FloatArray(src.size)
        var y = 0.0
        // A first pass only brings the filter to where the loop ends, so the second starts where the last one left off.
        repeat(2) { pass ->
            for (i in src.indices) {
                val wave = 0.5 + 0.5 * sin(TWO_PI * i / SAMPLE_RATE / 10)
                val cutoff = 220 + 300 * wave
                y += (1 - exp(-TWO_PI * cutoff / SAMPLE_RATE)) * (src[i] - y)
                if (pass == 1) out[i] = (y * (0.35 + 0.65 * wave)).toFloat()
            }
        }
        return normalise(out)
    }

    /** Steady rain (pink noise with the low end taken out) and soft drops, about seven a second. A drop past the end wraps to the start. */
    private fun rain(random: Random): FloatArray {
        val seconds = 30
        val hiss = noise(false, random, seconds)
        val n = hiss.size
        val out = FloatArray(n)
        val keep = exp(-TWO_PI * 700 / SAMPLE_RATE)
        var low = 0.0
        for (i in 0 until n) {
            low = (1 - keep) * hiss[i] + keep * low
            out[i] = (0.5 * (hiss[i] - low)).toFloat()
        }
        val length = floor(SAMPLE_RATE * 0.04).toInt()
        var t = 0.0
        while (true) {
            t += maxOf(0.04, -ln(1 - random.nextDouble()) / 7)
            if (t >= seconds) break
            val start = floor(t * SAMPLE_RATE).toInt()
            val level = 0.05 + random.nextDouble() * 0.14
            val rate = 0.7 + random.nextDouble() * 0.8
            var prev = 0.0
            for (k in 0 until length) {
                val white = random.nextDouble() * 2 - 1
                val bright = white - prev * 0.6
                prev = white
                val at = (start + floor(k / rate).toInt()) % n
                out[at] += (level * bright * exp(-6.0 * k / length)).toFloat()
            }
        }
        seam(out)
        return normalise(out)
    }

    /** One loopable stretch of the sound, between -0.9 and 0.9. */
    fun render(id: String, random: Random = Random.Default): FloatArray = when (id) {
        "brown" -> noise(true, random, 8)
        "pink" -> noise(false, random, 8)
        "rain" -> rain(random)
        "sea" -> sea(random)
        else -> drone()
    }
}
