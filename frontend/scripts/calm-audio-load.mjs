// Phase Z check: the calm sounds cost almost nothing, and nothing makes a sound before a tap (docs/renovation-2/PLAN.md, Phase Z).
// Against the running preview pair (the same two servers as scripts/renovation-check.mjs):
//   node scripts/calm-audio-load.mjs [--web=http://localhost:3100] [--seconds=8] [--limit=3] [--only=pink]
// For each sound it opens /calm, counts the audio systems the page makes (must be 0 until Play is pressed, then exactly 1), plays it for a while and reads the CPU
// time of every browser process (Chrome's own SystemInfo.getProcessInfo, which includes the page's audio render thread). The cost is the extra CPU
// seconds per second over a quiet page, as a share of one core of THIS machine. Chrome's 4x CPU throttle is not used here: it slows only the page's main
// thread, and the way it does so shows up as 84% busy in this measure even on a blank page. Exit code 1 when a sound costs more than --limit percent,
// or when anything starts without a tap.
import { chromium } from "playwright";

const flag = (name, fallback) => {
  const hit = process.argv.find((a) => a.startsWith(`--${name}=`));
  return hit ? hit.slice(name.length + 3) : fallback;
};
const WEB = flag("web", "http://localhost:3100").replace(/\/$/, "");
const SECONDS = Number(flag("seconds", "8"));
const LIMIT = Number(flag("limit", "3"));
const ALL = ["Brown noise", "Pink noise", "Rain", "Sea", "Low drone"];
const only = flag("only", "");
const SOUNDS = only ? ALL.filter((n) => n.toLowerCase().startsWith(only.toLowerCase())) : ALL;

const browser = await chromium.launch({ executablePath: process.env.BUBBLES_CHROMIUM || undefined, args: ["--autoplay-policy=no-user-gesture-required", "--no-sandbox"] });
// Reduced motion keeps the page itself still (no aurora, no bubble), so what is measured is the sound and not the page around it.
const context = await browser.newContext({ viewport: { width: 412, height: 915 }, reducedMotion: "reduce" });
const page = await context.newPage();
await page.addInitScript(() => {
  window.__audio = 0;
  const Real = window.AudioContext;
  window.AudioContext = class extends Real { constructor(...a) { super(...a); window.__audio += 1; } };
});
const browserCdp = await browser.newBrowserCDPSession();

// Every process except the graphics one: the Web Audio render thread lives in the page's own (renderer) process, and the audio service in the browser's.
const cpuSeconds = async () => (await browserCdp.send("SystemInfo.getProcessInfo")).processInfo.filter((p) => p.type !== "GPU").reduce((sum, p) => sum + p.cpuTime, 0);
const failures = [];
const rows = [];

await page.goto(`${WEB}/calm?tool=sounds`, { waitUntil: "networkidle" });
await page.getByRole("button", { name: "Play", exact: true }).waitFor();
const before = await page.evaluate(() => window.__audio);
if (before !== 0) failures.push(`the page made ${before} audio system(s) before any tap`);

await page.waitForTimeout(2000);
let a = await cpuSeconds();
await page.waitForTimeout(SECONDS * 1000);
const quiet = ((await cpuSeconds()) - a) / SECONDS;

for (const name of SOUNDS) {
  await page.goto(`${WEB}/calm?tool=sounds`, { waitUntil: "networkidle" });
  await page.getByRole("button", { name, exact: true }).click();
  if ((await page.evaluate(() => window.__audio)) !== 0) failures.push(`${name}: choosing it made sound before Play`);
  await page.getByRole("button", { name: "Play", exact: true }).click();
  await page.waitForTimeout(2500);
  const started = await page.evaluate(() => window.__audio);
  if (started !== 1) failures.push(`${name}: expected one audio system after Play, found ${started}`);
  a = await cpuSeconds();
  await page.waitForTimeout(SECONDS * 1000);
  const busy = ((await cpuSeconds()) - a) / SECONDS;
  const extra = Math.max(0, busy - quiet) * 100;
  rows.push({ name, extra: Number(extra.toFixed(2)) });
  if (extra > LIMIT) failures.push(`${name}: ${extra.toFixed(2)}% of a core, over the ${LIMIT}% limit`);
  await page.getByRole("button", { name: "Stop", exact: true }).click();
  await page.waitForTimeout(4000);   // the fade-out and the release, so the next sound is not measured against this one's tail
  await page.goto("about:blank");
  await page.waitForTimeout(2000);
}
await browser.close();

console.log(`quiet page: ${(quiet * 100).toFixed(2)}% of a core (not counted)`);
for (const r of rows) console.log(`${r.name.padEnd(12)} +${r.extra}% of a core`);
if (failures.length) {
  console.error(failures.join("\n"));
  process.exit(1);
}
console.log("calm-audio-load: ok");
