// Day and night, side by side: every signed-in screen in both looks on a phone and on a desktop, with a contrast check of what is drawn.
// The token tests (app/lib/theme-tokens.test.ts, scan-tokens.test.ts) prove the palette; this proves the screens use it.
//
// Against a running preview pair (see the top of renovation-check.mjs):
//   node scripts/look-shots.mjs [--web=http://localhost:3100] [--out=<dir>] [--route=/quit ...] [--strict]
//
// For each route and each look it saves <out>/<look>/<route>.jpg (full page) and <out>/<look>/<route>-loading.jpg (the first
// paint) on a 390 phone, <out>/<look>-tablet/ at 768, <out>/<look>-desktop/ (the landing page too) at 1440 and <out>/<look>-crossed/ on a phone set the other way, and measures every visible text run against the colour actually behind it. A run below 4.5:1 (3:1 for large text) is a
// finding; text over a picture or gradient is measured against the darkest and lightest stop it sits on and the worse one counts.
// Then one flow on Today in the day look (--no-flow skips it): log a mood, Undo it, and check that the tile, the last 7 days and every log
// button agree at each step, without a reload.
// report.json and report.md list the findings. --strict exits 1 on any finding (CI). Browser: BUBBLES_CHROMIUM as in renovation-check.
import { chromium, devices } from "playwright";
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const flag = (name, fallback) => process.argv.find((a) => a.startsWith(`--${name}=`))?.slice(name.length + 3) ?? fallback;
const WEB = flag("web", "http://localhost:3100").replace(/\/$/, "");
const OUT = flag("out", join(root, ".look-shots"));
const STRICT = process.argv.includes("--strict");
const FLOW = !process.argv.includes("--no-flow");
const PICKED = process.argv.filter((a) => a.startsWith("--route=")).map((a) => a.slice(8));

// The inside screens people use daily, then the setup and record screens.
const ROUTES = PICKED.length ? PICKED : [
  "/dashboard", "/insights", "/companion", "/spaces", "/profile", "/settings", "/quit", "/calm", "/mind", "/family", "/cycle",
  "/body", "/labs", "/care", "/fitness", "/orbit", "/wrapped", "/year", "/sleep", "/mood", "/hydration", "/onboarding", "/privacy-choices",
];
const LOOKS = ["light", "dark"];
const slug = (s) => s.replace(/^\//, "").replace(/[^a-z0-9]+/gi, "-") || "home";

// Runs in the page. Walks every text node that is visible, finds the nearest painted background behind it and works out contrast.
function measure() {
  const parse = (c) => {
    const m = c && c.match(/rgba?\(([^)]+)\)/);
    if (!m) return null;
    const p = m[1].split(/[ ,/]+/).filter(Boolean).map(Number);
    return { r: p[0], g: p[1], b: p[2], a: p.length > 3 ? p[3] : 1 };
  };
  const lum = ({ r, g, b }) => {
    const f = (v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; };
    return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b);
  };
  const ratio = (a, b) => { const x = lum(a), y = lum(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); };
  const over = (top, under) => ({ r: top.r * top.a + under.r * (1 - top.a), g: top.g * top.a + under.g * (1 - top.a), b: top.b * top.a + under.b * (1 - top.a), a: 1 });
  const stops = (img) => (img.match(/rgba?\([^)]+\)/g) || []).map(parse).filter(Boolean);
  // The colours behind an element, nearest first, until an opaque layer. A gradient layer contributes each of its stops.
  const behind = (el) => {
    const layers = [];
    for (let n = el; n && n.nodeType === 1; n = n.parentElement) {
      const s = getComputedStyle(n);
      // A picture or gradient counts only when it covers the box: corner marks, hairlines and dots (a sized, unrepeated layer) do not.
      const covers = /^(auto|cover)( auto)?$/.test(s.backgroundSize) || /^100%( 100%)?$/.test(s.backgroundSize);
      const img = covers && s.backgroundImage && s.backgroundImage !== "none" ? stops(s.backgroundImage) : [];
      const bg = parse(s.backgroundColor);
      if (img.length) layers.push({ options: img });
      if (bg && bg.a > 0) { layers.push({ options: [bg] }); if (bg.a >= 0.99 && !img.length) break; }
    }
    // The page itself: html, then the browser's white.
    let bases = [{ r: 255, g: 255, b: 255, a: 1 }];
    for (let i = layers.length - 1; i >= 0; i--) {
      const next = [];
      for (const o of layers[i].options) for (const b of bases) next.push(over(o, b));
      bases = next.slice(0, 16);
    }
    return bases;
  };
  const out = [];
  const seen = new Set();
  const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  for (let t = walker.nextNode(); t; t = walker.nextNode()) {
    const text = t.textContent.replace(/\s+/g, " ").trim();
    if (text.length < 2) continue;
    const el = t.parentElement;
    if (!el || seen.has(el)) continue;
    seen.add(el);
    if (el.closest("[aria-hidden=true], svg, script, style, noscript, [hidden], .sr-only")) continue;
    const s = getComputedStyle(el);
    if (s.visibility !== "visible" || Number(s.opacity) < 0.1 || s.display === "none") continue;
    const rect = el.getBoundingClientRect();
    if (rect.width < 2 || rect.height < 2) continue;
    // Clipped visually-hidden text (1px boxes) is for screen readers only.
    if (s.clipPath && s.clipPath.includes("inset(50%")) continue;
    const fg = parse(s.color);
    if (!fg) continue;
    const bases = behind(el);
    let worst = Infinity;
    for (const b of bases) worst = Math.min(worst, ratio(over(fg, b), b));
    const size = parseFloat(s.fontSize);
    const bold = Number(s.fontWeight) >= 700;
    const large = size >= 24 || (bold && size >= 18.66);
    const need = large ? 3 : 4.5;
    if (worst < need) {
      el.setAttribute("data-look-low", String(out.length));
      out.push({ text: text.slice(0, 60), ratio: Math.round(worst * 100) / 100, need, color: s.color, tag: el.tagName.toLowerCase(), cls: String(el.className || "").slice(0, 60) });
    }
  }
  return { heading: (document.querySelector("h1")?.textContent || "").trim().slice(0, 60), texts: seen.size, bodyBg: getComputedStyle(document.body).backgroundColor, htmlLook: document.documentElement.dataset.appearance, low: out };
}


