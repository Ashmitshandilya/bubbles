// Builds, signs, checks and publishes the Bubbles Android app (this Kotlin app) on the website's download page.
//
//   cd native
//   node publish.mjs              # build, check, copy to frontend/public/android/ and rewrite latest.json
//   node publish.mjs --no-publish # build and check only (for trying the signed APK on a phone first)
//
// Needs JDK 21, the Android SDK and the release key file (~/.bubbles-signing/keystore.properties or BUBBLES_SIGNING_PROPERTIES).
// The public build values (Supabase address and publishable key) are read from frontend/.env.local, the file the website uses.
// Overrides: BUBBLES_API_URL (default: the live backend), JAVA_HOME, ANDROID_HOME.
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { copyFileSync, existsSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join, resolve } from "node:path";

const here = resolve(import.meta.dirname);
const frontend = join(here, "..", "frontend");
const builtApk = join(here, "app", "build", "outputs", "apk", "release", "app-release.apk");
const publicApk = join(frontend, "public", "android", "bubbles.apk");
const manifestPath = join(frontend, "public", "android", "latest.json");
const publish = !process.argv.includes("--no-publish");
const API_URL = (process.env.BUBBLES_API_URL || "https://bubbles-dk3v.onrender.com").replace(/\/$/, "");
const APP_ID = "in.heybubbles.app";
const ANDROID_NAMES = { 24: "7.0", 25: "7.1", 26: "8.0", 27: "8.1", 28: "9", 29: "10", 30: "11", 31: "12" };

function fail(message) {
  console.error(`\n✖ ${message}`);
  process.exit(1);
}

function run(command, args, options = {}) {
  console.log(`\n▶ ${command} ${args.join(" ")}`);
  const result = spawnSync(command, args, { stdio: options.capture ? "pipe" : "inherit", shell: true, encoding: "utf8", ...options });
  if (result.status !== 0) fail(`${command} failed${options.capture ? `:\n${result.stdout}\n${result.stderr}` : ""}`);
  return result.stdout ?? "";
}

