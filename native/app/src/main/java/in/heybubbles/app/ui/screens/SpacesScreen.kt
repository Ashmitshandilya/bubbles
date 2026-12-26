package `in`.heybubbles.app.ui.screens

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.dp
import kotlinx.serialization.json.JsonArray
import `in`.heybubbles.app.data.Api
import `in`.heybubbles.app.data.Repo
import `in`.heybubbles.app.data.liveLines
import `in`.heybubbles.app.data.roomsFor
import `in`.heybubbles.app.ui.components.BubbleCard
import `in`.heybubbles.app.ui.components.ButtonKind
import `in`.heybubbles.app.ui.components.Eyebrow
import `in`.heybubbles.app.ui.components.ListRow
import `in`.heybubbles.app.ui.components.PillButton
import `in`.heybubbles.app.ui.components.ScreenTitle
import `in`.heybubbles.app.ui.theme.look
import java.time.LocalDate

/** The tools the person chose: each room shows one true line from their logs, or says what it is for. */
@Composable
fun SpacesScreen(api: Api, repo: Repo, onOpenSection: (String) -> Unit) {
    val entries by repo.entries.collectAsState()
    val menu by repo.menu.collectAsState()
    val communityOpen by repo.communityOpen.collectAsState()
    // The same read Today makes, so it is usually already here. The rooms never wait for it.
    var today by remember { mutableStateOf(api.cachedToday()) }
    var urgent by remember { mutableStateOf<String?>(null) }
    var sharing by remember { mutableStateOf(0) }
    LaunchedEffect(Unit) {
        runCatching { api.today() }.onSuccess { today = it; repo.seed(it.trackers) }
        sharing = runCatching { (api.getJson("/partner-sharing/shared-with-me")["shares"] as? JsonArray)?.size }.getOrNull() ?: 0
    }
    val (main, also) = roomsFor(menu, communityOpen)
    val cycle = main.any { it.id == "cycle" }
    // The Cycle page's urgent message, also on its room, so it is seen without going in.
    LaunchedEffect(cycle) {
        if (cycle) urgent = runCatching { api.cycleOverview(LocalDate.now()).urgent }.getOrNull()?.let { it.message.ifBlank { "Please look at your Cycle page." } }
    }
    val lines = liveLines(entries, today?.visits.orEmpty(), today?.cycleDay, LocalDate.now())

    Column(Modifier.fillMaxWidth().verticalScroll(rememberScrollState()).padding(bottom = 16.dp)) {
        ScreenTitle("The tools you chose", "Spaces")
        Column(Modifier.padding(horizontal = 20.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
            main.forEach { room ->
                BubbleCard(Modifier.fillMaxWidth(), onClick = { onOpenSection(room.id) }) {
                    Column(Modifier.padding(18.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
                        Text(room.title, style = MaterialTheme.typography.headlineSmall)
                        Text(lines[room.id] ?: room.about, style = MaterialTheme.typography.bodyMedium, color = look.muted)
                        if (room.id == "cycle") urgent?.let { Text(it, style = MaterialTheme.typography.titleSmall) }
                        PillButton(room.action, kind = ButtonKind.Secondary) { onOpenSection(room.id) }
                    }
                }
            }
            Column {
                Eyebrow("Also here")
                also.forEach { room ->
                    val about = if (room.id == "partner" && sharing > 0) (if (sharing == 1) "1 person shares with you" else "$sharing people share with you") else room.about
                    ListRow(room.title, subtitle = about) { onOpenSection(room.id) }
                }
            }
        }
    }
}