// Log a mood on Today, then Undo it. Each step is read twice: at once (what the person sees on tapping) and once the page settles.
async function moodFlow(context, dir) {
  const page = await context.newPage();
  const steps = [];
  const tile = page.locator('.checkin-tile[data-kind="mood"] .checkin-value');
  const read = async (label) => {
    const value = (await tile.innerText().catch(() => "?")).trim();
    const disabled = await page.locator(".checkin button:disabled").count();
    steps.push({ step: label, mood: value, disabledButtons: disabled });
  };
  try {
    await page.goto(WEB + "/dashboard", { waitUntil: "load", timeout: 90000 });
    await page.waitForLoadState("networkidle", { timeout: 25000 }).catch(() => undefined);
    await read("before");
    await page.locator('.checkin-tile[data-kind="mood"]').click();
    await page.getByRole("button", { name: "Good", exact: true }).click();
    await page.waitForTimeout(150);
    await read("just after logging Good");
    await page.locator(".checkin-note").getByText(/mood/i).waitFor({ timeout: 20000 }).catch(() => undefined);
    await page.waitForLoadState("networkidle", { timeout: 25000 }).catch(() => undefined);
    await read("logged, settled");
    await page.screenshot({ path: join(dir, "flow-mood-logged.jpg"), fullPage: true, quality: 55 });
    const undo = page.locator(".checkin-note").getByRole("button", { name: "Undo" });
    if (await undo.count()) {
      await undo.click();
      await page.waitForTimeout(150);
      await read("just after Undo");
      await page.locator(".checkin-note").getByText("Removed.").waitFor({ timeout: 20000 }).catch(() => undefined);
      await page.waitForLoadState("networkidle", { timeout: 25000 }).catch(() => undefined);
      await page.waitForTimeout(500);
      await read("undone, settled");
      await page.screenshot({ path: join(dir, "flow-mood-undone.jpg"), fullPage: true, quality: 55 });
    } else steps.push({ step: "Undo", mood: "no Undo button was offered", disabledButtons: 0 });
    // Meals log in a tap too: the tile's count goes up at once.
    const meals = page.locator('.checkin-tile[data-kind="nutrition"] .checkin-value');
    const mealsBefore = (await meals.innerText().catch(() => "?")).trim();
    await page.locator('.checkin-tile[data-kind="nutrition"]').click();
    await page.getByRole("button", { name: "Usual", exact: true }).click();
    await page.waitForTimeout(150);
    await page.locator(".checkin-note").getByText(/Saved|Locked in/).waitFor({ timeout: 20000 }).catch(() => undefined);
    steps.push({ step: `meal logged (meals tile was "${mealsBefore}")`, mood: (await meals.innerText().catch(() => "?")).trim(), disabledButtons: await page.locator(".checkin button:disabled").count() });
    await page.screenshot({ path: join(dir, "flow-meal-logged.jpg"), fullPage: false, quality: 55 });
    // One sentence, many logs: the chips come back on Today, and the ring and tiles follow.
    const ringBefore = (await page.locator(".day-ring-count").innerText().catch(() => "?")).trim();
    await page.getByLabel("Tell Bubbles about your day, in one sentence").fill("drank 500 ml of water and walked 20 minutes");
    await page.getByRole("button", { name: "Send", exact: true }).click();
    await page.locator(".quick-add-chip, .quick-add-line, .quick-add-careful").first().waitFor({ timeout: 60000 }).catch(() => undefined);
    await page.waitForLoadState("networkidle", { timeout: 25000 }).catch(() => undefined);
    const chips = await page.locator(".quick-add-chip").allInnerTexts().catch(() => []);
    const said = (await page.locator(".quick-add-line, .quick-add-careful").first().innerText().catch(() => "")).replace(/\s+/g, " ").trim();
    steps.push({ step: `one sentence (ring was "${ringBefore}")`, mood: `${chips.length} chips: ${chips.map((c) => c.replace(/\s+/g, " ").trim()).join(" | ") || "none"}; reply "${said}"; ring now "${(await page.locator(".day-ring-count").innerText().catch(() => "?")).trim()}"`, disabledButtons: await page.locator(".checkin button:disabled").count() });
    await page.screenshot({ path: join(dir, "flow-one-sentence.jpg"), fullPage: false, quality: 55 });
  } catch (error) {
    steps.push({ step: "error", mood: String(error.message).split("\n")[0], disabledButtons: 0 });
  }
  await page.close();
  const at = (label) => steps.find((s) => s.step === label);
  const low = [];
  const before = at("before")?.mood;
  if (at("just after logging Good") && at("just after logging Good").mood !== "Good") low.push(`the tile said "${at("just after logging Good").mood}" right after the tap`);
  if (at("logged, settled") && at("logged, settled").mood !== "Good") low.push(`the tile said "${at("logged, settled").mood}" once saved`);
  const undone = at("undone, settled");
  if (undone && undone.mood !== before) low.push(`after Undo the tile said "${undone.mood}", before it said "${before}"`);
  if (undone && undone.disabledButtons) low.push(`after Undo ${undone.disabledButtons} log buttons stayed disabled`);
  if (at("error")) low.push(`the flow stopped: ${at("error").mood}`);
  if (at("Undo")) low.push("no Undo was offered after the save");
  const meal = steps.find((s) => s.step.startsWith("meal logged"));
  if (meal && !/meal/.test(meal.mood)) low.push(`after a one-tap meal the meals tile said "${meal.mood}"`);
  const sentence = steps.find((s) => s.step.startsWith("one sentence"));
  // No chips with a reply is right when saving from chat is off (the preview account): the reply says so. Only silence is a finding.
  if (sentence && /^0 chips/.test(sentence.mood) && /reply ""/.test(sentence.mood)) low.push(`one sentence gave no chips and no reply: ${sentence.mood}`);
  return { route: "flow: log a mood, Undo, a meal, one sentence", look: "light", finalUrl: "", steps, low: low.map((text) => ({ text, ratio: 0, need: 0, tag: "flow", cls: "" })), error: "" };
}

