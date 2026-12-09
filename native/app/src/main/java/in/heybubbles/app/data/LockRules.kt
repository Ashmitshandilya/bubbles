package `in`.heybubbles.app.data

/** When Bubbles should ask for the phone unlock. Pure, so the rule is tested without a device. */
object LockRules {
    const val DEFAULT_AFTER_MIN = 5
    val AFTER_CHOICES = listOf(1, 5, 15)

    /** Off never locks. On locks once the app has been in the background for at least [afterMin] minutes. */
    fun shouldLock(lockOn: Boolean, lastBackgroundMillis: Long?, nowMillis: Long, afterMin: Int): Boolean {
        if (!lockOn || lastBackgroundMillis == null) return false
        return nowMillis - lastBackgroundMillis >= afterMin * 60_000L
    }
}
