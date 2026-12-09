package `in`.heybubbles.app.ui.screens

import android.content.Intent
import android.net.Uri
import androidx.activity.compose.BackHandler
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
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
import `in`.heybubbles.app.BuildConfig
import `in`.heybubbles.app.data.Api
import `in`.heybubbles.app.data.Session
import `in`.heybubbles.app.push.Push
import `in`.heybubbles.app.ui.components.BubbleCard
import `in`.heybubbles.app.ui.components.ScreenTitle

@Composable
fun MeScreen(api: Api, session: Session, repo: `in`.heybubbles.app.data.Repo, onReplayTour: () -> Unit = {}) {
    var page by rememberSaveable { mutableStateOf<String?>(null) }
    BackHandler(enabled = page != null) { page = null }
    when (page) {
        "choices" -> { ChoicesScreen(api, onBack = { page = null }, onSignedOut = { api.signOut() }); return }
        "reminders" -> { RemindersScreen(api, session, onBack = { page = null }); return }
        "partner" -> { PartnerScreen(api, onBack = { page = null }, onOpenChoices = { page = "choices" }); return }
        "understanding" -> { UnderstandingScreen(api, onBack = { page = null }); return }
        "stars" -> { StarsScreen(api, onBack = { page = null }); return }
    }
    val context = LocalContext.current
    val scope = rememberCoroutineScope()
    fun open(url: String) = context.startActivity(Intent(Intent.ACTION_VIEW, Uri.parse(url)))
    Column(Modifier.fillMaxWidth().verticalScroll(rememberScrollState()).padding(bottom = 16.dp)) {
        ScreenTitle("Me", "Your space")
        Column(Modifier.padding(horizontal = 20.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
            Text("This device", Modifier.padding(top = 4.dp, start = 4.dp), style = MaterialTheme.typography.titleSmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
            AppearanceCard()
            LockCard()
            Row("Reminders", "Gentle nudges on this phone") { page = "reminders" }
            Row("How Bubbles understands you", "What it has noticed, and what to correct") { page = "understanding" }
            Row("Stars lens", "A traditional lens, off until you turn it on") { page = "stars" }
            Row("Partner sharing", "Choose what one trusted person can see") { page = "partner" }
            Row("Your choices", "What Bubbles may do with your data, and Delete my data") { page = "choices" }
            Row("Replay the tour", "A quick look at what is where") { onReplayTour() }
            Row("Privacy policy", "How your health data is handled") { open("https://heybubbles.in/privacy") }
            Row("Terms", "The rules of using Bubbles") { open("https://heybubbles.in/terms") }
            val waiting by repo.pending.collectAsState()
            var confirmSignOut by remember { mutableStateOf(false) }
            fun signOut() {
                // Take this phone off the server's list first, so the next person on a shared phone gets nothing of yours.
                scope.launch { Push.disconnect(context.applicationContext, api, session); api.signOut() }
            }
            Row("Sign out", if (waiting > 0) "$waiting entries have not reached Bubbles yet" else "You can sign back in any time") {
                if (waiting > 0) confirmSignOut = true else signOut()
            }
            if (confirmSignOut) androidx.compose.material3.AlertDialog(
                onDismissRequest = { confirmSignOut = false },
                title = { Text("Sign out with entries waiting?") },
                text = { Text("$waiting ${if (waiting == 1) "entry has" else "entries have"} not reached Bubbles yet. Signing out removes them from this phone. Connect to the internet and wait a moment if you want to keep them.") },
                confirmButton = { androidx.compose.material3.TextButton({ confirmSignOut = false; signOut() }) { Text("Sign out anyway") } },
                dismissButton = { androidx.compose.material3.TextButton({ confirmSignOut = false }) { Text("Stay signed in") } },
            )
            Text(
                "Bubbles ${BuildConfig.VERSION_NAME}",
                Modifier.padding(top = 8.dp, start = 4.dp), style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant,
            )
        }
    }
}

/** Off by default. Turning it on needs a fingerprint, face or screen lock already set up on this phone. */
@Composable
private fun LockCard() {
    val ctx = LocalContext.current
    val prefs = remember { ctx.getSharedPreferences(`in`.heybubbles.app.ui.theme.Appearance.PREF_FILE, android.content.Context.MODE_PRIVATE) }
    var on by remember { mutableStateOf(prefs.getBoolean(`in`.heybubbles.app.MainActivity.LOCK_ON, false)) }
    var after by remember { mutableStateOf(prefs.getInt(`in`.heybubbles.app.MainActivity.LOCK_AFTER, `in`.heybubbles.app.data.LockRules.DEFAULT_AFTER_MIN)) }
    var note by remember { mutableStateOf<String?>(null) }
    val activity = ctx as? android.app.Activity
    fun setSecure(secure: Boolean) {
        val flag = android.view.WindowManager.LayoutParams.FLAG_SECURE
        if (secure) activity?.window?.addFlags(flag) else activity?.window?.clearFlags(flag)
    }
    BubbleCard(Modifier.fillMaxWidth()) {
        Column(Modifier.padding(horizontal = 20.dp, vertical = 16.dp)) {
            androidx.compose.foundation.layout.Row(verticalAlignment = androidx.compose.ui.Alignment.CenterVertically) {
                Column(Modifier.weight(1f)) {
                    Text("Lock Bubbles", style = MaterialTheme.typography.titleMedium)
                    Text("Ask for your fingerprint, face or screen lock", style = MaterialTheme.typography.bodyMedium, color = MaterialTheme.colorScheme.onSurfaceVariant)
                }
                androidx.compose.material3.Switch(
                    checked = on,
                    onCheckedChange = { want ->
                        val can = androidx.biometric.BiometricManager.from(ctx).canAuthenticate(
                            androidx.biometric.BiometricManager.Authenticators.BIOMETRIC_STRONG or androidx.biometric.BiometricManager.Authenticators.DEVICE_CREDENTIAL,
                        ) == androidx.biometric.BiometricManager.BIOMETRIC_SUCCESS
                        if (want && !can) {
                            note = "Set a screen lock on this phone first, then turn this on."
                        } else {
                            note = null
                            on = want
                            prefs.edit().putBoolean(`in`.heybubbles.app.MainActivity.LOCK_ON, want).apply()
                            setSecure(want)
                        }
                    },
                )
            }
            if (on) {
                Text("Lock after", Modifier.padding(top = 12.dp), style = MaterialTheme.typography.titleSmall)
                androidx.compose.foundation.layout.Row(Modifier.padding(top = 8.dp), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    `in`.heybubbles.app.data.LockRules.AFTER_CHOICES.forEach { minutes ->
                        androidx.compose.material3.FilterChip(
                            selected = after == minutes,
                            onClick = {
                                after = minutes
                                prefs.edit().putInt(`in`.heybubbles.app.MainActivity.LOCK_AFTER, minutes).apply()
                            },
                            label = { Text("$minutes min") },
                            modifier = Modifier.heightIn(min = 48.dp),
                        )
                    }
                }
            }
            note?.let { Text(it, Modifier.padding(top = 8.dp), style = MaterialTheme.typography.bodyMedium, color = MaterialTheme.colorScheme.error) }
        }
    }
}

/** Dark is the default. The choice is saved on this phone and applies at once. */
@Composable
private fun AppearanceCard() {
    val ctx = LocalContext.current
    val prefs = remember { ctx.getSharedPreferences(`in`.heybubbles.app.ui.theme.Appearance.PREF_FILE, android.content.Context.MODE_PRIVATE) }
    val choice = `in`.heybubbles.app.ui.theme.LocalAppearance.current
    val options = listOf(
        `in`.heybubbles.app.ui.theme.Appearance.DARK to "Dark",
        `in`.heybubbles.app.ui.theme.Appearance.LIGHT to "Light",
        `in`.heybubbles.app.ui.theme.Appearance.DEVICE to "Match my device",
    )
    BubbleCard(Modifier.fillMaxWidth()) {
        Column(Modifier.padding(horizontal = 20.dp, vertical = 16.dp)) {
            Text("Appearance", style = MaterialTheme.typography.titleMedium)
            Text("How Bubbles looks on this phone", Modifier.padding(top = 2.dp), style = MaterialTheme.typography.bodyMedium, color = MaterialTheme.colorScheme.onSurfaceVariant)
            androidx.compose.foundation.layout.Row(Modifier.padding(top = 12.dp), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                options.forEach { (value, label) ->
                    androidx.compose.material3.FilterChip(
                        selected = choice.value == value,
                        onClick = {
                            choice.value = value
                            prefs.edit().putString(`in`.heybubbles.app.ui.theme.Appearance.PREF_KEY, value).apply()
                        },
                        label = { Text(label) },
                        modifier = Modifier.heightIn(min = 48.dp),
                    )
                }
            }
        }
    }
}

@Composable
private fun Row(title: String, subtitle: String, onClick: () -> Unit) {
    BubbleCard(Modifier.fillMaxWidth(), onClick = onClick) {
        Column(Modifier.padding(horizontal = 20.dp, vertical = 16.dp)) {
            Text(title, style = MaterialTheme.typography.titleMedium)
            Text(subtitle, Modifier.padding(top = 2.dp), style = MaterialTheme.typography.bodyMedium, color = MaterialTheme.colorScheme.onSurfaceVariant)
        }
    }
}
