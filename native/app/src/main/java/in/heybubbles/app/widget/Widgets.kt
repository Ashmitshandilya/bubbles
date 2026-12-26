package `in`.heybubbles.app.widget

import android.app.PendingIntent
import android.appwidget.AppWidgetManager
import android.appwidget.AppWidgetProvider
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.widget.RemoteViews
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import `in`.heybubbles.app.BubblesApp
import `in`.heybubbles.app.MainActivity
import `in`.heybubbles.app.R
import `in`.heybubbles.app.data.Entry
import `in`.heybubbles.app.data.Lane
import `in`.heybubbles.app.data.WidgetDay
import `in`.heybubbles.app.data.choices
import `in`.heybubbles.app.data.widgetDay
import java.time.LocalDate
import java.time.LocalTime
import java.time.format.DateTimeFormatter

// Two home-screen widgets: log in a tap, and today. Neither ever shows mood, period, quit or relationship data: a home screen is seen
// by other people.

private fun now() = LocalTime.now().format(DateTimeFormatter.ofPattern("HH:mm"))

private fun openApp(context: Context, kind: String?, code: Int): PendingIntent = PendingIntent.getActivity(
    context, code,
    Intent(context, MainActivity::class.java).apply {
        addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TOP or Intent.FLAG_ACTIVITY_SINGLE_TOP)
        kind?.let { putExtra("kind", it) }
    },
    PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE,
)

private const val ACTION_WATER = "in.heybubbles.app.widget.WATER"

/** Water saves straight from the home screen; sleep and mood open the app on their page. */
class LogWidget : AppWidgetProvider() {
    override fun onUpdate(context: Context, manager: AppWidgetManager, ids: IntArray) {
        ids.forEach { manager.updateAppWidget(it, views(context, context.getString(R.string.widget_log_hint), busy = false)) }
    }

    override fun onReceive(context: Context, intent: Intent) {
        super.onReceive(context, intent)
        if (intent.action != ACTION_WATER) return
        val app = context.applicationContext as BubblesApp
        if (!app.session.signedIn.value) { show(app, "Open Bubbles to sign in first."); return }
        show(app, "Saving…", busy = true)
        val pending = goAsync()
        CoroutineScope(Dispatchers.IO).launch {
            val line = try {
                val water = Lane.Water.choices(LocalDate.now()).first { it.label == "250 ml" }
                if (app.repo.save(Lane.Water.slug, water.body)) {
                    // The Today widget shows the new total too: read its three trackers again.
                    listOf(Lane.Sleep, Lane.Water, Lane.Movement).forEach { app.repo.reload(it.slug) }
                    TodayWidget.publish(app, app.repo.entries.value)
                    "Saved 250 ml of water at ${now()}."
                } else "Kept on this phone. It sends when you're online."
            } catch (_: Exception) {
                "That didn't save. Open Bubbles to try again."
            }
            show(app, line)
            pending.finish()
        }
    }

    private fun show(context: Context, line: String, busy: Boolean = false) {
        AppWidgetManager.getInstance(context).updateAppWidget(ComponentName(context, LogWidget::class.java), views(context, line, busy))
    }

    private fun views(context: Context, line: String, busy: Boolean) = RemoteViews(context.packageName, R.layout.widget_log).apply {
        setTextViewText(R.id.widget_status, line)
        val water = PendingIntent.getBroadcast(context, 0, Intent(context, LogWidget::class.java).setAction(ACTION_WATER), PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE)
        setOnClickPendingIntent(R.id.widget_water, water)
        setBoolean(R.id.widget_water, "setEnabled", !busy)
        setOnClickPendingIntent(R.id.widget_sleep, openApp(context, "sleep", 1))
        setOnClickPendingIntent(R.id.widget_mood, openApp(context, "mood", 2))
    }
}

/** Sleep, water and movement as the app last read them today. Another day's numbers are never shown as today's. */
class TodayWidget : AppWidgetProvider() {
    override fun onUpdate(context: Context, manager: AppWidgetManager, ids: IntArray) {
        ids.forEach { manager.updateAppWidget(it, todayViews(context)) }
    }

    companion object {
        private const val PREFS = "widget"

        /** Called by the app whenever its entries change. Keeps only the three day totals on the phone. */
        fun publish(context: Context, entries: Map<String, List<Entry>>) {
            val day = widgetDay(entries, LocalDate.now()) ?: return
            context.getSharedPreferences(PREFS, Context.MODE_PRIVATE).edit()
                .putString("date", day.date.toString()).putString("at", now())
                .putString("sleep", day.sleep).putString("water", day.water).putString("movement", day.movement).apply()
            redraw(context)
        }

        /** On sign-out: nothing of one person stays on the home screen. */
        fun clear(context: Context) {
            context.getSharedPreferences(PREFS, Context.MODE_PRIVATE).edit().clear().apply()
            redraw(context)
        }

        private fun redraw(context: Context) {
            AppWidgetManager.getInstance(context).updateAppWidget(ComponentName(context, TodayWidget::class.java), todayViews(context))
        }

        private fun todayViews(context: Context) = RemoteViews(context.packageName, R.layout.widget_today).apply {
            val p = context.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
            val seen = p.getString("date", null)?.let { date ->
                WidgetDay(LocalDate.parse(date), p.getString("sleep", null), p.getString("water", null), p.getString("movement", null))
            }?.takeIf { it.date == LocalDate.now() }
            setTextViewText(R.id.widget_sleep_value, if (seen == null) "–" else seen.sleep ?: "Not logged")
            setTextViewText(R.id.widget_water_value, if (seen == null) "–" else seen.water ?: "Not logged")
            setTextViewText(R.id.widget_move_value, if (seen == null) "–" else seen.movement ?: "Not logged")
            setTextViewText(R.id.widget_status, if (seen == null) "Open Bubbles to see today." else "As of ${p.getString("at", "")}")
            setOnClickPendingIntent(R.id.widget_root, openApp(context, null, 3))
        }
    }
}
