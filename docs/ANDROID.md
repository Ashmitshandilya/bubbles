# Bubbles for Android

The Android app is the Kotlin + Jetpack Compose app in `native/` (`applicationId in.heybubbles.app`). It is a client of the same
FastAPI backend and Supabase accounts as the website; the server owns every rule. How it is built and what it holds: `native/README.md`,
`native/DEVELOPING.md`, `native/PLAN.md`. An earlier Capacitor wrapper of the website used the same id and key; it was removed from the
repository in December 2026 (see `DECISIONS.md`).

## Releasing an update

Prerequisites on the build PC: JDK 21 at `%USERPROFILE%\.bubbles-toolchain\jdk21`, the Android SDK at `%LOCALAPPDATA%\Android\Sdk`
(platform 36), the release key (below), and `frontend/.env.local` with the production `NEXT_PUBLIC_SUPABASE_URL` and
`NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`. Override with `JAVA_HOME`, `ANDROID_HOME`, `BUBBLES_SIGNING_PROPERTIES` or `BUBBLES_API_URL`.

1. Raise `versionCode` (it must increase) and `versionName` in `native/app/build.gradle.kts`.
2. Run:

   ```powershell
   cd native
   node publish.mjs
   ```

   It runs the unit tests and `assembleRelease` with the public build values, checks the v2 signature, the package id, that the build
   is not debuggable, that the signing key is the published one and that `versionCode` is higher, then copies the APK to
   `frontend/public/android/bubbles.apk` and rewrites `frontend/public/android/latest.json`, which the `/android` page shows.
   `node publish.mjs --no-publish` stops after the checks, to try the signed APK on a phone first.
3. Commit `frontend/public/android/` and push to main. The website then serves the new file at `https://heybubbles.in/android`, and
   people install it over the app they have; their data stays because it lives in their Bubbles account.

Keep API changes backward compatible with the last published app version: the backend changes at once, the app only with a new APK.

## Signing (keep this safe)

- Keystore: `%USERPROFILE%\.bubbles-signing\bubbles-release.jks` (alias `bubbles`, RSA 4096, valid until 2054).
- Passwords: `%USERPROFILE%\.bubbles-signing\keystore.properties` (read by `native/app/build.gradle.kts`).
- Certificate SHA-256: `FB:70:A3:F3:FE:DF:FF:A9:4B:65:15:C1:79:5F:E7:9F:18:AD:8D:5F:93:13:BE:99:B6:D8:8D:CC:21:C2:06:56`
- **Back up both files to two safe places (a password manager and an offline drive).** If the keystore is lost, no update can be
  installed over the existing app; everyone would have to uninstall and reinstall.
- Never commit them (`.gitignore` blocks `*.jks`, `*.keystore`, `keystore.properties`).

## Firebase

Phone reminders are built in only when `native/app/google-services.json` exists on the build PC. See `docs/FIREBASE.md`.