// A finding from the colour layers is checked against the real pixels: the most common colour in a picture of the text's own box is what
// it stands on. Gradient borders, glows and pictures that the layer walk cannot place stop being findings when the pixels read fine.
async function confirmLow(page, low) {
  const kept = [];
  for (const [i, finding] of low.entries()) {
    // In the middle of the window, so a bar fixed to the bottom (the privacy notice) is not what gets read as the background.
    const el = page.locator(`[data-look-low="${i}"]`).first();
    await el.evaluate((node) => node.scrollIntoView({ block: "center" })).catch(() => undefined);
    const shot = await el.screenshot({ timeout: 5000 }).catch(() => null);
    const ratio = shot && await page.evaluate(async ({ data, color }) => {
      const img = new Image();
      img.src = `data:image/png;base64,${data}`;
      await img.decode();
      const canvas = document.createElement("canvas");
      canvas.width = img.width; canvas.height = img.height;
      const g = canvas.getContext("2d");
      g.drawImage(img, 0, 0);
      const px = g.getImageData(0, 0, canvas.width, canvas.height).data;
      const count = new Map();
      for (let k = 0; k < px.length; k += 4) {
        const key = ((px[k] >> 2) << 12) | ((px[k + 1] >> 2) << 6) | (px[k + 2] >> 2);
        count.set(key, (count.get(key) || 0) + 1);
      }
      const key = [...count.entries()].sort((a, b) => b[1] - a[1])[0][0];
      const bg = { r: ((key >> 12) & 63) * 4 + 2, g: ((key >> 6) & 63) * 4 + 2, b: (key & 63) * 4 + 2 };
      const p = color.match(/[\d.]+/g).map(Number);
      const lum = ({ r, g: gg, b }) => {
        const f = (v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; };
        return 0.2126 * f(r) + 0.7152 * f(gg) + 0.0722 * f(b);
      };
      const a = p.length > 3 ? p[3] : 1;
      const fg = { r: p[0] * a + bg.r * (1 - a), g: p[1] * a + bg.g * (1 - a), b: p[2] * a + bg.b * (1 - a) };
      const x = lum(fg), y = lum(bg);
      return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
    }, { data: shot.toString("base64"), color: finding.color }).catch(() => null);
    if (typeof ratio !== "number") kept.push(finding);
    else if (ratio < finding.need) kept.push({ ...finding, ratio: Math.round(ratio * 100) / 100 });
  }
  return kept;
}

