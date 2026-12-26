package `in`.heybubbles.app.ui.screens

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.alpha
import androidx.compose.ui.draw.drawBehind
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import androidx.lifecycle.viewmodel.compose.viewModel
import kotlinx.coroutines.Job
import kotlinx.coroutines.launch
import `in`.heybubbles.app.data.Api
import `in`.heybubbles.app.data.WHY_LOG_LABELS
import `in`.heybubbles.app.data.Why
import `in`.heybubbles.app.data.WhyChange
import `in`.heybubbles.app.data.friendly
import `in`.heybubbles.app.data.parseWhy
import `in`.heybubbles.app.data.whyPath
import `in`.heybubbles.app.ui.components.BubbleCard
import `in`.heybubbles.app.ui.components.ButtonKind
import `in`.heybubbles.app.ui.components.Callout
import `in`.heybubbles.app.ui.components.Chip
import `in`.heybubbles.app.ui.components.Eyebrow
import `in`.heybubbles.app.ui.components.GapNote
import `in`.heybubbles.app.ui.components.PillButton
import `in`.heybubbles.app.ui.components.Skeleton
import `in`.heybubbles.app.ui.theme.look

class WhyViewModel(private val api: Api) : ViewModel() {
    var why by mutableStateOf<Why?>(null)
        private set
    var error by mutableStateOf<String?>(null)
        private set
    var loading by mutableStateOf(false)
        private set
    var picked by mutableStateOf<String?>(null)
        private set
    private var job: Job? = null

    fun load(feeling: String? = picked) {
        picked = feeling
        job?.cancel()
        loading = true
        job = viewModelScope.launch {
            try {
                val next = parseWhy(api.getJson(whyPath(feeling)))
                why = next
                error = if (next == null) "Bubbles couldn't read your day just now." else null
            } catch (e: Exception) {
                if (e is kotlinx.coroutines.CancellationException) throw e
                why = null; error = e.friendly()
            }
            loading = false
        }
    }
}

/**
 * Today's first card: your usual against today, what went with it before, what is missing and one thing to try. [stamp] changes when the
 * logs change, and the answer is read again.
 */
@OptIn(ExperimentalLayoutApi::class)
@Composable
fun WhyCard(api: Api, stamp: Int, onOpenTracker: (String) -> Unit) {
    val vm = viewModel<WhyViewModel>(key = "why${`in`.heybubbles.app.ui.LocalEpoch.current}") { WhyViewModel(api) }
    LaunchedEffect(stamp) { vm.load() }
    val why = vm.why
    BubbleCard(Modifier.fillMaxWidth()) {
        Column(Modifier.fillMaxWidth().padding(18.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
            Eyebrow("Why today?", color = look.accent)
            Text("Why do I feel like this today?", style = MaterialTheme.typography.headlineSmall)
            when {
                why != null -> {
                    if (why.state != "safety" && why.feelings.isNotEmpty()) FlowRow(horizontalArrangement = Arrangement.spacedBy(8.dp), verticalArrangement = Arrangement.spacedBy(4.dp)) {
                        why.feelings.forEach { (key, label) -> Chip(label, key == (vm.picked ?: why.feeling)) { vm.load(key) } }
                    }
                    Answer(why, vm.loading, onOpenTracker)
                }
                vm.error != null && !vm.loading -> {
                    Text("This didn't load", style = MaterialTheme.typography.titleMedium)
                    Text(vm.error!!, style = MaterialTheme.typography.bodyMedium, color = look.muted)
                    PillButton("Try again", kind = ButtonKind.Secondary) { vm.load() }
                }
                else -> {
                    Skeleton(Modifier.fillMaxWidth().height(44.dp))
                    Skeleton(Modifier.fillMaxWidth().height(112.dp))
                }
            }
        }
    }
}

@Composable
private fun Answer(why: Why, dim: Boolean, onOpenTracker: (String) -> Unit) {
    if (why.state == "safety") {
        Callout(look.urgent, urgent = true) { Text(why.safety.orEmpty(), style = MaterialTheme.typography.titleSmall) }
        Small(why.urgent)
        return
    }
    Column(Modifier.alpha(if (dim) 0.55f else 1f), verticalArrangement = Arrangement.spacedBy(10.dp)) {
        if (why.headline.isNotEmpty()) Text(why.headline, style = MaterialTheme.typography.titleMedium)
        why.changed.forEach { ChangeRow(it) }
        why.before.forEach { (text, record) ->
            Callout(look.accent) {
                Eyebrow("Seen before")
                Text(text, style = MaterialTheme.typography.bodyLarge)
                record?.let { Text(it, style = MaterialTheme.typography.bodySmall, color = look.muted) }
            }
        }
        why.gaps.forEach { GapNote(it) }
        why.step?.let { step ->
            Callout(look.blue) {
                Eyebrow("One thing to try")
                Text(step, style = MaterialTheme.typography.bodyLarge)
                val log = why.stepLog
                WHY_LOG_LABELS[log]?.let { label -> PillButton(label) { onOpenTracker(log!!) } }
            }
        }
        why.care?.let { Text(it, style = MaterialTheme.typography.bodyLarge) }
        Small(why.note)
        Small(why.urgent)
    }
}

@Composable
private fun Small(text: String) {
    if (text.isNotEmpty()) Text(text, style = MaterialTheme.typography.bodySmall, color = look.muted)
}

/** Today's number beside the usual one, with a mark on a line for where today sits. The words say the same for a screen reader. */
@Composable
private fun ChangeRow(c: WhyChange) {
    val track = look.line
    val mark = if (c.level == "usual") look.muted else look.watch
    val said = "${c.name}: ${c.today}, usual ${c.usual}, ${c.levelWord}"
    Column(Modifier.fillMaxWidth().clearAndSetSemantics { contentDescription = said }, verticalArrangement = Arrangement.spacedBy(4.dp)) {
        Row(verticalAlignment = Alignment.Bottom, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            Text(c.name, Modifier.weight(1f), style = MaterialTheme.typography.bodyLarge)
            Text(c.today, style = MaterialTheme.typography.bodyLarge, fontWeight = FontWeight.Bold)
            Text("usual ${c.usual}", style = MaterialTheme.typography.bodySmall, color = look.muted)
        }
        c.at?.let { at ->
            Column(
                Modifier.fillMaxWidth().height(10.dp).drawBehind {
                    val y = size.height / 2
                    drawLine(track, Offset(0f, y), Offset(size.width, y), 2.dp.toPx())
                    drawCircle(mark, 5.dp.toPx(), Offset(5.dp.toPx() + (size.width - 10.dp.toPx()) * at, y))
                },
            ) {}
        }
    }
}
