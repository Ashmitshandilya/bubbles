package `in`.heybubbles.app.ui.screens

import androidx.biometric.BiometricManager
import androidx.biometric.BiometricPrompt
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.Button
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.unit.dp
import androidx.core.content.ContextCompat
import androidx.fragment.app.FragmentActivity
import `in`.heybubbles.app.ui.components.CrisisHelp
import `in`.heybubbles.app.ui.components.Presence

/** Whether Bubbles is currently covered by the lock screen. The process starts locked when the lock is on. */
object AppLock {
    val locked = mutableStateOf(false)
    var lastBackground: Long? = null
}

/** Asks for the phone's fingerprint, face or screen lock. Success unlocks; anything else leaves the screen up. */
fun promptUnlock(activity: FragmentActivity) {
    val info = BiometricPrompt.PromptInfo.Builder()
        .setTitle("Unlock Bubbles")
        .setAllowedAuthenticators(BiometricManager.Authenticators.BIOMETRIC_STRONG or BiometricManager.Authenticators.DEVICE_CREDENTIAL)
        .build()
    val callback = object : BiometricPrompt.AuthenticationCallback() {
        override fun onAuthenticationSucceeded(result: BiometricPrompt.AuthenticationResult) {
            AppLock.locked.value = false
        }
    }
    BiometricPrompt(activity, ContextCompat.getMainExecutor(activity), callback).authenticate(info)
}

@Composable
fun LockScreen(activity: FragmentActivity) {
    Column(
        Modifier.fillMaxSize().background(MaterialTheme.colorScheme.background)
            .statusBarsPadding().navigationBarsPadding().verticalScroll(rememberScrollState()).padding(28.dp),
        horizontalAlignment = Alignment.CenterHorizontally,
        verticalArrangement = Arrangement.Center,
    ) {
        Presence()
        Text("Bubbles is locked", Modifier.padding(top = 20.dp), style = MaterialTheme.typography.headlineMedium)
        Text(
            "Use your fingerprint, face or screen lock to open it.",
            Modifier.padding(top = 8.dp, bottom = 20.dp),
            style = MaterialTheme.typography.bodyLarge,
            color = MaterialTheme.colorScheme.onSurfaceVariant,
        )
        Button(onClick = { promptUnlock(activity) }, modifier = Modifier.fillMaxWidth().heightIn(min = 56.dp)) { Text("Unlock") }
        // The crisis block stays usable without unlocking.
        CrisisHelp(Modifier.padding(top = 32.dp))
    }
}
