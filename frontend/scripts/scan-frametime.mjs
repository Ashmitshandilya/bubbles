// Night Scan frame-time check (plan 3.9: "each piece on its own, in both themes, with a frame-time check on a 4x CPU slowdown").
// Needs the gallery, so start the dev server with the preview flag first:
//   NEXT_PUBLIC_UI_PREVIEW=1 NEXT_PUBLIC_API_URL=http://127.0.0.1:8001 npx next dev -p 3100
//   node scripts/scan-frametime.mjs [http://localhost:3100] [--throttle=4] [--budget=50]
// For each theme and each piece it moves the pointer, runs the piece's motion and records frame intervals. Fails when a piece's
// p95 frame interval is over the budget (ms, default 50, i.e. no worse than 20 fps at the 95th percentile on a 4x slower CPU).
// BUBBLES_CHROMIUM=<binary> for a Chromium outside Playwright's own install. Headless Chromium paints in software: read the numbers with that in mind.
import { chromium } from "playwright";

const url = (process.argv.find((a) => a.startsWith("http")) || "http://localhost:3100") + "/dev/scan";
const arg = (name, fallback) => Number((process.argv.find((a) => a.startsWith(`--${name}=`)) || `=${fallback}`).split("=")[1]);
const throttle = arg("throttle", 4);
const budget = arg("budget", 50);

const stats = (xs) => {
  const s = [...xs].sort((a, b) => a - b);
  const at = (q) => s[Math.min(s.length - 1, Math.floor(q * s.length))];
  return { frames: s.length, median: +at(0.5).toFixed(1), p95: +at(0.95).toFixed(1), max: +s[s.length - 1].toFixed(1) };
};

/** Records rAF intervals for `ms` while `during` runs. */
async function measure(page, ms, during) {
  await page.evaluate(() => {
    window.__frames = [];
    let last = performance.now();
    const tick = (t) => {
      window.__frames.push(t - last);
      last = t;
      window.__raf = requestAnimationFrame(tick);
    };
    window.__raf = requestAnimationFrame(tick);
  });
  await during();
  await page.waitForTimeout(ms);
  const frames = await page.evaluate(() => {
    cancelAnimationFrame(window.__raf);
    return window.__frames.slice(2);
  });
  return stats(frames);
}

const browser = await chromium.launch({ executablePath: process.env.BUBBLES_CHROMIUM || undefined, args: ["--no-sandbox"] });
const report = [];
for (const side of ["dark", "light"]) {
  const context = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  const page = await context.newPage();
  const cdp = await context.newCDPSession(page);
  await cdp.send("Emulation.setCPUThrottlingRate", { rate: throttle });
  await page.goto(url, { waitUntil: "networkidle" });
  await page.waitForTimeout(2500);
  const root = page.locator(`[data-theme="${side === "dark" ? "scan" : "scan-day"}"]`).first();
  const pieces = {
    "at rest (aurora ground)": () => Promise.resolve(),
    "cursor and halo": async () => {
      for (let i = 0; i < 40; i++) await page.mouse.move(100 + i * 12, 200 + Math.sin(i / 3) * 60);
    },
    "scan sweep": async () => {
      await root.getByRole("button", { name: "Replay sweep" }).click();
    },
    "chart scrub": async () => {
      const box = await root.locator("svg[role=group]").first().boundingBox();
      for (let i = 0; i < 60; i++) await page.mouse.move(box.x + (box.width * i) / 60, box.y + box.height / 2);
    },
    "milestone bubbles": async () => {
      await root.getByRole("button", { name: "Show the milestone" }).click();
    },
    "sheet": async () => {
      await root.getByRole("button", { name: "Open sheet" }).click();
    },
  };
  for (const [piece, step] of Object.entries(pieces)) {
    const result = await measure(page, 2200, step);
    report.push({ theme: side, piece, ...result, ok: result.p95 <= budget });
    if (piece === "sheet") await page.keyboard.press("Escape");
  }
  await context.close();
}
await browser.close();
console.table(report);
const failed = report.filter((r) => !r.ok);
if (failed.length) {
  console.error(`scan-frametime: ${failed.length} piece(s) over the ${budget} ms p95 budget at ${throttle}x`);
  process.exit(1);
}
console.log(`scan-frametime: every piece within ${budget} ms p95 at ${throttle}x CPU slowdown`);
