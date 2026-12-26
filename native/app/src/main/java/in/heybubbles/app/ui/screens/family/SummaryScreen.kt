package `in`.heybubbles.app.ui.screens.family

import android.content.Context
import android.print.PrintAttributes
import android.print.PrintManager
import android.webkit.WebView
import android.webkit.WebViewClient
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.platform.LocalContext
import `in`.heybubbles.app.data.FamilyPerson
import `in`.heybubbles.app.data.FamilySummary
import `in`.heybubbles.app.data.summaryHtml
import `in`.heybubbles.app.ui.components.ButtonKind
import `in`.heybubbles.app.ui.components.Heading
import `in`.heybubbles.app.ui.components.PillButton
import `in`.heybubbles.app.ui.components.Section
import `in`.heybubbles.app.ui.screens.fitness.FitnessPage
import `in`.heybubbles.app.ui.components.Body
import `in`.heybubbles.app.ui.components.Small

/** The summary for the doctor: everything on it was entered by the carer, and a missing series is shown as a gap. */
@Composable
internal fun SummaryScreen(vm: FamilyViewModel, person: FamilyPerson, days: Int, onClose: () -> Unit) {
    var summary by remember { mutableStateOf<FamilySummary?>(null) }
    var failed by remember { mutableStateOf(false) }
    var window by remember { mutableStateOf(days) }
    val context = LocalContext.current
    LaunchedEffect(window) {
        summary = null
        failed = false
        summary = vm.summary(person.id, window)
        failed = summary == null
    }
    FitnessPage(summary?.title ?: "Notes for ${person.name}", "For the doctor", onClose) {
        val s = summary
        if (s == null) {
            Body(if (failed) "The summary could not be loaded. Please go back and try again." else "Opening the summary")
            return@FitnessPage
        }
        PillButton("Print or save as PDF") { print(context, s) }
        PillButton(if (window == 30) "Show 90 days" else "Show 30 days", kind = ButtonKind.Secondary) { window = if (window == 30) 90 else 30 }
        s.intro.forEach { Body(it) }
        s.blocks.forEach { b ->
            Section {
                if (b.level == 2) Heading(b.heading) else Text(b.heading, style = MaterialTheme.typography.titleMedium)
                b.lines.forEach { Body(it) }
                b.rows.forEach { row -> Small(row.filter { it.isNotEmpty() }.joinToString(" · ")) }
            }
        }
    }
}

/** Hands the page to Android's print dialog, which also saves a PDF. The WebView has no scripts and no network. */
private fun print(context: Context, summary: FamilySummary) {
    val web = WebView(context)
    web.settings.javaScriptEnabled = false
    web.settings.blockNetworkLoads = true
    web.webViewClient = object : WebViewClient() {
        override fun onPageFinished(view: WebView, url: String?) {
            val manager = context.getSystemService(Context.PRINT_SERVICE) as? PrintManager ?: return
            manager.print(summary.title, view.createPrintDocumentAdapter(summary.title), PrintAttributes.Builder().build())
            holding = null
        }
    }
    holding = web
    web.loadDataWithBaseURL(null, summaryHtml(summary), "text/html", "utf-8", null)
}

/** The page has to stay alive until it has loaded and been handed over. */
private var holding: WebView? = null
