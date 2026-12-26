package `in`.heybubbles.app.ui.screens

import `in`.heybubbles.app.ui.components.Heading
import android.content.Intent
import android.net.Uri
import androidx.activity.compose.BackHandler
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.remember
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.unit.dp
import kotlinx.coroutines.launch
import `in`.heybubbles.app.BubblesApp
import `in`.heybubbles.app.BuildConfig
import `in`.heybubbles.app.data.Api
import `in`.heybubbles.app.data.Appearance
import `in`.heybubbles.app.data.Session
import `in`.heybubbles.app.data.wrappedWindow
import `in`.heybubbles.app.push.Push
import `in`.heybubbles.app.ui.components.ChoiceChips
import `in`.heybubbles.app.ui.components.ListRow
import `in`.heybubbles.app.ui.components.Rule
import `in`.heybubbles.app.ui.components.ScreenTitle
import `in`.heybubbles.app.ui.components.Section
import `in`.heybubbles.app.ui.screens.family.FamilyScreen
import `in`.heybubbles.app.ui.screens.quit.QuitScreen
import `in`.heybubbles.app.ui.screens.wrapped.WrappedScreen
import `in`.heybubbles.app.ui.theme.look

@Composable
fun MeScreen(api: Api, session: Session, repo: `in`.heybubbles.app.data.Repo, onReplayTour: () -> Unit = {}) {
    var page by rememberSaveable { mutableStateOf<String?>(null) }
    BackHandler(enabled = page != null) { page = null }
    val scope = rememberCoroutineScope()
    when (page) {
        "choices" -> { ChoicesScreen(api, onBack = { page = null }, onSignedOut = { api.signOut() }); return }
        "reminders" -> { RemindersScreen(api, session, onBack = { page = null }); return }
        "partner" -> { PartnerScreen(api, onBack = { page = null }, onOpenChoices = { page = "choices" }); return }
        "understanding" -> { UnderstandingScreen(api, onBack = { page = null }); return }
        "stars" -> { StarsScreen(api, onBack = { page = null }); return }
        "wrapped" -> { WrappedScreen(api, onBack = { page = null }); return }
        "family" -> { FamilyScreen(api, onBack = { page = null }, onOpenChoices = { page = "choices" }); return }
        "quit" -> {
            QuitScreen(api, onBack = { page = null; scope.launch { repo.loadSections() } }, onOpenChoices = { page = "choices" })
            return
        }
    }
    val menu by repo.menu.collectAsState()
    val context = LocalContext.current
    val appearance = (context.applicationContext as BubblesApp).appearance
    fun open(url: String) = context.startActivity(Intent(Intent.ACTION_VIEW, Uri.parse(url)))
    Column(Modifier.fillMaxWidth().verticalScroll(rememberScrollState()).padding(bottom = 16.dp)) {
        ScreenTitle("Me", "Your space")
        Column(Modifier.padding(horizontal = 24.dp)) {
            Rule()
            wrappedWindow(java.time.LocalDate.now()).takeIf { it.open }?.let { w ->
                ListRow("Your Wrapped ${w.year}", subtitle = "A look back at your days with Bubbles") { page = "wrapped" }
            }
            ListRow("Reminders", subtitle = "Gentle nudges on this phone") { page = "reminders" }
            ListRow("How Bubbles understands you", subtitle = "What it has noticed, and what to correct") { page = "understanding" }
            ListRow("Stars lens", subtitle = "A traditional lens, off until you turn it on") { page = "stars" }
            ListRow(menu.quitName, subtitle = "A private plan to cut down or stop") { page = "quit" }
            ListRow("Caring for a parent", subtitle = "A separate record for someone you look after") { page = "family" }
            ListRow("Partner sharing", subtitle = "Choose what one trusted person can see") { page = "partner" }
            ListRow("Your choices", subtitle = "What Bubbles may do with your data, and Delete my data") { page = "choices" }
            ListRow("Replay the tour", subtitle = "A quick look at what is where") { onReplayTour() }
            ListRow("Privacy policy", subtitle = "How your health data is handled") { open("https://heybubbles.in/privacy") }
            ListRow("Terms", subtitle = "The rules of using Bubbles") { open("https://heybubbles.in/terms") }
            val waiting by repo.pending.collectAsState()
            var confirmSignOut by remember { mutableStateOf(false) }
            fun signOut() {
                // Take this phone off the server's list first, so the next person on a shared phone gets nothing of yours.
                scope.launch { Push.disconnect(context.applicationContext, api, session); api.signOut() }
            }
            ListRow("Sign out", subtitle = if (waiting > 0) "$waiting entries have not reached Bubbles yet" else "You can sign back in any time") {
                if (waiting > 0) confirmSignOut = true else signOut()
            }
            if (confirmSignOut) androidx.compose.material3.AlertDialog(
                onDismissRequest = { confirmSignOut = false },
                title = { Text("Sign out with entries waiting?") },
                text = { Text("$waiting ${if (waiting == 1) "entry has" else "entries have"} not reached Bubbles yet. Signing out removes them from this phone. Connect to the internet and wait a moment if you want to keep them.") },
                confirmButton = { androidx.compose.material3.TextButton({ confirmSignOut = false; signOut() }) { Text("Sign out anyway") } },
                dismissButton = { androidx.compose.material3.TextButton({ confirmSignOut = false }) { Text("Stay signed in") } },
            )
            Section(Modifier.padding(top = 24.dp)) {
                Heading("Appearance")
                ChoiceChips("", Appearance.entries.map { it.name to it.label }, appearance.choice.name, { appearance.choose(Appearance.valueOf(it)) })
            }
            Text("Bubbles ${BuildConfig.VERSION_NAME}", Modifier.padding(top = 24.dp), style = MaterialTheme.typography.bodySmall, color = look.muted)
        }
    }
}
