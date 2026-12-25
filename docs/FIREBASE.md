# Firebase in Bubbles

Firebase adds phone reminders to the **Android app** (`native/`, `docs/ANDROID.md`). Supabase, Render and Vercel stay as they are;
nothing on the website changes.

| Feature | What it does | Where |
|---|---|---|
| **Cloud Messaging (FCM)** | Phone reminders (water, medicine check-in, wind-down) while the app is closed | `backend/push_fcm.py`, `native/app/src/main/java/in/heybubbles/app/push/`, Reminders → **On this phone** |

It costs nothing on the free **Spark** plan. Everything is **dormant until you add the two files below**: without them the
APK builds and works exactly as before, the switch stays hidden and the server never contacts Google.

## Privacy rules (do not break)

- **Off until the person turns it on.** No notification token exists before someone turns on *On this phone*.
- **Two yeses for phone reminders.** The server sends only when the reminder switch is on **and** the consent log has a
  current yes for `push_notifications` (`consent_ledger.py`; the switch records it, Privacy choices can withdraw it).
- **Plain text only.** Notifications use the fixed templates in `notifications.py` (`sanitise`), never what someone logged.
  The message data carries only the reminder kind, and the notification is marked private on the lock screen.
- **No Google Analytics, ever** (the standing "no analytics" rule in `DECISIONS.md`). Do not add `firebase-analytics`; the
  manifest switches Analytics collection off as a second guard.
- **One owner per phone.** Registering a token removes it from every other account; signing out deletes the token on the phone.
- **Not a safety system.** Urgent answers never depend on a notification.

## One-time setup (you, about 15 minutes)

1. **Firebase project.** In the [Firebase console](https://console.firebase.google.com) open your project (or create one;
   when it asks about Google Analytics, choose **not** to enable it).
2. **Android app.** Project settings → General → *Add app* → Android. Package name **`in.heybubbles.app`** (it must match
   exactly). Add the release certificate SHA-256 from `docs/ANDROID.md`
   (`FB:70:A3:F3:FE:DF:FF:A9:4B:65:15:C1:79:5F:E7:9F:18:AD:8D:5F:93:13:BE:99:B6:D8:8D:CC:21:C2:06:56`).
   Download **`google-services.json`** and put it at `native/app/google-services.json` on the build PC. It is
   gitignored on purpose; keep a copy with the signing keystore.
3. **Server key.** Project settings → Service accounts → *Generate new private key*. On Render (service `bubbles`) add
   `FIREBASE_SERVICE_ACCOUNT_JSON` and paste the whole file (or its base64). **This is a secret**: never put it in the
   frontend, the APK or git. The release script fails if it ever appears in the app bundle.
   Optional: `PUSH_SWEEP_SECONDS` (default 300) and `BUBBLES_PUSH_SWEEP=0` to stop the background check.
4. **Build.** Raise `versionCode`/`versionName` in `native/app/build.gradle.kts`, then `cd native` and `node publish.mjs`.
   It prints `Firebase: on` when the file was picked up.

Only APKs built **after** step 2 have Firebase. People on an older APK keep everything they had; they get phone reminders after
installing the new one.

## How phone reminders flow

1. In the app, Settings → Reminders → **On this phone** asks Android for notification permission (Android 13+; never at launch,
   only from that tap) and gets the FCM token, but sends nothing yet. **Save** stores the switch and logs the consent
   (`push_notifications`); only then does the app hand the token to `POST /notifications/devices`, which answers 422 while
   there is no yes on record. A refused permission, a lost connection or a failed save leaves nothing stored and says so.
2. The server keeps the token as a signed document (`push_device`, no schema change), at most 5 phones per person.
3. The reminders that are due (the same rules as in the app: types, quiet hours, daily limit, no repeats) are created and sent
   through FCM HTTP v1 by `POST /internal/push/run`, called every ~10 minutes by `.github/workflows/keep-awake.yml` with the
   header `X-Cron-Secret` (`BUBBLES_CRON_SECRET`; `NOTIFY_CRON_SECRET` is accepted as the older name). A missing, wrong or
   unset secret, or any other method, gets the same 404 as an unknown path. The run is bounded (200 people, 90 s per run),
   idempotent (each reminder slot has one deterministic id, so a late or repeated run never sends twice) and also refreshes
   the admin rollups. The reminder windows are wide on purpose because GitHub's schedule is best effort and often 5-15 minutes
   late: wind-down 45 minutes, water 90 minutes. The in-process sweep (`PUSH_SWEEP_SECONDS`) still runs while the API is awake.
   FCM drops anything more than an hour old.
4. A token FCM reports as gone is deleted. Turning the switch off, withdrawing the yes in Privacy choices, signing out (the app
   tells the server first, then deletes the token on the phone) or *Delete all my data* removes the phone. Tapping a reminder
   opens its screen (water, medicines, sleep), or the notification list.
5. **Send a test to this phone** (once a minute at most) checks the whole path.

Medicine reminders show only "Bubbles / You have a reminder in Bubbles." on the phone (the in-app copy says more); reminders created by the background check are not emailed (the check has no email address); email reminders still go out
when someone opens the app.

## Versions

`native/build.gradle.kts` pins the Google services Gradle plugin and `native/app/build.gradle.kts` the Firebase libraries. Bump them
together and rebuild.

## Not used (and why)

- **App Check**: its Android check (Play Integrity) needs the app to come from Google Play, and Bubbles is downloaded from
  heybubbles.in. Its web check adds Google reCAPTCHA scripts to the site. It also cannot protect Supabase directly. Revisit
  if the app moves to Google Play.
- **Google Analytics / Firebase Analytics**: breaks the no-analytics promise.
- **SQL Connect, App Hosting, Firebase Auth**: would replace Supabase and Vercel, which already work.
- **Web push on the website**: needs a service worker and VAPID keys (`notifications.send_web_push` is still a stub).
