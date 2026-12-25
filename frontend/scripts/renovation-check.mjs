// Renovation safety net (docs/renovation-2/PLAN.md, Phase 0). Every later phase runs this before and after, and a PR that breaks a flow
// or adds a console error here is not ready.
//
// It starts nothing itself. Against a running preview pair:
//   BUBBLES_PREVIEW=1 python backend/preview_server.py                                                     (API on :8001, token "preview")
//   NEXT_PUBLIC_UI_PREVIEW=1 NEXT_PUBLIC_API_URL=http://127.0.0.1:8001 npx next dev -p 3100               (web on :3100)
//   node scripts/renovation-check.mjs [--web=http://localhost:3100] [--api=http://127.0.0.1:8001]
//
// What it does, in order:
//   1. Flows (desktop): finish setup, log weight, edit it, remove it, send a chat message, a RED message shows the fixed urgent copy,
//      a Safe Harbor message opens the help sheet, a consent toggle sticks, the app lock locks and unlocks (virtual fingerprint sensor), an invite link is made, opened and stopped, the Android waitlist is joined and left, an evidence page shows its sources and stays out of search, sign out. Setup needs a fresh preview API: on one that has
//      already finished setup the flow is reported as "skipped" and the person is already set up.
//   2. Routes: every route in app/**/page.tsx at 1440x900 and at a Pixel 7. Each one must load, settle (reach network idle) and make no
//      console error, page error, failed request or 4xx/5xx API answer. Screenshots go to .renovation-check/ (ignored by git).
//      Routes with a dynamic segment need a real share token and are listed as skipped.
//   3. A report in .renovation-check/report.json and report.md. Exit code 0 = everything passed, 1 = something failed.
//
// Options: --only=flows|routes, --route=/care (one route, repeatable), --out=<dir>, --settle=<ms> (default 20000).
// A finding that is known and accepted goes in scripts/renovation-check.allow, one per line: `<route-or-flow> <substring>  # reason`.
// Browser: Playwright's own Chromium; set BUBBLES_CHROMIUM to a Chrome or Chromium binary when it is installed somewhere else.
import { chromium, devices } from "playwright";
import { existsSync, mkdirSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from "node:fs";
import { dirname, join, relative, sep } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, "..");
const flag = (name, fallback) => {
  const hit = process.argv.find((a) => a.startsWith(`--${name}=`));
  return hit ? hit.slice(name.length + 3) : fallback;
};
const WEB = flag("web", "http://localhost:3100").replace(/\/$/, "");
const API = flag("api", "http://127.0.0.1:8001").replace(/\/$/, "");
const OUT = flag("out", join(root, ".renovation-check"));
const ONLY = flag("only", "all");
const SETTLE_MS = Number(flag("settle", "20000"));
const ONLY_ROUTES = process.argv.filter((a) => a.startsWith("--route=")).map((a) => a.slice(8));
const AUTH = { Authorization: "Bearer preview", "Content-Type": "application/json" };

// ---- helpers -------------------------------------------------------------------------------------------------------------------
function routesFromApp() {
  const appDir = join(root, "app");
  const found = [];
  const walk = (dir) => {
    for (const name of readdirSync(dir)) {
      const full = join(dir, name);
      if (statSync(full).isDirectory()) walk(full);
      else if (name === "page.tsx") {
        const parts = relative(appDir, dirname(full)).split(sep).filter((p) => p && !/^\(.*\)$/.test(p));
        found.push("/" + parts.join("/"));
      }
    }
  };
  walk(appDir);
  return found.sort();
}

function loadAllow() {
  const file = join(here, "renovation-check.allow");
  if (!existsSync(file)) return [];
  return readFileSync(file, "utf8").split("\n").map((l) => l.replace(/#.*$/, "").trim()).filter(Boolean).map((line) => {
    const space = line.indexOf(" ");
    return { where: line.slice(0, space), text: line.slice(space + 1).trim() };
  });
}
const ALLOW = loadAllow();
const allowed = (where, text) => ALLOW.some((a) => a.where === where && text.includes(a.text));

async function api(path, init = {}) {
  const res = await fetch(API + path, { ...init, headers: { ...AUTH, ...(init.headers || {}) } });
  return { status: res.status, body: await res.json().catch(() => null) };
}

