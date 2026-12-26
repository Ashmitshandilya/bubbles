package `in`.heybubbles.app.ui.screens.wrapped

import android.content.ClipData
import android.content.Context
import android.content.Intent
import android.graphics.Bitmap
import android.graphics.Canvas
import android.graphics.Paint
import android.graphics.RadialGradient
import android.graphics.Shader
import androidx.compose.ui.graphics.toArgb
import androidx.core.content.FileProvider
import androidx.core.content.res.ResourcesCompat
import java.io.File
import `in`.heybubbles.app.R
import `in`.heybubbles.app.data.ShareLine
import `in`.heybubbles.app.ui.theme.NightLook

private const val W = 1080
private const val H = 1920
private const val BRAND = "Bubbles Wrapped"
private const val SITE = "heybubbles.in"

/**
 * The share card, drawn on this phone from the allow-listed facts and nothing else. It always uses the night colours, so a card looks
 * the same whatever the screen's theme. Nothing is uploaded.
 */
fun drawShareCard(context: Context, title: String, lines: List<ShareLine>): Bitmap {
    val look = NightLook
    val bitmap = Bitmap.createBitmap(W, H, Bitmap.Config.ARGB_8888)
    val canvas = Canvas(bitmap)
    canvas.drawColor(look.bg.toArgb())
    val wash = Paint(Paint.ANTI_ALIAS_FLAG)
    listOf(
        floatArrayOf(W * 0.18f, H * 0.16f, 760f) to look.accent,
        floatArrayOf(W * 0.88f, H * 0.42f, 700f) to look.blue,
        floatArrayOf(W * 0.5f, H * 0.92f, 800f) to look.pinkGlow,
    ).forEach { (at, colour) ->
        wash.shader = RadialGradient(at[0], at[1], at[2], colour.copy(alpha = 0.28f).toArgb(), colour.copy(alpha = 0f).toArgb(), Shader.TileMode.CLAMP)
        canvas.drawRect(0f, 0f, W.toFloat(), H.toFloat(), wash)
    }
    val rim = Paint(Paint.ANTI_ALIAS_FLAG).apply { style = Paint.Style.STROKE; strokeWidth = 5f; color = look.accent.copy(alpha = 0.8f).toArgb() }
    val shine = Paint(Paint.ANTI_ALIAS_FLAG).apply { color = look.title.copy(alpha = 0.6f).toArgb() }
    listOf(Triple(880f, 1400f, 140f), Triple(700f, 1700f, 60f), Triple(520f, 1590f, 30f), Triple(160f, 1640f, 70f), Triple(330f, 1735f, 36f)).forEach { (x, y, r) ->
        canvas.drawCircle(x, y, r, rim)
        canvas.drawCircle(x - r * 0.35f, y - r * 0.38f, r * 0.14f, shine)
    }

    fun paint(font: Int, weight: Int, size: Float, argb: Int) = Paint(Paint.ANTI_ALIAS_FLAG).apply {
        typeface = ResourcesCompat.getFont(context, font)
        fontVariationSettings = "'wght' $weight"
        textSize = size
        color = argb
    }
    /** A long line gets smaller until it fits. */
    fun fit(text: String, p: Paint) { while (p.textSize > 40f && p.measureText(text) > W - 192) p.textSize -= 8f }

    canvas.drawText(BRAND, 96f, 170f, paint(R.font.figtree, 600, 44f, look.muted.toArgb()))
    paint(R.font.anybody, 700, 96f, look.ink.toArgb()).also { fit(title, it); canvas.drawText(title, 96f, 300f, it) }
    var y = 560f
    lines.take(4).forEachIndexed { i, line ->
        val big = paint(R.font.anybody, 700, if (i == 0) 260f else 150f, (if (i == 0) look.title else look.ink).toArgb())
        if (i == 0) big.setShadowLayer(40f, 0f, 0f, look.accent.toArgb())
        fit(line.value, big)
        canvas.drawText(line.value, 96f, y, big)
        canvas.drawText(line.label, 100f, y + 64f, paint(R.font.figtree, 600, 44f, look.muted.toArgb()))
        y += if (i == 0) 300f else 230f
    }
    canvas.drawText(SITE, 96f, H - 110f, paint(R.font.figtree, 600, 40f, look.muted.toArgb()))
    return bitmap
}

/** Opens the phone's share sheet with the card. The file sits in the app's cache, shared through the same provider the lab reader uses. */
fun shareCard(context: Context, card: Bitmap, year: Int): Boolean = runCatching {
    val file = File(File(context.cacheDir, "shared").apply { mkdirs() }, "bubbles-wrapped-$year.png")
    file.outputStream().use { card.compress(Bitmap.CompressFormat.PNG, 100, it) }
    val uri = FileProvider.getUriForFile(context, "${context.packageName}.files", file)
    val send = Intent(Intent.ACTION_SEND).setType("image/png").putExtra(Intent.EXTRA_STREAM, uri).addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
    send.clipData = ClipData.newRawUri(BRAND, uri)
    context.startActivity(Intent.createChooser(send, BRAND))
}.isSuccess
