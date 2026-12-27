// Day and night, side by side: every signed-in screen in both looks on a phone, with a contrast check of what is actually drawn.
// The token tests (app/lib/theme-tokens.test.ts, scan-tokens.test.ts) prove the palette; this proves the screens use it.
//
// Against a running preview pair (see the top of renovation-check.mjs):
//   node scripts/look-shots.mjs [--web=http://localhost:3100] [--out=<dir>] [--route=/quit ...] [--strict]
//
// For each route and each look it saves <out>/<look>/<route>.png (full page) and <out>/<look>/<route>-loading.png (the first
// paint), and measures every visible text run against the colour actually behind it. A run below 4.5:1 (3:1 for large text) is a
// finding; text over a picture or gradient is measured against the darkest and lightest stop it sits on and the worse one counts.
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
const PICKED = process.argv.filter((a) => a.startsWith("--route=")).map((a) => a.slice(8));

// The inside screens people use daily, then the setup and record screens.
const ROUTES = PICKED.length ? PICKED : [
  "/dashboard", "/insights", "/companion", "/spaces", "/profile", "/settings", "/quit", "/calm", "/mind", "/family", "/cycle",
  "/body", "/labs", "/care", "/fitness", "/orbit", "/wrapped", "/sleep", "/mood", "/hydration", "/onboarding", "/privacy-choices",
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
      const img = s.backgroundImage && s.backgroundImage !== "none" ? stops(s.backgroundImage) : [];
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
    if (worst < need) out.push({ text: text.slice(0, 60), ratio: Math.round(worst * 100) / 100, need, color: s.color, tag: el.tagName.toLowerCase(), cls: String(el.className || "").slice(0, 60) });
  }
  return { bodyBg: getComputedStyle(document.body).backgroundColor, htmlLook: document.documentElement.dataset.appearance, low: out };
}

const browser = await chromium.launch(process.env.BUBBLES_CHROMIUM ? { executablePath: process.env.BUBBLES_CHROMIUM } : {});
rmSync(OUT, { recursive: true, force: true });
const report = [];
for (const look of LOOKS) {
  const context = await browser.newContext({ ...devices["Pixel 7"], colorScheme: look === "light" ? "light" : "dark" });
  await context.addInitScript((value) => { try { localStorage.setItem("bubbles.appearance", value); } catch {} }, look);
  const dir = join(OUT, look);
  mkdirSync(dir, { recursive: true });
  for (const route of ROUTES) {
    const page = await context.newPage();
    const entry = { route, look, finalUrl: "", low: [], error: "" };
    try {
      await page.goto(WEB + route, { waitUntil: "commit", timeout: 90000 });
      await page.waitForTimeout(250);
      await page.screenshot({ path: join(dir, `${slug(route)}-loading.png`) }).catch(() => undefined);
      await page.waitForLoadState("networkidle", { timeout: 25000 }).catch(() => undefined);
      await page.waitForTimeout(800);
      entry.finalUrl = page.url().replace(WEB, "");
      await page.screenshot({ path: join(dir, `${slug(route)}.png`), fullPage: true });
      Object.assign(entry, await page.evaluate(measure));
    } catch (error) {
      entry.error = String(error.message).split("\n")[0];
    }
    report.push(entry);
    await page.close();
  }
  await context.close();
}
await browser.close();

const failing = report.filter((r) => r.error || r.low.length);
writeFileSync(join(OUT, "report.json"), JSON.stringify(report, null, 2));
const lines = ["# Look shots", "", `${report.length} screens, ${failing.length} with findings.`, ""];
for (const r of report) {
  lines.push(`## ${r.look} ${r.route}${r.finalUrl && r.finalUrl !== r.route ? ` (ended at ${r.finalUrl})` : ""}`);
  if (r.error) lines.push(`- did not load: ${r.error}`);
  for (const l of r.low.slice(0, 25)) lines.push(`- ${l.ratio}:1 (needs ${l.need}) <${l.tag} class="${l.cls}"> "${l.text}"`);
  if (r.low.length > 25) lines.push(`- and ${r.low.length - 25} more`);
  if (!r.error && !r.low.length) lines.push("- ok");
  lines.push("");
}
writeFileSync(join(OUT, "report.md"), lines.join("\n"));
console.log(lines.slice(0, 3).join("\n"));
if (STRICT && failing.length) process.exit(1);