// What the page stands on: the average luminance of a thin strip at the left edge, halfway down the window, where cards never reach.
// The day look must stand on its light ground on every device whatever the device's own dark setting, and night on its dark one.
async function groundLight(page) {
  const vp = page.viewportSize();
  if (!vp) return null;
  const shot = await page.screenshot({ clip: { x: 0, y: Math.round(vp.height / 2), width: 3, height: 60 } }).catch(() => null);
  if (!shot) return null;
  return page.evaluate(async (data) => {
    const img = new Image();
    img.src = `data:image/png;base64,${data}`;
    await img.decode();
    const c = document.createElement("canvas");
    c.width = img.width; c.height = img.height;
    const g = c.getContext("2d");
    g.drawImage(img, 0, 0);
    const px = g.getImageData(0, 0, c.width, c.height).data;
    const f = (v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; };
    let total = 0;
    for (let k = 0; k < px.length; k += 4) total += 0.2126 * f(px[k]) + 0.7152 * f(px[k + 1]) + 0.0722 * f(px[k + 2]);
    return Math.round((total / (px.length / 4)) * 100) / 100;
  }, shot.toString("base64")).catch(() => null);
}

// One screen: the first paint (phone only), then the settled full page, its text measured and each low reading confirmed in pixels.
async function shoot(context, dir, route, device, look) {
  const page = await context.newPage();
  const entry = { route, look, device, finalUrl: "", low: [], error: "" };
  try {
    // The landing is a scroll story: drawn and measured in its still form (what reduced motion shows), so every chapter is on the page
    // at once with its own background instead of one frame of the animation behind text from another.
    if (route === "/") await page.emulateMedia({ reducedMotion: "reduce" });
    await page.goto(WEB + route, { waitUntil: "commit", timeout: 90000 });
    await page.waitForTimeout(250);
    if (device === "phone") await page.screenshot({ path: join(dir, `${slug(route)}-loading.jpg`), quality: 55 }).catch(() => undefined);
    await page.waitForLoadState("networkidle", { timeout: 25000 }).catch(() => undefined);
    await page.waitForTimeout(800);
    entry.finalUrl = page.url().replace(WEB, "");
    // Cards below the fold skip drawing (content-visibility: auto) until they are scrolled to, so a full-page picture would show them empty:
    // draw everything for the picture and the measuring.
    await page.addStyleTag({ content: "* { content-visibility: visible !important; }" }).catch(() => undefined);
    await page.screenshot({ path: join(dir, `${slug(route)}.jpg`), fullPage: true, quality: 55 });
    Object.assign(entry, await page.evaluate(measure));
    entry.low = await confirmLow(page, entry.low);
    entry.ground = await groundLight(page);
    const dayLook = look === "light";
    // The landing is a scroll story with its own skies (a dusk chapter by day), so only the app's screens are held to the ground.
    if (route !== "/" && entry.ground !== null && (dayLook ? entry.ground < 0.6 : entry.ground > 0.3)) {
      entry.low.push({ text: `the page ground at the window's edge is ${dayLook ? "dark" : "light"} (luminance ${entry.ground}) in the ${dayLook ? "day" : "night"} look`, ratio: 0, need: 0, tag: "ground", cls: "" });
    }
  } catch (error) {
    entry.error = String(error.message).split("\n")[0];
  }
  await page.close();
  return entry;
}

