package `in`.heybubbles.app

import android.graphics.Bitmap
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.Paint
import android.graphics.pdf.PdfDocument
import android.net.Uri
import android.view.ViewGroup
import androidx.test.core.app.ActivityScenario
import androidx.test.platform.app.InstrumentationRegistry
import `in`.heybubbles.app.ui.screens.labs.ReaderStage
import `in`.heybubbles.app.ui.screens.labs.ReaderViewModel
import java.io.File
import org.junit.Assert.assertTrue
import org.junit.Assert.fail
import org.junit.Test

/**
 * The lab report reader on a real Android system: a typed PDF, a photo and a scanned PDF are read by the page inside the app. Only the
 * list of tests is asked of the server; the report itself is never sent.
 */
class LabReaderDeviceTest {
    private val instrumentation = InstrumentationRegistry.getInstrumentation()
    private val context = instrumentation.targetContext
    private val app = context.applicationContext as BubblesApp

    private val lines = listOf(
        "City Diagnostics Laboratory", "Patient report. Collected 12/11/2026. Reported 12/11/2026.", "Test Name        Result    Unit      Reference Range",
        "Haemoglobin      13.5      g/dL      12.0 - 15.0", "Fasting Blood Sugar  92    mg/dL     70 - 100", "Total Cholesterol    180   mg/dL     0 - 200",
        "TSH              2.1       mIU/L     0.4 - 4.0",
    )

    private fun draw(canvas: Canvas, size: Float, left: Float, top: Float) {
        val paint = Paint(Paint.ANTI_ALIAS_FLAG).apply { color = Color.BLACK; textSize = size; typeface = android.graphics.Typeface.MONOSPACE }
        lines.forEachIndexed { i, line -> canvas.drawText(line, left, top + i * size * 2, paint) }
    }

    private fun picture(): Bitmap = Bitmap.createBitmap(1800, 1000, Bitmap.Config.ARGB_8888).also {
        val canvas = Canvas(it)
        canvas.drawColor(Color.WHITE)
        draw(canvas, 34f, 60f, 100f)
    }

    private fun file(name: String) = File(context.cacheDir, name)

    private fun pdf(name: String, page: (Canvas) -> Unit): File = file(name).also { out ->
        val doc = PdfDocument()
        val p = doc.startPage(PdfDocument.PageInfo.Builder(595, 842, 1).create())
        page(p.canvas)
        doc.finishPage(p)
        out.outputStream().use(doc::writeTo)
        doc.close()
    }

    private fun read(source: File, isPdf: Boolean, then: (ReaderViewModel) -> Unit = {}) {
        app.api.useDemo()
        ActivityScenario.launch(MainActivity::class.java).use { scenario ->
            lateinit var vm: ReaderViewModel
            scenario.onActivity { vm = ReaderViewModel(it, app.api); vm.read(Uri.fromFile(source), isPdf) }
            var attached = false
            fun stage(): ReaderStage { var s: ReaderStage = ReaderStage.Idle; instrumentation.runOnMainSync { s = vm.stage }; return s }
            val end = System.currentTimeMillis() + 120_000
            while (System.currentTimeMillis() < end && stage() is ReaderStage.Reading) {
                // The screen keeps the page attached and tiny; the test does the same.
                if (!attached) scenario.onActivity { a -> vm.web?.let { a.addContentView(it, ViewGroup.LayoutParams(1, 1)); attached = true } }
                Thread.sleep(250)
            }
            val last = stage()
            if (last !is ReaderStage.Confirm) fail("${source.name}: ${if (last is ReaderStage.Problem) last.message else last.toString()}")
            val rows = vm.reading!!.rows
            android.util.Log.i("LabReaderTest", "${source.name}: ${vm.reading!!.date} ${rows.joinToString { "${it.name}=${it.value} ${it.unit} ready=${it.ready}" }}")
            assertTrue("${source.name}: $rows", rows.size >= 3 && rows.any { it.value == "13.5" })
            then(vm)
        }
    }

    @Test fun aTypedPdfIsReadAndItsTickedRowsAreSaved() {
        read(pdf("typed.pdf") { draw(it, 10f, 30f, 60f) }, isPdf = true) { vm ->
            instrumentation.runOnMainSync { vm.save() }
            val end = System.currentTimeMillis() + 60_000
            while (System.currentTimeMillis() < end && vm.stage !is ReaderStage.Done && vm.stage !is ReaderStage.Problem) Thread.sleep(250)
            assertTrue("${vm.stage} ${vm.failed}", (vm.stage as? ReaderStage.Done)?.saved?.let { it > 0 } == true)
        }
    }

    @Test fun aPhotoIsReadOnThePhone() {
        val photo = file("photo.jpg").also { out -> out.outputStream().use { picture().compress(Bitmap.CompressFormat.JPEG, 92, it) } }
        read(photo, isPdf = false)
    }

    @Test fun aScannedPdfIsReadOnThePhone() {
        val scan = pdf("scan.pdf") { it.drawBitmap(picture(), null, android.graphics.RectF(0f, 0f, 595f, 331f), Paint(Paint.FILTER_BITMAP_FLAG)) }
        read(scan, isPdf = true)
    }
}
