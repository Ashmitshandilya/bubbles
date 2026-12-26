package `in`.heybubbles.app

import android.graphics.Color
import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.SystemBarStyle
import androidx.activity.compose.setContent
import androidx.activity.enableEdgeToEdge
import androidx.compose.foundation.isSystemInDarkTheme
import androidx.compose.runtime.DisposableEffect
import androidx.core.splashscreen.SplashScreen.Companion.installSplashScreen
import `in`.heybubbles.app.data.Appearance
import `in`.heybubbles.app.ui.AppRoot
import `in`.heybubbles.app.ui.theme.BubblesTheme

class MainActivity : ComponentActivity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        installSplashScreen()
        super.onCreate(savedInstanceState)
        val app = application as BubblesApp
        `in`.heybubbles.app.push.Push.launchKind.value = intent?.getStringExtra("kind")
        setContent {
            val dark = when (app.appearance.choice) {
                Appearance.Auto -> isSystemInDarkTheme()
                Appearance.Light -> false
                Appearance.Dark -> true
            }
            // The status bar icons follow the look in use, which may differ from the phone's own setting.
            DisposableEffect(dark) {
                val bars = SystemBarStyle.auto(Color.TRANSPARENT, Color.TRANSPARENT) { dark }
                enableEdgeToEdge(statusBarStyle = bars, navigationBarStyle = bars)
                onDispose {}
            }
            BubblesTheme(dark) { AppRoot(app.api, app.session, app.repo) }
        }
    }

    override fun onNewIntent(intent: android.content.Intent) {
        super.onNewIntent(intent)
        `in`.heybubbles.app.push.Push.launchKind.value = intent.getStringExtra("kind")
    }
}
