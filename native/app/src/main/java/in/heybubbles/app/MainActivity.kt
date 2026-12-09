package `in`.heybubbles.app

import android.os.Bundle
import android.view.WindowManager
import androidx.activity.compose.setContent
import androidx.activity.enableEdgeToEdge
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.ui.Modifier
import androidx.core.splashscreen.SplashScreen.Companion.installSplashScreen
import androidx.fragment.app.FragmentActivity
import androidx.lifecycle.DefaultLifecycleObserver
import androidx.lifecycle.LifecycleOwner
import androidx.lifecycle.ProcessLifecycleOwner
import `in`.heybubbles.app.data.LockRules
import `in`.heybubbles.app.ui.AppRoot
import `in`.heybubbles.app.ui.screens.AppLock
import `in`.heybubbles.app.ui.screens.LockScreen
import `in`.heybubbles.app.ui.theme.Appearance
import `in`.heybubbles.app.ui.theme.BubblesTheme

class MainActivity : FragmentActivity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        installSplashScreen()
        super.onCreate(savedInstanceState)
        enableEdgeToEdge()
        val app = application as BubblesApp
        `in`.heybubbles.app.push.Push.launchKind.value = intent?.getStringExtra("kind")
        // A cold start with the lock on is locked; the background timer handles every later return.
        AppLock.locked.value = prefs().getBoolean(LOCK_ON, false)
        if (!observing) {
            observing = true
            ProcessLifecycleOwner.get().lifecycle.addObserver(object : DefaultLifecycleObserver {
                override fun onStop(owner: LifecycleOwner) {
                    AppLock.lastBackground = System.currentTimeMillis()
                }

                override fun onStart(owner: LifecycleOwner) {
                    val p = prefs()
                    val due = LockRules.shouldLock(
                        p.getBoolean(LOCK_ON, false), AppLock.lastBackground, System.currentTimeMillis(),
                        p.getInt(LOCK_AFTER, LockRules.DEFAULT_AFTER_MIN),
                    )
                    if (due) AppLock.locked.value = true
                }
            })
        }
        setContent {
            BubblesTheme {
                Box(Modifier.fillMaxSize()) {
                    AppRoot(app.api, app.session, app.repo)
                    if (AppLock.locked.value) LockScreen(this@MainActivity)
                }
            }
        }
    }

    override fun onResume() {
        super.onResume()
        setSecure(prefs().getBoolean(LOCK_ON, false))
    }

    override fun onNewIntent(intent: android.content.Intent) {
        super.onNewIntent(intent)
        `in`.heybubbles.app.push.Push.launchKind.value = intent.getStringExtra("kind")
    }

    private fun prefs() = getSharedPreferences(Appearance.PREF_FILE, MODE_PRIVATE)

    // While the lock is on, the app cannot be screenshotted or shown in the recents preview.
    private fun setSecure(on: Boolean) {
        if (on) window.addFlags(WindowManager.LayoutParams.FLAG_SECURE) else window.clearFlags(WindowManager.LayoutParams.FLAG_SECURE)
    }

    companion object {
        const val LOCK_ON = "lock_on"
        const val LOCK_AFTER = "lock_after_min"
        private var observing = false
    }
}