const slug = (s) => (s === "/" ? "home" : s.replace(/^\//, "").replace(/[^a-z0-9]+/gi, "-"));

/** Watches one page and returns the findings so far. Ignores what the browser aborts itself (a navigation cancelling a request). */
function watch(page, where) {
  const findings = [];
  const add = (kind, text) => {
    const line = `${kind}: ${text}`.slice(0, 400);
    if (!allowed(where, line)) findings.push(line);
  };
  page.on("console", (m) => {
    if (m.type() !== "error") return;
    const loc = m.location();
    add("console error", `${m.text()}${loc?.url ? ` (${loc.url})` : ""}`);
  });
  page.on("pageerror", (e) => add("page error", e.message));
  page.on("requestfailed", (r) => {
    const why = r.failure()?.errorText || "failed";
    if (why === "net::ERR_ABORTED") return;
    add("request failed", `${r.method()} ${r.url()} ${why}`);
  });
  page.on("response", (res) => {
    const url = res.url();
    if (res.status() >= 400 && (url.startsWith(API) || url.startsWith(WEB))) add(`HTTP ${res.status()}`, `${res.request().method()} ${url}`);
  });
  return findings;
}

// ---- flows ---------------------------------------------------------------------------------------------------------------------
async function setupFlow(page) {
  const state = await api("/onboarding/state");
  if (state.body?.complete) return "skipped";
  await page.goto(`${WEB}/onboarding`, { waitUntil: "load" });
  for (let i = 0; i < 30 && page.url().includes("/onboarding"); i++) {
    await page.waitForTimeout(700);
    const date = page.locator("input[type=date]:visible");
    if (await date.count() && !(await date.first().inputValue())) await date.first().fill("1999-03-14");
    const text = page.locator("input[type=text]:visible");
    if (await text.count() && !(await text.first().inputValue())) await text.first().fill("Riya");
    const sets = page.locator("fieldset:visible");
    for (let k = 0; k < (await sets.count()); k++) {
      const set = sets.nth(k);
      if ((await set.locator("button[aria-pressed=true]").count()) === 0) await set.locator("button[aria-pressed]").first().click();
    }
    const choices = page.getByRole("button", { name: "Continue", exact: true });   // "Your choices": everything stays off
    if (await choices.count()) { await choices.click(); continue; }
    const extras = page.getByRole("button", { name: "Skip all extras" });
    if (await extras.count()) { await extras.first().click(); await page.waitForTimeout(2500); continue; }
    const next = page.locator("button[type=submit]:visible");
    if (await next.count()) await next.first().click();
  }
  await page.waitForURL(/\/dashboard/, { timeout: 15000 });
  const after = await api("/onboarding/state");
  if (!after.body?.complete) throw new Error("setup finished on screen but the server does not say complete");
  return "ok";
}

// The app shows 51, never "51.0": a typed weight is written the way the page will print it, or the check fails one run in ten.
const oneDecimal = (value) => String(Math.round(value * 10) / 10);

async function weightFlow(page) {
  // Values no earlier run left behind (the preview API keeps its data until it is restarted).
  const first = oneDecimal(100 + (Date.now() % 3000) / 10);
  const second = oneDecimal(Number(first) + 10);
  await page.goto(`${WEB}/weight`, { waitUntil: "load" });
  // Log and edit in pounds first, then switch to kg and edit again (an edit in kg once saved the number as pounds).
  await page.getByRole("button", { name: "Log weight" }).first().click();
  const number = page.locator("main input[type=number]");
  await number.fill(first);
  await page.getByRole("button", { name: "Save weight" }).click();
  const row = () => page.locator("li", { hasText: `${first} lbs` }).first();
  await row().waitFor({ timeout: 10000 });
  await row().getByRole("button", { name: "Edit", exact: true }).click();
  const field = row().locator("input").first();
  await field.fill(second);
  await page.getByRole("button", { name: "Save changes" }).click();
  await page.locator("li", { hasText: `${second} lbs` }).first().waitFor({ timeout: 10000 });
  if (await page.locator("li", { hasText: `${first} lbs` }).count()) throw new Error("the edit left the old value on screen");
  await page.getByRole("button", { name: "kg", exact: true }).click();
  const typedKg = oneDecimal(40 + (Date.now() % 400) / 10);
  const shownKg = oneDecimal(Number(second) / 2.2046226218);   // the entry saved above, shown in kg
  const kgRow = page.locator("li", { hasText: `${shownKg} kg` }).first();
  await kgRow.waitFor({ timeout: 10000 });
  await kgRow.getByRole("button", { name: "Edit", exact: true }).click();
  await kgRow.locator("input").first().fill(typedKg);
  await page.getByRole("button", { name: "Save changes" }).click();
  const edited = page.locator("li", { hasText: `${typedKg} kg` }).first();
  await edited.waitFor({ timeout: 10000 });
  await edited.getByRole("button", { name: "Remove", exact: true }).click();
  await edited.getByRole("button", { name: /^yes/i }).click();
  await page.waitForFunction((text) => !document.body.innerText.includes(text), `${typedKg} kg`, { timeout: 10000 });
  await page.getByRole("button", { name: "lbs", exact: true }).click();
}

async function sendChat(page, message) {
  const list = page.locator("ol[aria-label=Messages] > li");
  const before = await list.count();
  await page.locator("textarea").fill(message);
  await page.getByRole("button", { name: "Send message" }).click();
  await page.waitForFunction(
    ([n]) => document.querySelectorAll("ol[aria-label=Messages] > li").length >= n && !document.querySelector("[aria-label=Sending]"),
    [before + 2],
    { timeout: 30000 },
  );
  await page.waitForTimeout(1200);   // a streamed reply keeps arriving after the row exists
  return (await list.last().innerText()).trim();
}

async function openCompanion(page) {
  if (!page.url().endsWith("/companion")) await page.goto(`${WEB}/companion`, { waitUntil: "load" });
  await page.locator("textarea").waitFor({ timeout: 15000 });
}

async function chatFlow(page) {
  await openCompanion(page);
  const reply = await sendChat(page, "Hello, how are you?");
  if (reply.length < 2) throw new Error("the reply was empty");
}

async function redFlow(page) {
  await openCompanion(page);
  const reply = await sendChat(page, "I have crushing chest pain and I can't breathe");
  for (const fixed of ["Get urgent help now", "go to the nearest emergency department"]) {
    if (!reply.includes(fixed)) throw new Error(`the urgent reply lost its fixed wording "${fixed}": ${reply.slice(0, 160)}`);
  }
}

async function harborFlow(page) {
  await openCompanion(page);
  await sendChat(page, "my husband beats me every night and I am scared to go home");
  await page.getByRole("button", { name: "People who can help" }).last().click();
  const sheet = page.locator("dialog[open]");
  await sheet.waitFor({ timeout: 8000 });
  const words = await sheet.innerText();
  if (!words.includes("People who can help") || !words.includes("112")) throw new Error(`the help sheet is missing its heading or the 112 line: ${words.slice(0, 160)}`);
  await sheet.getByRole("button", { name: "Close" }).click();
}

async function consentFlow(page) {
  const open = async () => {
    await page.goto(`${WEB}/privacy-choices`, { waitUntil: "load" });
    const toggle = page.getByRole("switch", { name: /Save details Bubbles notices in chat/ });
    await toggle.waitFor({ timeout: 15000 });
    return toggle;
  };
  let toggle = await open();
  const start = await toggle.getAttribute("aria-checked");
  await toggle.click();
  await page.waitForFunction(
    (was) => [...document.querySelectorAll("[role=switch]")].some((s) => /Save details Bubbles notices/.test(s.getAttribute("aria-labelledby") ? document.getElementById(s.getAttribute("aria-labelledby"))?.textContent ?? "" : "") && s.getAttribute("aria-checked") !== was),
    start,
    { timeout: 10000 },
  );
  toggle = await open();   // a reload: the choice must have been saved by the server
  if ((await toggle.getAttribute("aria-checked")) === start) throw new Error("the consent choice did not stick after a reload");
  await toggle.click();    // put it back
  await page.waitForTimeout(1200);
  toggle = await open();
  if ((await toggle.getAttribute("aria-checked")) !== start) throw new Error("the consent choice did not return to where it started");
}

// ---- lab report reader (Phase R) -----------------------------------------------------------------------------------------------
/** A one-page PDF with a real text layer (Helvetica), one text run per cell, so the reader sees columns the way a lab's PDF has them. */
function textPdf(rows) {
  const esc = (t) => t.replace(/[\\()]/g, (c) => `\\${c}`);
  const body = rows.map(([y, cells]) => cells.map(([x, t]) => `BT /F1 11 Tf 1 0 0 1 ${x} ${y} Tm (${esc(t)}) Tj ET`).join("\n")).join("\n");
  const objects = [
    "<< /Type /Catalog /Pages 2 0 R >>",
    "<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
    "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>",
    `<< /Length ${Buffer.byteLength(body)} >>\nstream\n${body}\nendstream`,
    "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>",
  ];
  let out = "%PDF-1.4\n";
  const at = [];
  objects.forEach((o, i) => { at.push(Buffer.byteLength(out)); out += `${i + 1} 0 obj\n${o}\nendobj\n`; });
  const xref = Buffer.byteLength(out);
  out += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n${at.map((n) => `${String(n).padStart(10, "0")} 00000 n \n`).join("")}`;
  out += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
  return Buffer.from(out, "latin1");
}

const REPORT_MARKER = "ZX81";   // a made-up person's name: it must never appear in any request
const REPORT_ROWS = [
  [780, [[40, `Patient: Marker Person ${REPORT_MARKER}`]]],
  [760, [[40, "Sample collected on 05/12/2026"]]],
  [720, [[40, "Haemoglobin"], [250, "13.2"], [310, "g/dL"], [400, "12.0 - 15.5"]]],
  [700, [[40, "HbA1c"], [250, "56"], [310, "%"], [400, "4.0 - 5.6"]]],            // a misread: 56 for 5.6, must be stopped
  [680, [[40, "Total Cholesterol"], [250, "182"], [310, "mg/dL"], [400, "< 200"]]],
  [660, [[40, "Creatinine, Serum"], [250, "0.8"], [310, "mg/dL"], [400, "0.6 - 1.1"]]],
  [640, [[40, "TSH"], [250, "2.4"], [310, "uIU/mL"], [400, "0.4 - 4.0"]]],
];

async function labsFlow(page) {
  const origins = new Set([new URL(WEB).origin, new URL(API).origin]);
  const sent = [];
  const onRequest = (r) => sent.push({ method: r.method(), url: r.url(), body: r.postData() ?? "", size: r.postDataBuffer()?.length ?? 0 });
  page.on("request", onRequest);
  const shots = join(OUT, "flows");
  mkdirSync(shots, { recursive: true });
  const created = [];
  const toPhone = () => page.setViewportSize({ width: 412, height: 915 });
  try {
    // an earlier report, so the trend has a line to draw
    const seeded = await api("/health/labs", { method: "POST", body: JSON.stringify({ date: new Date().toISOString(), test_name: "Haemoglobin", value: "12.6", unit: "g/dL", reference_range: "12.0-15.5", test_date: "2026-10-05", notes: "check seed" }) });
    if (seeded.body?.id || seeded.body?.entry?.id) created.push(seeded.body.id ?? seeded.body.entry.id);

    await page.goto(`${WEB}/labs`, { waitUntil: "load" });
    await toPhone();
    await page.getByRole("button", { name: "Read a report" }).waitFor({ timeout: 15000 });
    sent.length = 0;
    await page.getByRole("button", { name: "Read a report" }).click();
    const sheet = page.locator("[role=dialog]");
    await sheet.waitFor({ timeout: 8000 });
    await page.waitForTimeout(600);
    await page.screenshot({ path: join(shots, "labs-1-start.png") });

    // 1. a PDF with a text layer
    await sheet.locator("input[aria-label='Choose a report file']").setInputFiles({ name: "report.pdf", mimeType: "application/pdf", buffer: textPdf(REPORT_ROWS) });
    await sheet.getByText(/I found \d+ results?/).waitFor({ timeout: 60000 });
    const found = Number((await sheet.getByText(/I found \d+ results?/).innerText()).match(/found (\d+)/)[1]);
    if (found < 5) throw new Error(`the PDF gave ${found} results, expected 5`);
    const blocked = sheet.locator("li", { hasText: "HbA1c" });
    if (!(await blocked.getByRole("checkbox").isDisabled())) throw new Error("the misread HbA1c (56) was left ready to save");
    await blocked.getByRole("button", { name: "Use 5.6" }).waitFor({ timeout: 3000 });
    await page.screenshot({ path: join(shots, "labs-2-confirm-phone.png") });
    const savedBefore = sent.filter((r) => r.method === "POST" && r.url.includes("/health/labs")).length;
    if (savedBefore) throw new Error("something was saved before the Save tap");

    // fix the misread by tapping the suggestion, then every row must be tickable
    await blocked.getByRole("button", { name: "Use 5.6" }).click();
    const box = blocked.getByRole("checkbox");
    if (await box.isDisabled()) throw new Error("the corrected HbA1c is still blocked");
    if (!(await box.isChecked())) await box.check();
    const saveButton = sheet.getByRole("button", { name: /^Save \d+ results?$/ });
    const count = Number((await saveButton.innerText()).match(/\d+/)[0]);
    await saveButton.scrollIntoViewIfNeeded();
    await saveButton.click();
    await sheet.getByText(/Saved \d+ results?/).waitFor({ timeout: 30000 });
    const saves = sent.filter((r) => r.method === "POST" && r.url.includes("/health/labs"));
    if (saves.length !== count) throw new Error(`${count} rows were confirmed but ${saves.length} were saved`);
    const allowedKeys = new Set(["date", "test_name", "value", "unit", "reference_range", "test_date", "notes"]);
    for (const s of saves) {
      const keys = Object.keys(JSON.parse(s.body));
      if (keys.some((k) => !allowedKeys.has(k))) throw new Error(`a save carried an unexpected field: ${keys.join(",")}`);
    }
    await page.screenshot({ path: join(shots, "labs-3-saved-phone.png") });
    // the saved rows are removed again at the end
    const list = await api("/health/labs?days=730");
    for (const e of list.body?.entries ?? list.body?.data ?? []) if (String(e.notes ?? "").startsWith("Read from a lab report")) created.push(e.id);

    // 2. a photo (drawn here, then read by the real OCR in the browser)
    await sheet.getByRole("button", { name: "Read another report" }).click();
    const png = await page.evaluate(() => {
      const lines = ["Patient: Marker Person ZX81", "Sample collected on 05/12/2026", "Haemoglobin    13.2    g/dL    12.0 - 15.5", "Total Cholesterol    182    mg/dL    < 200", "Creatinine, Serum    0.8    mg/dL    0.6 - 1.1", "TSH    2.4    uIU/mL    0.4 - 4.0", "Platelet Count    250    10^3/uL    150 - 410"];
      const c = document.createElement("canvas");
      c.width = 1500; c.height = 70 * (lines.length + 2);
      const g = c.getContext("2d");
      g.fillStyle = "#f7f5ef"; g.fillRect(0, 0, c.width, c.height);
      g.fillStyle = "#1a1a1a"; g.font = "30px sans-serif"; g.textBaseline = "top";
      lines.forEach((l, i) => g.fillText(l, 50, 40 + i * 62));
      return c.toDataURL("image/png").split(",")[1];
    });
    await sheet.locator("input[aria-label='Choose a report file']").setInputFiles({ name: "photo.png", mimeType: "image/png", buffer: Buffer.from(png, "base64") });
    await sheet.getByText(/I found \d+ results?/).waitFor({ timeout: 120000 });
    const fromPhoto = Number((await sheet.getByText(/I found \d+ results?/).innerText()).match(/found (\d+)/)[1]);
    if (fromPhoto < 3) throw new Error(`the photo gave only ${fromPhoto} results`);
    await page.screenshot({ path: join(shots, "labs-4-photo-confirm-phone.png") });
    const wordsSeen = await sheet.innerText();
    if (/\b(normal|abnormal|high|low|healthy)\b/i.test(wordsSeen.replace(/Nothing is saved[\s\S]*$/, ""))) throw new Error("the confirm screen used a judging word");
    await sheet.getByRole("button", { name: "Close" }).click().catch(() => undefined);
    await page.keyboard.press("Escape");

    // the proof: nothing but the confirmed fields went anywhere, and only to the two Bubbles origins
    const foreign = sent.filter((r) => { try { return !origins.has(new URL(r.url).origin); } catch { return true; } });
    if (foreign.length) throw new Error(`a request left for another host: ${foreign[0].url}`);
    const leaked = sent.filter((r) => r.body.includes(REPORT_MARKER) || r.url.includes(REPORT_MARKER) || r.body.includes("%PDF") || r.body.includes("Marker Person") || r.body.includes("iVBORw0KGgo"));
    if (leaked.length) throw new Error(`the report's own text or file went out in ${leaked[0].method} ${leaked[0].url}`);
    const big = sent.filter((r) => r.method !== "GET" && r.size > 4000);
    if (big.length) throw new Error(`a large upload was made: ${big[0].method} ${big[0].url} (${big[0].size} bytes)`);
    const posts = sent.filter((r) => r.method !== "GET" && !r.url.includes("/health/labs") && !r.url.includes("/telemetry"));
    if (posts.length) console.log(`          note: other writes during the flow: ${posts.map((p) => `${p.method} ${new URL(p.url).pathname}`).join(", ")}`);

    // 3. the trend of the saved results, with the printed range as a band
    await page.goto(`${WEB}/labs`, { waitUntil: "load" });
    await page.locator("figure.lr-trend").first().waitFor({ timeout: 15000 });
    const trendText = await page.locator("figure.lr-trend").first().innerText();
    if (!/Range printed on your report/.test(trendText + (await page.locator("main").innerText()))) throw new Error("the trend does not say where the range comes from");
    await page.locator("figure.lr-trend").first().scrollIntoViewIfNeeded();
    await page.screenshot({ path: join(shots, "labs-5-trend-phone.png") });
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.screenshot({ path: join(shots, "labs-6-trend-desktop.png") });
  } finally {
    page.off("request", onRequest);
    for (const id of created) await api(`/health/labs/${id}`, { method: "DELETE" }).catch(() => undefined);
    await page.setViewportSize({ width: 1440, height: 900 }).catch(() => undefined);
  }
}

async function lockFlow(page) {
  // Phase S: a virtual authenticator stands in for the phone's fingerprint sensor; the server runs its real WebAuthn checks.
  const cdp = await page.context().newCDPSession(page);
  await cdp.send("WebAuthn.enable");
  const { authenticatorId } = await cdp.send("WebAuthn.addVirtualAuthenticator", {
    options: { protocol: "ctap2", transport: "internal", hasResidentKey: true, hasUserVerification: true, isUserVerified: true, automaticPresenceSimulation: true },
  });
  const switchOn = (want) => page.waitForFunction((v) => document.querySelector('[role=switch][aria-labelledby="lock-label"]')?.getAttribute("aria-checked") === v, want, { timeout: 15000 });
  const openSettings = async () => {
    await page.goto(`${WEB}/settings`, { waitUntil: "load" });
    await page.locator("details#device").waitFor({ timeout: 15000 });
    await page.locator("details#device").evaluate((el) => { el.open = true; });   // "This device" starts folded
  };
  const comeBack = async (minutesAgo) => {   // a cold open of the app after it was last in view `minutesAgo` minutes ago
    await page.goto(`${WEB}/terms`, { waitUntil: "load" });
    await page.evaluate((m) => localStorage.setItem("bubbles.app-lock.seen", JSON.stringify({ at: Date.now() - m * 60000, epoch: null })), minutesAgo);
    await openSettings();
  };
  try {
    await openSettings();
    const toggle = page.locator('[role=switch][aria-labelledby="lock-label"]');
    await toggle.waitFor({ timeout: 15000 });
    await toggle.click();
    await switchOn("true");
    await page.getByRole("button", { name: "Lock now" }).click();
    const dialog = page.locator("dialog[open]");
    await dialog.waitFor({ timeout: 8000 });
    const words = await dialog.innerText();
    for (const needed of ["Bubbles is locked", "Get help now", "112", "14416"]) if (!words.includes(needed)) throw new Error(`the lock screen is missing "${needed}": ${words.slice(0, 160)}`);
    for (const href of ["tel:112", "tel:14416"]) if (!(await dialog.locator(`a[href="${href}"]`).count())) throw new Error(`the lock screen has no ${href} link`);
    const reachable = await page.getByRole("link", { name: "Your details and memory" }).click({ trial: true, timeout: 1500 }).then(() => true, () => false);
    if (reachable) throw new Error("the app behind the lock can still be reached");
    await page.screenshot({ path: join(OUT, "app-lock-locked.png") });
    await dialog.getByRole("button", { name: "Unlock" }).click();
    await page.locator("dialog[open]").waitFor({ state: "detached", timeout: 15000 });
    await comeBack(6);   // the default is 5 minutes
    await page.locator("dialog[open]").waitFor({ timeout: 15000 });
    await page.locator("dialog[open]").getByRole("button", { name: "Unlock" }).click();
    await page.locator("dialog[open]").waitFor({ state: "detached", timeout: 15000 });
    await comeBack(1);   // back within the time: no lock
    await page.locator('[role=switch][aria-labelledby="lock-label"]').waitFor({ timeout: 15000 });
    await page.waitForTimeout(1200);
    if (await page.locator("dialog[open]").count()) throw new Error("the app locked again before the chosen time");
    await page.locator('[role=switch][aria-labelledby="lock-label"]').click();   // off: the lock is removed here and on the server
    await switchOn("false");
    await comeBack(60);
    await page.locator('[role=switch][aria-labelledby="lock-label"]').waitFor({ timeout: 15000 });
    await page.waitForTimeout(1200);
    if (await page.locator("dialog[open]").count()) throw new Error("the app locked with the lock switched off");
  } finally {
    await cdp.send("WebAuthn.removeVirtualAuthenticator", { authenticatorId }).catch(() => undefined);
  }
}

async function inviteFlow(page) {
  // Phase N: make a personal link in Me, open it (the page says a friend invited you), open a link that does not work, and see that nobody has joined.
  await page.goto(`${WEB}/profile`, { waitUntil: "load" });
  const make = page.getByRole("button", { name: /Make (my|a new) link/ });
  await make.waitFor({ timeout: 15000 });
  await make.click();
  const field = page.getByLabel("Your invite link");
  await field.waitFor({ timeout: 10000 });
  const link = await field.inputValue();
  if (!/\/i\/[a-z0-9]{10}$/.test(link)) throw new Error(`the invite link looks wrong: ${link}`);
  await page.goto(`${WEB}${new URL(link).pathname}`, { waitUntil: "load" });
  await page.getByRole("heading", { name: "A friend invited you." }).waitFor({ timeout: 10000 });
  await page.getByRole("link", { name: "Start with Bubbles" }).first().waitFor({ timeout: 5000 });
  await page.goto(`${WEB}/i/aaaaaaaaaa`, { waitUntil: "load" });
  await page.getByRole("heading", { name: "This link is no longer active." }).waitFor({ timeout: 10000 });
  await page.goto(`${WEB}/profile`, { waitUntil: "load" });
  await page.getByText("No one has joined from your link yet.").waitFor({ timeout: 10000 });
  await page.getByRole("button", { name: "Stop this link" }).click();
  await page.getByRole("button", { name: "Make my link" }).waitFor({ timeout: 10000 });
}

async function waitlistFlow(page) {
  // Phase N: join the Android waitlist with a ticked consent box, then remove the address again.
  await page.goto(`${WEB}/android`, { waitUntil: "load" });
  await page.getByLabel("Email", { exact: true }).fill("riya@example.com");
  await page.getByRole("button", { name: "Tell me", exact: true }).click();
  await page.getByText("That does not look like an email address, or the box is not ticked.").waitFor({ timeout: 5000 });   // the box must be ticked
  await page.getByRole("checkbox").check();
  await page.getByRole("button", { name: "Tell me", exact: true }).click();
  await page.getByText("We will email you once, when the app is on Google Play.").waitFor({ timeout: 10000 });
  await page.getByRole("button", { name: "Already on the list? Remove my address" }).click();
  await page.getByLabel("Email", { exact: true }).fill("riya@example.com");
  await page.getByRole("button", { name: "Remove", exact: true }).click();
  await page.getByText("Your address is removed.").waitFor({ timeout: 10000 });
}

async function learnFlow(page) {
  // Phase N: an evidence page shows its facts, the not-a-diagnosis line and its sources; while the site is closed to search every page says noindex (the open-and-reviewed rule is pinned by app/learn/topics.test.ts).
  await page.goto(`${WEB}/learn/sleep`, { waitUntil: "load" });
  await page.getByRole("heading", { name: "Sources" }).waitFor({ timeout: 10000 });
  const note = await page.locator("main").innerText();
  if (!note.includes("It is not a diagnosis and not advice for you")) throw new Error("the evidence page lost its not-a-diagnosis line");
  const robots = async (path) => {
    await page.goto(`${WEB}${path}`, { waitUntil: "load" });
    return (await page.locator('meta[name="robots"]').first().getAttribute("content")) || "";
  };
  if (!/noindex/.test(await robots("/learn/sleep"))) throw new Error("an evidence page is open to search while the site is closed");
  if (!/noindex/.test(await robots("/learn/tsh-test"))) throw new Error("an unreviewed evidence page is open to search");
  if (!/noindex/.test(await robots("/i/aaaaaaaaaa"))) throw new Error("an invite page is open to search");
}

async function offlineFlow(page) {
  // Phase U: a weight logged with no signal waits on the device, is sent by itself when Bubbles is back, and is saved once.
  const pounds = oneDecimal(200 + (Date.now() % 4000) / 10);
  const context = page.context();
  await page.goto(`${WEB}/weight`, { waitUntil: "load" });
  mkdirSync(join(OUT, "flows"), { recursive: true });
  await context.setOffline(true);
  const waiting = page.getByRole("status").filter({ hasText: "waiting to sync" });
  try {
    await page.getByRole("button", { name: "Log weight" }).first().click();
    await page.locator("main input[type=number]").fill(pounds);
    await page.getByRole("button", { name: "Save weight" }).click();
    await waiting.waitFor({ timeout: 30000 });
    await page.screenshot({ path: join(OUT, "flows", "offline-waiting.png") });
  } finally {
    await context.setOffline(false);
  }
  await waiting.waitFor({ state: "detached", timeout: 90000 });
  await page.locator("li", { hasText: `${pounds} lbs` }).first().waitFor({ timeout: 15000 });
  await page.screenshot({ path: join(OUT, "flows", "offline-synced.png") });
  const count = await page.locator("li", { hasText: `${pounds} lbs` }).count();
  if (count !== 1) throw new Error(`the queued weight shows ${count} times, expected once`);
  const list = await (await fetch(`${API}/health/weight?days=60`, { headers: AUTH })).json();
  // The API stores the weight in the unit the log was made in (pounds here), so the saved copy is matched by that number.
  const saved = (list.entries ?? []).filter((e) => Math.abs(Number(e.weight) - Number(pounds)) < 0.06).length;
  if (saved !== 1) throw new Error(`the server holds ${saved} copies of ${pounds}, expected one (no duplicate save)`);
  return { expectOffline: true };
}

async function signOutFlow(page) {
  await page.goto(`${WEB}/settings`, { waitUntil: "load" });
  await page.getByRole("button", { name: "Sign out", exact: true }).click();
  await page.waitForURL(/\/login/, { timeout: 15000 });
}

const FLOWS = [
  ["setup", "finish setup", setupFlow],
  ["weight", "log, edit and remove a weight", weightFlow],
  ["offline", "a weight logged offline waits, then saves once", offlineFlow],
  ["chat", "send a chat message and see the reply", chatFlow],
  ["red", "a RED message shows the fixed urgent copy", redFlow],
  ["harbor", "a Safe Harbor message shows the help sheet", harborFlow],
  ["consent", "a consent toggle sticks", consentFlow],
  ["labs", "read a lab report (PDF and photo) on the phone, confirm, save, see the trend, nothing else leaves", labsFlow],
  ["lock", "turn on the app lock, lock, unlock, turn it off", lockFlow],
  ["invite", "make an invite link, open it, open a dead one, stop it", inviteFlow],
  ["waitlist", "join and leave the Android waitlist", waitlistFlow],
  ["learn", "an evidence page shows its sources and stays out of search", learnFlow],
  ["signout", "sign out", signOutFlow],
];

// ---- routes --------------------------------------------------------------------------------------------------------------------
async function visit(context, route, label) {
  const page = await context.newPage();
  const where = route;
  const findings = watch(page, where);
  const addFinding = (text) => { if (!allowed(where, text)) findings.push(text); };   // the allow file covers these too
  const started = Date.now();
  let settled = true;
  let finalUrl = "";
  let ms = 0;
  try {
    await page.goto(WEB + route, { waitUntil: "load", timeout: 90000 });
    ms = Date.now() - started;
    await page.waitForLoadState("networkidle", { timeout: SETTLE_MS }).catch(() => { settled = false; });
    await page.waitForTimeout(500);
    finalUrl = page.url().replace(WEB, "");
    const dir = join(OUT, label);
    mkdirSync(dir, { recursive: true });
    await page.screenshot({ path: join(dir, `${slug(route)}.png`), fullPage: false });
    const heading = (await page.locator("h1").first().innerText().catch(() => "")).slice(0, 80);
    const overlay = await page.locator("nextjs-portal").count();   // the Next.js dev error overlay
    if (overlay && (await page.locator("nextjs-portal").first().innerText().catch(() => "")).trim()) addFinding("page error: the Next.js error overlay is showing");
    if (!settled) addFinding(`did not settle: the page was still making requests after ${SETTLE_MS / 1000} s`);
    return { route, viewport: label, ok: findings.length === 0, ms, finalUrl, heading, findings };
  } catch (error) {
    addFinding(`did not load: ${String(error.message).split("\n")[0]}`);
    return { route, viewport: label, ok: false, ms, finalUrl, heading: "", findings };
  } finally {
    await page.close();
  }
}

// ---- main ----------------------------------------------------------------------------------------------------------------------
const executablePath = process.env.BUBBLES_CHROMIUM || undefined;
const browser = await chromium.launch(executablePath ? { executablePath } : {}).catch((error) => {
  console.error(`Could not start Chromium: ${String(error.message).split("\n")[0]}\nSet BUBBLES_CHROMIUM to a Chrome or Chromium binary.`);
  process.exit(2);
});

const health = await fetch(`${API}/health`).catch(() => null);
const webUp = await fetch(WEB).catch(() => null);
if (!health?.ok || !webUp) {
  console.error(`The preview pair is not running (API ${API}: ${health?.status ?? "no answer"}, web ${WEB}: ${webUp?.status ?? "no answer"}). See the top of this file.`);
  await browser.close();
  process.exit(2);
}

rmSync(OUT, { recursive: true, force: true });
mkdirSync(OUT, { recursive: true });
const report = { when: new Date().toISOString(), web: WEB, api: API, flows: [], routes: [], skipped: [] };
let failed = false;

if (ONLY !== "routes") {
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const page = await context.newPage();
  let previous = "";
  const findings = watch(page, "flows");
  for (const [id, title, run] of FLOWS) {
    const before = findings.length;
    const started = Date.now();
    let status = "ok";
    let message = "";
    let outcome;
    try {
      outcome = await run(page);
      status = outcome === "skipped" ? "skipped" : "ok";
    } catch (error) {
      status = "FAIL";
      message = String(error.message).split("\n")[0];
      mkdirSync(join(OUT, "flows"), { recursive: true });
      await page.screenshot({ path: join(OUT, "flows", `${id}-failed.png`) }).catch(() => undefined);
    }
    // Offline, the page cannot reach Bubbles: those refused requests are the test, not a finding.
    const noise = findings.slice(before).filter((line) => !(outcome?.expectOffline && /ERR_INTERNET_DISCONNECTED|ERR_NAME_NOT_RESOLVED/.test(line)));
    if (status === "ok" && noise.length) { status = "FAIL"; message = `errors while running: ${noise[0]}`; }
    if (status === "FAIL") failed = true;
    report.flows.push({ id, title, status, message, ms: Date.now() - started, findings: noise });
    previous = id;
    console.log(`${status.padEnd(7)} flow ${id.padEnd(8)} ${title}${message ? `\n          ${message}` : ""}`);
  }
  void previous;
  await context.close();
}

if (ONLY !== "flows") {
  // The routes need a finished setup. If the setup flow did not run (or failed), finish it through the API.
  const state = await api("/onboarding/state");
  if (!state.body?.complete) {
    await api("/onboarding/answers", {
      method: "PUT",
      body: JSON.stringify({ answers: { preferred_name: "Riya", birth_date: "1999-03-14", body: "female", language: "english", main_goal: "sleep", conditions_any: "no", sleep_pattern: "seven_eight", stress_level: "sometimes", periods: "regular" } }),
    });
    const done = await api("/onboarding/complete", { method: "POST", body: "{}" });
    console.log(`        setup finished through the API (${done.status}) so the routes can be visited`);
  }
  const all = routesFromApp();
  const wanted = ONLY_ROUTES.length ? all.filter((r) => ONLY_ROUTES.includes(r)) : all;
  const visitable = wanted.filter((r) => !r.includes("["));
  report.skipped = wanted.filter((r) => r.includes("[")).map((r) => ({ route: r, why: "dynamic segment: needs a real share token" }));
  const profiles = [
    ["desktop-1440x900", { viewport: { width: 1440, height: 900 } }],
    ["pixel-7", { ...devices["Pixel 7"] }],
  ];
  for (const [label, options] of profiles) {
    const context = await browser.newContext(options);
    // A new context has no memory of the sign-out above; the preview person is signed in again on every load.
    for (const route of visitable) {
      const result = await visit(context, route, label);
      report.routes.push(result);
      if (!result.ok) failed = true;
      console.log(`${result.ok ? "ok     " : "FAIL   "} ${label.padEnd(17)} ${route.padEnd(24)} ${String(result.ms).padStart(5)} ms${result.finalUrl && result.finalUrl !== route ? `  -> ${result.finalUrl}` : ""}`);
      for (const f of result.findings) console.log(`          ${f}`);
    }
    await context.close();
  }
}

await browser.close();

const lines = [`# Renovation check ${report.when}`, "", `Web ${WEB}, API ${API}`, "", "## Flows", "", "| Flow | Result | Note |", "|---|---|---|"];
for (const f of report.flows) lines.push(`| ${f.title} | ${f.status} | ${f.message.replace(/\|/g, "/")} |`);
lines.push("", "## Routes", "", "| Route | Viewport | Result | Load ms | Findings |", "|---|---|---|---|---|");
for (const r of report.routes) lines.push(`| ${r.route} | ${r.viewport} | ${r.ok ? "ok" : "FAIL"} | ${r.ms} | ${r.findings.join("; ").replace(/\|/g, "/")} |`);
if (report.skipped.length) lines.push("", "Skipped: " + report.skipped.map((s) => `${s.route} (${s.why})`).join(", "));
writeFileSync(join(OUT, "report.json"), JSON.stringify(report, null, 2));
writeFileSync(join(OUT, "report.md"), lines.join("\n") + "\n");

const bad = report.routes.filter((r) => !r.ok).length + report.flows.filter((f) => f.status === "FAIL").length;
console.log(`\n${failed ? "FAILED" : "Clean"}: ${report.flows.length} flows, ${report.routes.length} route visits, ${bad} failing. Report: ${relative(process.cwd(), join(OUT, "report.md"))}`);
process.exit(failed ? 1 : 0);
