package `in`.heybubbles.app.ui.screens.labs

import android.content.ActivityNotFoundException
import android.content.Context
import android.net.Uri
import android.view.ViewGroup
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.material3.Checkbox
import androidx.compose.material3.LinearProgressIndicator
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.key
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.alpha
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.unit.dp
import androidx.compose.ui.viewinterop.AndroidView
import androidx.core.content.FileProvider
import androidx.lifecycle.viewmodel.compose.viewModel
import `in`.heybubbles.app.data.Api
import `in`.heybubbles.app.data.LabReading
import `in`.heybubbles.app.data.LabRow
import `in`.heybubbles.app.ui.components.BubbleCard
import `in`.heybubbles.app.ui.components.ButtonKind
import `in`.heybubbles.app.ui.components.DateField
import `in`.heybubbles.app.ui.components.FieldRow
import `in`.heybubbles.app.ui.components.PillButton
import `in`.heybubbles.app.ui.screens.fitness.FitnessPage
import `in`.heybubbles.app.ui.theme.look

/** The file's kind and name decide how it is read: a PDF by its text (or its pages), anything else as a picture. */
private fun isPdf(context: Context, uri: Uri): Boolean =
    context.contentResolver.getType(uri) == "application/pdf" || uri.lastPathSegment?.endsWith(".pdf", ignoreCase = true) == true

/** "Read a report": pick the PDF or photograph the paper, check every result, and save only the ticked ones. */
@Composable
fun ReaderScreen(api: Api, onBack: () -> Unit) {
    val context = LocalContext.current
    val app = context.applicationContext
    val vm = viewModel<ReaderViewModel>(key = "reader${`in`.heybubbles.app.ui.LocalEpoch.current}") { ReaderViewModel(app, api) }
    fun uriOf(file: java.io.File) = FileProvider.getUriForFile(context, "${context.packageName}.files", file)

    val pick = rememberLauncherForActivityResult(ActivityResultContracts.OpenDocument()) { uri -> if (uri != null) vm.read(uri, isPdf(context, uri)) }
    val camera = rememberLauncherForActivityResult(ActivityResultContracts.TakePicture()) { taken ->
        val uri = vm.photoUri
        if (taken && uri != null) vm.read(uri, false) else vm.reset()
    }
    fun takePhoto() {
        val uri = uriOf(vm.newPhoto())
        vm.photoUri = uri
        try { camera.launch(uri) } catch (_: ActivityNotFoundException) { vm.problem("No camera app was found. Pick a PDF or photo instead.") }
    }

    FitnessPage("Read a lab report", "Care", { vm.reset(); onBack() }) {
        // The reading page has nothing to look at: it is one dot, kept on screen so that a scanned page gets drawn.
        vm.web?.let { page -> key(page) { AndroidView({ (page.parent as? ViewGroup)?.removeView(page); page }, Modifier.size(1.dp).alpha(0f)) } }

        when (val stage = vm.stage) {
            ReaderStage.Idle -> {
                Text(
                    "Pick the PDF your lab sent, or take a photo of the paper report. Bubbles reads it on this phone. The file and its words are not uploaded and not kept, and nothing is saved until you check each result.",
                    style = MaterialTheme.typography.bodyLarge,
                )
                PillButton("Pick a PDF or photo", Modifier.fillMaxWidth()) { pick.launch(arrayOf("application/pdf", "image/*")) }
                PillButton("Take a photo", Modifier.fillMaxWidth(), kind = ButtonKind.Secondary) { takePhoto() }
            }
            is ReaderStage.Reading -> {
                Text(stage.text, style = MaterialTheme.typography.bodyLarge)
                LinearProgressIndicator(progress = { stage.progress.coerceAtLeast(0.03f) }, Modifier.fillMaxWidth().semantics { contentDescription = "Reading progress" })
                PillButton("Stop", kind = ButtonKind.Quiet) { vm.reset() }
            }
            is ReaderStage.Problem -> {
                Text(stage.message, style = MaterialTheme.typography.bodyLarge, color = MaterialTheme.colorScheme.error)
                PillButton("Try again") { vm.reset() }
            }
            ReaderStage.Confirm, is ReaderStage.Saving -> vm.reading?.let { Confirm(vm, it, stage as? ReaderStage.Saving) }
            is ReaderStage.Done -> {
                Text(
                    "Saved ${stage.saved} ${if (stage.saved == 1) "result" else "results"}. They are in your lab results now, and Care and your doctor summary can use them.",
                    style = MaterialTheme.typography.bodyLarge,
                )
                PillButton("Done", Modifier.fillMaxWidth()) { vm.reset(); onBack() }
                PillButton("Read another report", Modifier.fillMaxWidth(), kind = ButtonKind.Secondary) { vm.reset() }
            }
        }
    }
}

