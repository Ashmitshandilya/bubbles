package `in`.heybubbles.app.ui.screens

import `in`.heybubbles.app.ui.components.Heading
import `in`.heybubbles.app.ui.theme.look
import `in`.heybubbles.app.ui.theme.Hue
import `in`.heybubbles.app.ui.components.GapNote
import `in`.heybubbles.app.ui.components.Tag
import `in`.heybubbles.app.ui.components.Section
import `in`.heybubbles.app.ui.components.PillButton
import `in`.heybubbles.app.ui.components.ButtonKind
import androidx.activity.compose.BackHandler
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.dp
import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import androidx.lifecycle.viewmodel.compose.viewModel
import kotlinx.coroutines.async
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch
import `in`.heybubbles.app.data.Api
import `in`.heybubbles.app.data.Association
import `in`.heybubbles.app.data.WeeklyItem
import `in`.heybubbles.app.data.friendly
import `in`.heybubbles.app.ui.components.BackLink
import `in`.heybubbles.app.ui.components.ScreenTitle

data class PatternsState(
    val loading: Boolean = true,
    val links: List<Association> = emptyList(),
    val week: List<WeeklyItem> = emptyList(),
    val gaps: List<String> = emptyList(),
    val notices: List<String> = emptyList(),
    val error: String? = null,
)

class PatternsViewModel(private val api: Api) : ViewModel() {
    private val _state = MutableStateFlow(PatternsState())
    val state: StateFlow<PatternsState> = _state

    init { load() }

    fun load() {
        _state.update { it.copy(loading = true, error = null) }
        viewModelScope.launch {
            val assoc = async { runCatching { api.associations() } }
            val week = async { runCatching { api.weekly() } }
            val a = assoc.await()
            val w = week.await()
            if (a.isFailure && w.isFailure) {
                _state.update { it.copy(loading = false, error = (a.exceptionOrNull() ?: w.exceptionOrNull())!!.friendly()) }
                return@launch
            }
            _state.update {
                PatternsState(
                    loading = false,
                    links = a.getOrNull()?.insights.orEmpty(),
                    week = w.getOrNull().orEmpty().take(6),
                    gaps = a.getOrNull()?.gaps.orEmpty().mapNotNull { g -> g.readable() }.distinct(),
                    notices = a.getOrNull()?.notices.orEmpty().mapNotNull { n -> n.readable() }.distinct(),
                )
            }
        }
    }
}

@Composable
fun PatternsScreen(api: Api, onBack: () -> Unit) {
    val vm = viewModel<PatternsViewModel>(key = "patterns${`in`.heybubbles.app.ui.LocalEpoch.current}") { PatternsViewModel(api) }
    val s by vm.state.collectAsState()
    BackHandler { onBack() }

    Column(Modifier.fillMaxWidth().verticalScroll(rememberScrollState()).padding(bottom = 8.dp)) {
        BackLink(onBack)
        ScreenTitle("Patterns", "What your logs say")
        Column(Modifier.padding(horizontal = 20.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
            s.error?.let {
                Row(verticalAlignment = Alignment.CenterVertically) {
                    Text(it, Modifier.weight(1f), color = MaterialTheme.colorScheme.error, style = MaterialTheme.typography.bodyMedium)
                    PillButton("Try again", kind = ButtonKind.Secondary, onClick = vm::load)
                }
            }
            if (s.loading) Text("Looking through your logs…", style = MaterialTheme.typography.bodyLarge)
            if (s.links.isNotEmpty()) {
                Section {
                    Heading("Links between your logs")
                    s.links.forEach { p ->
                        if (p.strength.isNotBlank()) Tag(p.strength.replaceFirstChar { it.uppercase() } + " link", look.of(Hue.Violet))
                        Text(p.text, style = MaterialTheme.typography.bodyLarge)
                    }
                }
            }
            if (s.week.isNotEmpty()) {
                Section(Modifier.padding(top = 8.dp)) {
                    Heading("This week")
                    s.week.forEach { w ->
                        Column(verticalArrangement = Arrangement.spacedBy(4.dp)) {
                            Text(w.title, style = MaterialTheme.typography.titleMedium, color = look.accent)
                            Text(w.description, style = MaterialTheme.typography.bodyMedium)
                            if (w.confidenceLabel.isNotBlank()) Text("Confidence: ${w.confidenceLabel}", style = MaterialTheme.typography.labelSmall, color = look.muted)
                        }
                    }
                }
            }
            // Missing data is a gap, never "healthy": say what Bubbles still can't compare.
            if (s.gaps.isNotEmpty()) {
                Section(Modifier.padding(top = 8.dp)) {
                    Heading("Not enough yet")
                    s.gaps.forEach { GapNote(it) }
                }
            }
            if (!s.loading && s.error == null && s.links.isEmpty() && s.week.isEmpty() && s.gaps.isEmpty()) {
                Text(
                    "Nothing to compare yet. Log for a couple of weeks and links between your sleep, mood and more will show up here.",
                    style = MaterialTheme.typography.bodyLarge, color = MaterialTheme.colorScheme.onSurfaceVariant,
                )
            }
            s.notices.forEach { Text(it, Modifier.padding(horizontal = 4.dp), style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant) }
        }
    }
}