// A 390-wide phone first (with the first-paint shots and the Today flow), then a 768 tablet and a 1440 laptop: the three widths every
// change is checked at. Then the crossed phone: the look picked in Settings against the device's own opposite setting (Muse's phone
// was dark while Bubbles was set to Day).
const PHONE = { ...devices["Pixel 7"], viewport: { width: 390, height: 844 }, screen: { width: 390, height: 844 } };
const MAIN = ["/dashboard", "/insights", "/companion", "/spaces", "/profile", "/settings", "/orbit", "/wrapped", "/year", "/cycle", "/mind"];
const DEVICES = [
  { name: "phone", options: PHONE, routes: ROUTES },
  { name: "tablet", options: { viewport: { width: 768, height: 1024 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true }, routes: PICKED.length ? PICKED : MAIN },
  { name: "desktop", options: { viewport: { width: 1440, height: 900 } }, routes: PICKED.length ? PICKED : ["/", ...ROUTES] },
  { name: "crossed", options: PHONE, routes: PICKED.length ? PICKED : MAIN, crossed: true },
];
const browser = await chromium.launch(process.env.BUBBLES_CHROMIUM ? { executablePath: process.env.BUBBLES_CHROMIUM } : {});
rmSync(OUT, { recursive: true, force: true });
const report = [];
for (const device of DEVICES) {
  for (const look of LOOKS) {
    const deviceDark = device.crossed ? look === "light" : look === "dark";
    const context = await browser.newContext({ ...device.options, colorScheme: deviceDark ? "dark" : "light" });
    await context.addInitScript((value) => { try { localStorage.setItem("bubbles.appearance", value); } catch {} }, look);
    const dir = join(OUT, device.name === "phone" ? look : `${look}-${device.name}`);
    mkdirSync(dir, { recursive: true });
    for (const route of device.routes) report.push(await shoot(context, dir, route, device.name, look));
    if (FLOW && look === "light" && device.name === "phone") report.push(await moodFlow(context, dir));
    await context.close();
  }
}
await browser.close();

const failing = report.filter((r) => r.error || r.low.length);
writeFileSync(join(OUT, "report.json"), JSON.stringify(report, null, 2));
const lines = ["# Look shots", "", `${report.length} screens, ${failing.length} with findings.`, ""];
for (const r of report) {
  lines.push(`## ${r.look}${r.device && r.device !== "phone" ? ` ${r.device}` : ""} ${r.route}${r.finalUrl && r.finalUrl !== r.route ? ` (ended at ${r.finalUrl})` : ""}`);
  if (r.heading !== undefined) lines.push(`- "${r.heading}", ${r.texts} text runs measured, look ${r.htmlLook}, ground ${r.ground ?? "?"}`);
  if (r.error) lines.push(`- did not load: ${r.error}`);
  for (const s of r.steps ?? []) lines.push(`- ${s.step}: tile "${s.mood}", ${s.disabledButtons} disabled log buttons`);
  for (const l of r.low.slice(0, 25)) lines.push(l.tag === "flow" || l.tag === "ground" ? `- FINDING: ${l.text}` : `- ${l.ratio}:1 (needs ${l.need}) ${l.color} <${l.tag} class="${l.cls}"> "${l.text}"`);
  if (r.low.length > 25) lines.push(`- and ${r.low.length - 25} more`);
  if (!r.error && !r.low.length) lines.push("- ok");
  lines.push("");
}
writeFileSync(join(OUT, "report.md"), lines.join("\n"));
console.log(lines.slice(0, 3).join("\n"));
if (STRICT && failing.length) process.exit(1);