@Composable
private fun Confirm(vm: ReaderViewModel, reading: LabReading, saving: ReaderStage.Saving?) {
    val n = reading.rows.size
    Text(
        "I found $n ${if (n == 1) "result" else "results"}. Tick the ones to save, and fix anything that was misread. The range shown is the one printed on your report.",
        style = MaterialTheme.typography.bodyLarge,
    )
    DateField("Date of the test", reading.date, vm::setDate)
    if (!reading.dateFound) Note("I could not find a date on the report, so today is filled in. Change it if the sample was taken earlier.")
    FieldRow("Lab", vm.lab, { vm.lab = it }, hint = "Optional")
    if (vm.failed.isNotEmpty()) {
        Text("${vm.failed} The ones that were saved are gone from this list; the rest are still here.", style = MaterialTheme.typography.bodyMedium, color = MaterialTheme.colorScheme.error)
    }
    reading.rows.forEach { row -> key(row.id) { ResultCard(vm, row, saving != null) } }

    val chosen = reading.chosen(vm.ticked).size
    PillButton(
        if (saving != null) "Saving ${saving.done + 1} of ${saving.total}" else "Save $chosen ${if (chosen == 1) "result" else "results"}",
        Modifier.fillMaxWidth(), enabled = chosen > 0 && reading.date.isNotBlank() && saving == null,
    ) { vm.save() }
    Note("Nothing is saved until you tap Save. Bubbles shows your numbers and your lab's printed ranges; it does not say what they mean. Ask your clinician.")
}

@Composable
private fun Note(text: String) = Text(text, style = MaterialTheme.typography.bodySmall, color = look.muted)

@Composable
private fun ResultCard(vm: ReaderViewModel, row: LabRow, busy: Boolean) {
    BubbleCard {
        Column(Modifier.fillMaxWidth().padding(14.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
            Row(verticalAlignment = Alignment.CenterVertically) {
                val off = row.saved || row.blocked || busy
                Checkbox(row.id in vm.ticked && !row.saved && !row.blocked, { vm.toggle(row.id) }, enabled = !off, modifier = Modifier.semantics { contentDescription = "Save ${row.name}" })
                if (row.known) Text(row.name, style = MaterialTheme.typography.titleMedium)
                else FieldRow("Test name", row.name, { vm.edit(row.id, "name", it) }, maxLength = 80)
            }
            if (row.saved) {
                Text("Already saved for this date: ${row.value} ${row.unit}", style = MaterialTheme.typography.bodyMedium, color = look.muted)
            } else {
                Row(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                    FieldRow("Result", row.value, { vm.edit(row.id, "value", it) }, Modifier.weight(1f), number = true)
                    FieldRow("Unit", row.unit, { vm.edit(row.id, "unit", it) }, Modifier.weight(1f), hint = row.usual.takeIf { row.unit.isEmpty() && it.isNotEmpty() })
                }
                Note(if (row.printedRange.isNotEmpty()) "Range printed on your report: ${row.printedRange}" else "No range was found on this line.")
                row.questions.forEach { Text(it, style = MaterialTheme.typography.bodyMedium, color = look.watch) }
                Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    if (row.useUsual) PillButton("Use ${row.usual}", kind = ButtonKind.Secondary) { vm.edit(row.id, "unit", row.usual) }
                    row.suggestion?.let { s -> PillButton("Use $s", kind = ButtonKind.Secondary) { vm.edit(row.id, "value", s) } }
                    PillButton("Remove", Modifier.semantics { contentDescription = "Remove ${row.name}" }, kind = ButtonKind.Quiet, enabled = !busy) { vm.remove(row.id) }
                }
            }
        }
    }
}