/** KEY=VALUE pairs from env files (an earlier file wins). */
function readEnv(dir, files) {
  const env = {};
  for (const name of files) {
    const path = join(dir, name);
    if (!existsSync(path)) continue;
    for (const line of readFileSync(path, "utf8").split(/\r?\n/)) {
      const match = line.match(/^\s*(?:export\s+)?([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)\s*$/);
      if (match && !(match[1] in env)) env[match[1]] = match[2].replace(/^(['"])(.*)\1$/, "$2");
    }
  }
  return env;
}

// ---- toolchain -------------------------------------------------------------------------------------------------
const javaHome = process.env.JAVA_HOME || join(homedir(), ".bubbles-toolchain", "jdk21");
const androidHome = process.env.ANDROID_HOME || process.env.ANDROID_SDK_ROOT || join(process.env.LOCALAPPDATA || "", "Android", "Sdk");
if (!existsSync(join(javaHome, "bin"))) fail(`No JDK at ${javaHome}. Install JDK 21 or set JAVA_HOME.`);
if (!existsSync(join(androidHome, "platforms"))) fail(`No Android SDK at ${androidHome}. Install it or set ANDROID_HOME.`);
const buildToolsDir = join(androidHome, "build-tools");
const buildTools = readdirSync(buildToolsDir).sort((a, b) => a.localeCompare(b, undefined, { numeric: true })).at(-1);
const tool = (name) => join(buildToolsDir, buildTools, process.platform === "win32" ? (name === "apksigner" ? "apksigner.bat" : `${name}.exe`) : name);
const toolEnv = { ...process.env, JAVA_HOME: javaHome, ANDROID_HOME: androidHome };
const signing = process.env.BUBBLES_SIGNING_PROPERTIES || join(homedir(), ".bubbles-signing", "keystore.properties");
if (!existsSync(signing)) fail(`No release key file at ${signing}. Without it the APK cannot update the one people have installed.`);

// ---- public build values -----------------------------------------------------------------------------------------
const env = { ...readEnv(frontend, [".env.production.local", ".env.local", ".env.production", ".env"]), ...process.env };
const supabaseUrl = env.NEXT_PUBLIC_SUPABASE_URL || "";
const supabaseKey = env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY || "";
if (!/^https:\/\/[a-z0-9-]+\.supabase\.co\/?$/.test(supabaseUrl)) fail("NEXT_PUBLIC_SUPABASE_URL (frontend/.env.local) must be the https URL of the production Supabase project.");
if (!supabaseKey) fail("NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY is not set in frontend/.env.local.");
if (/^sb_secret_/.test(supabaseKey) || /service_role/.test(Buffer.from(supabaseKey.split(".")[1] || "", "base64url").toString())) {
  fail("The Supabase key is a secret/service-role key. Only the publishable key may ship in an app.");
}
if (!API_URL.startsWith("https://")) fail(`The API URL must be https (got ${API_URL}).`);
const services = join(here, "app", "google-services.json");
if (existsSync(services) && /"private_key"|BEGIN PRIVATE KEY/.test(readFileSync(services, "utf8"))) {
  fail("native/app/google-services.json is a service-account key, a server secret. Download the Android config file instead.");
}
console.log(`API:      ${API_URL}\nSupabase: ${supabaseUrl}\nFirebase: ${existsSync(services) ? "on (phone reminders built in)" : "off (no native/app/google-services.json)"}`);

// ---- build ---------------------------------------------------------------------------------------------------------
rmSync(builtApk, { force: true });
// The lab reader inside the app is bundled from the website's own code, so the website's packages have to be installed.
run("npm", ["ci"], { cwd: frontend });
const gradlew = `"${join(here, process.platform === "win32" ? "gradlew.bat" : "gradlew")}"`;
run(gradlew, ["testDebugUnitTest", "assembleRelease", "--no-daemon", `-PBUBBLES_API_URL=${API_URL}`, `-PBUBBLES_SUPABASE_URL=${supabaseUrl}`, `-PBUBBLES_SUPABASE_KEY=${supabaseKey}`], { cwd: here, env: toolEnv });
if (!existsSync(builtApk)) fail("Gradle did not produce app-release.apk.");

// ---- checks --------------------------------------------------------------------------------------------------------
const certs = run(`"${tool("apksigner")}"`, ["verify", "--verbose", "--print-certs", `"${builtApk}"`], { env: toolEnv, capture: true });
if (!/Verified using v2 scheme \(APK Signature Scheme v2\): true/.test(certs)) fail(`The APK is not v2-signed:\n${certs}`);
const certSha = certs.match(/Signer #1 certificate SHA-256 digest: ([0-9a-f]+)/)?.[1];
if (!certSha) fail(`Could not read the signing certificate:\n${certs}`);
const signingCertSha256 = certSha.toUpperCase().match(/../g).join(":");
const badging = run(`"${tool("aapt2")}"`, ["dump", "badging", `"${builtApk}"`], { capture: true });
const packageName = badging.match(/package: name='([^']+)'/)?.[1];
const versionCode = Number(badging.match(/versionCode='(\d+)'/)?.[1]);
const versionName = badging.match(/versionName='([^']+)'/)?.[1];
const minSdk = Number(badging.match(/minSdkVersion:'(\d+)'/)?.[1]);
const targetSdk = Number(badging.match(/targetSdkVersion:'(\d+)'/)?.[1]);
if (packageName !== APP_ID) fail(`The package is ${packageName}, expected ${APP_ID}.`);
if (/application-debuggable/.test(badging)) fail("The release APK is debuggable.");

const previous = existsSync(manifestPath) ? JSON.parse(readFileSync(manifestPath, "utf8")) : { published: false };
if (previous.published) {
  // Android only installs an update signed by the same key with a higher versionCode.
  if (previous.signingCertSha256 !== signingCertSha256) fail(`The signing key changed (${previous.signingCertSha256} -> ${signingCertSha256}); installed apps could not update.`);
  if (versionCode <= previous.versionCode) fail(`versionCode ${versionCode} must be higher than the published ${previous.versionCode} (native/app/build.gradle.kts).`);
}

if (!publish) {
  console.log(`\n✔ Checked ${packageName} ${versionName} (${versionCode}), signed by ${signingCertSha256}\n  ${builtApk}\n  Not published (--no-publish).`);
  process.exit(0);
}

// ---- publish on the website ----------------------------------------------------------------------------------------
copyFileSync(builtApk, publicApk);
const bytes = readFileSync(publicApk);
const today = new Date();
const release = {
  published: true,
  appName: "Bubbles",
  applicationId: packageName,
  versionName,
  versionCode,
  releaseDate: `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, "0")}-${String(today.getDate()).padStart(2, "0")}`,
  minSdk,
  minAndroid: ANDROID_NAMES[minSdk] || `API ${minSdk}`,
  targetSdk,
  file: "/android/bubbles.apk",
  sizeBytes: statSync(publicApk).size,
  sha256: createHash("sha256").update(bytes).digest("hex"),
  signingCertSha256,
};
writeFileSync(manifestPath, `${JSON.stringify(release, null, 2)}\n`);
console.log(`\n✔ Bubbles ${versionName} (${versionCode}) -> frontend/public/android/bubbles.apk`);
console.log(`  ${(release.sizeBytes / 1048576).toFixed(1)} MB, SHA-256 ${release.sha256}`);
console.log("  Commit frontend/public/android/ and push to main: the website then serves it at https://heybubbles.in/android");
