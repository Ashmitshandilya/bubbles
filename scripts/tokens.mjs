#!/usr/bin/env node
// One source for the colours of both apps: design/tokens.json.
//
//   node scripts/tokens.mjs          writes the Android looks (native/.../ui/theme/Looks.kt) and runs the checks
//   node scripts/tokens.mjs --check  only checks (CI): Looks.kt is what this script writes, every colour linked to the website
//                                    equals frontend/app/tokens.css, every role of the Android Look is in the file, and the
//                                    contrast pairs hold in both looks
//
// No dependencies. The website's tokens.css stays hand-written (it holds gradients, glows and notes); this only reads it.
import { readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const TOKENS = join(ROOT, "design/tokens.json");
const CSS = join(ROOT, "frontend/app/tokens.css");
const THEME = join(ROOT, "native/app/src/main/java/in/heybubbles/app/ui/theme");
const LOOKS_KT = join(THEME, "Looks.kt");
const COLOR_KT = join(THEME, "Color.kt");
const LOOKS = ["day", "night"];

const HEX = /^#([0-9a-f]{6})([0-9a-f]{2})?$/i;

/** "#RRGGBB" or "#RRGGBBAA" (CSS order) to a Compose literal, 0xAARRGGBB. */
export function composeLiteral(hex) {
  const m = HEX.exec(hex);
  if (!m) throw new Error(`not a colour: ${hex}`);
  return `0x${(m[2] ?? "FF").toUpperCase()}${m[1].toUpperCase()}`;
}

/** The `--name: #hex` variables of one block of tokens.css. */
function cssBlock(css, opener) {
  const at = css.indexOf(opener);
  if (at < 0) throw new Error(`no ${opener.trim()} block in tokens.css`);
  const block = css.slice(at + opener.length, css.indexOf("\n}", at));
  return Object.fromEntries([...block.matchAll(/--([a-z0-9-]+):\s*(#[0-9a-f]{6})\b/gi)].map((m) => [m[1], m[2].toUpperCase()]));
}

/** Day is the `:root` block; night is the dark block laid over it, as the browser does. */
export function webLooks(css) {
  const day = cssBlock(css, "\n:root {\n  color-scheme: light;");
  return { day, night: { ...day, ...cssBlock(css, '\n:root[data-appearance="dark"] {') } };
}

const toLinear = (c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
function luminance(hex) {
  const n = parseInt(HEX.exec(hex)[1], 16);
  const [r, g, b] = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((v) => toLinear(v / 255));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}
export function contrast(a, b) {
  const [x, y] = [luminance(a), luminance(b)].sort((p, q) => q - p);
  return (x + 0.05) / (y + 0.05);
}

/** The Kotlin file this script owns. */
export function renderLooks(tokens) {
  const roles = Object.keys(tokens.colors);
  const look = (name) =>
    [
      `val ${name === "day" ? "DayLook" : "NightLook"} = Look(`,
      `    dark = ${name === "night"},`,
      ...roles.map((role) => `    ${role} = Color(${composeLiteral(tokens.colors[role][name].value)}),`),
      ")",
    ].join("\n");
  return [
    "// Written by scripts/tokens.mjs from design/tokens.json. Do not edit: change the JSON and run `node scripts/tokens.mjs`.",
    "package `in`.heybubbles.app.ui.theme",
    "",
    "import androidx.compose.ui.graphics.Color",
    "",
    look("night"),
    "",
    look("day"),
    "",
  ].join("\n");
}

/** Every problem, as plain sentences. Empty means all is well. */
export function problems(tokens, css, colorKt, looksKt) {
  const out = [];
  const roles = Object.keys(tokens.colors);
  const web = webLooks(css);

  // The Android Look's constructor must name exactly the roles in the file.
  const ctor = /data class Look\(([\s\S]*?)\n\)/.exec(colorKt);
  if (!ctor) out.push("Color.kt has no `data class Look(` to compare against");
  else {
    const params = [...ctor[1].matchAll(/val\s+([a-zA-Z]+)\s*:\s*Color/g)].map((m) => m[1]);
    for (const p of params) if (!roles.includes(p)) out.push(`the Android Look has a colour "${p}" that design/tokens.json does not`);
    for (const r of roles) if (!params.includes(r)) out.push(`design/tokens.json has "${r}", which the Android Look does not`);
  }
  if (/=\s*Look\(/.test(colorKt)) out.push("Color.kt builds a Look by hand; the looks belong in Looks.kt, written from design/tokens.json");

  for (const role of roles) {
    for (const name of LOOKS) {
      const entry = tokens.colors[role][name];
      const where = `${role} (${name})`;
      if (!entry || !HEX.test(entry.value ?? "")) { out.push(`${where} has no valid value`); continue; }
      if (entry.web == null) {
        if (!entry.why) out.push(`${where} is not linked to the website and says no why`);
      } else if (!(entry.web in web[name])) {
        out.push(`${where} names --${entry.web}, which tokens.css has no colour for in ${name}`);
      } else if (web[name][entry.web] !== entry.value.toUpperCase()) {
        out.push(`${where} is ${entry.value} but --${entry.web} on the website is ${web[name][entry.web]}`);
      }
    }
  }

  const c = tokens.contrast;
  for (const name of LOOKS) {
    const value = (r) => (r.startsWith("#") ? r : tokens.colors[r][name].value).slice(0, 7);
    const check = (fg, bg, min) => {
      const ratio = contrast(value(fg), value(bg));
      if (ratio < min) out.push(`${name}: ${fg} on ${bg} is ${ratio.toFixed(2)}:1, below ${min}`);
    };
    for (const fg of c.text) for (const bg of c.textOn) check(fg, bg, 4.5);
    for (const fg of c.shapes) for (const bg of c.textOn) check(fg, bg, 3);
    for (const [fg, bg, min] of c.pairs) check(fg, bg, min);
  }

  if (looksKt !== renderLooks(tokens)) out.push("Looks.kt is not what design/tokens.json says: run `node scripts/tokens.mjs`");
  return out;
}

function main() {
  const check = process.argv.includes("--check");
  const tokens = JSON.parse(readFileSync(TOKENS, "utf8"));
  if (!check) writeFileSync(LOOKS_KT, renderLooks(tokens));
  let looksKt = "";
  try {
    looksKt = readFileSync(LOOKS_KT, "utf8");
  } catch {
    // reported below as "not what design/tokens.json says"
  }
  const found = problems(tokens, readFileSync(CSS, "utf8"), readFileSync(COLOR_KT, "utf8"), looksKt);
  if (found.length) {
    console.error(`design tokens: ${found.length} problem${found.length === 1 ? "" : "s"}\n- ${found.join("\n- ")}`);
    process.exit(1);
  }
  const linked = Object.values(tokens.colors).flatMap((r) => LOOKS.map((l) => r[l])).filter((e) => e.web != null).length;
  console.log(`design tokens: ${Object.keys(tokens.colors).length} roles, ${linked} colours match the website, contrast holds in day and night`);
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) main();
