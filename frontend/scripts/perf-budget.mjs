#!/usr/bin/env node
// The speed budget: after `npm run build`, how much JavaScript each page makes a phone download before it can run (gzip), and how heavy the landing's images and 3D models are. Cheap Android phones pay for every
// kilobyte in parse and compile time, so a page may not grow past its budget without someone deciding it should.
//
//   node scripts/perf-budget.mjs          check .next and public/ against perf-budget.json (CI, after the build)
//   node scripts/perf-budget.mjs --write  measure again and write the new numbers into perf-budget.json (after a deliberate change)
//
// A page counts its own entry and every layout above it, so the numbers run higher than the build's "First Load JS" column, which
// leaves out the scripts of the root layout that every page also loads.
//
// A page's budget is what it weighed when perf-budget.json was last written, plus `slack` (the larger of slackKb and slackPercent).
// A page that is not in the file yet gets `newPageKb`. No dependencies beyond Node.
import { existsSync, readdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { gzipSync } from "node:zlib";

const FRONTEND = join(dirname(fileURLToPath(import.meta.url)), "..");
const BUDGET = join(FRONTEND, "perf-budget.json");
const NEXT = join(FRONTEND, ".next");

/** "/fitness/diet/page" -> ["/layout", "/fitness/layout", "/fitness/diet/layout", "/fitness/diet/page"] (keys as the manifest has them). */
export function segmentsFor(pageKey) {
  const parts = pageKey.replace(/\/page$/, "").split("/").filter(Boolean);
  const keys = ["/layout"];
  for (let i = 1; i <= parts.length; i += 1) keys.push(`/${parts.slice(0, i).join("/")}/layout`);
  keys.push(pageKey);
  return keys;
}

/** "/fitness/diet/page" -> "/fitness/diet"; route groups like "(app)" leave the address. */
export function routeOf(pageKey) {
  const route = pageKey.replace(/\/page$/, "").split("/").filter((p) => p && !/^\(.*\)$/.test(p)).join("/");
  return `/${route}`;
}

/** Pages a visitor can open: `/x/page` entries, not route handlers, error pages or the dev-only galleries. */
export function isVisitorPage(pageKey) {
  return pageKey.endsWith("/page") && !pageKey.startsWith("/_") && !pageKey.startsWith("/dev/");
}

/** First-load JavaScript per page in bytes (gzip), from app-build-manifest.json's chunk lists. */
export function measurePages(manifest, gzipBytes) {
  const out = {};
  for (const key of Object.keys(manifest.pages).filter(isVisitorPage).sort()) {
    const files = new Set(segmentsFor(key).flatMap((k) => manifest.pages[k] ?? []).filter((f) => f.endsWith(".js")));
    out[routeOf(key)] = [...files].reduce((sum, f) => sum + gzipBytes(f), 0);
  }
  return out;
}

/** Kilobytes of 1000 bytes, as the build prints them. */
const kb = (bytes) => Math.round(bytes / 100) / 10;

/** The allowance on top of a recorded size. */
export function allowance(recordedKb, rules) {
  return recordedKb + Math.max(rules.slackKb, (recordedKb * rules.slackPercent) / 100);
}

/** Every page or file over its budget, as plain sentences. */
export function overBudget(measuredKb, recorded, rules, label) {
  const out = [];
  for (const [name, size] of Object.entries(measuredKb)) {
    const limit = name in recorded ? allowance(recorded[name], rules) : rules.newPageKb;
    if (size > limit) {
      const was = name in recorded ? `was ${recorded[name]} kB` : "new, no record yet";
      out.push(`${label} ${name}: ${size} kB, budget ${Math.round(limit * 10) / 10} kB (${was})`);
    }
  }
  return out;
}

/** Files under a public/ folder with their size in kB. */
function files(dir, exts) {
  const root = join(FRONTEND, "public", dir);
  if (!existsSync(root)) return {};
  return Object.fromEntries(
    readdirSync(root)
      .filter((f) => exts.some((e) => f.endsWith(e)))
      .sort()
      .map((f) => [`${dir}/${f}`, kb(statSync(join(root, f)).size)]),
  );
}

function measure() {
  const manifestPath = join(NEXT, "app-build-manifest.json");
  if (!existsSync(manifestPath)) {
    console.error("perf budget: no .next/app-build-manifest.json; run `npm run build` first");
    process.exit(2);
  }
  const manifest = JSON.parse(readFileSync(manifestPath, "utf8"));
  const cache = new Map();
  const gzipBytes = (file) => {
    if (!cache.has(file)) cache.set(file, gzipSync(readFileSync(join(NEXT, file)), { level: 9 }).length);
    return cache.get(file);
  };
  const pages = Object.fromEntries(Object.entries(measurePages(manifest, gzipBytes)).map(([r, b]) => [r, kb(b)]));
  const assets = { ...files("landing", [".webp", ".png", ".jpg", ".avif"]), ...files("models", [".glb"]) };
  return { pages, assets };
}

function main() {
  const budget = JSON.parse(readFileSync(BUDGET, "utf8"));
  const { pages, assets } = measure();
  if (process.argv.includes("--write")) {
    writeFileSync(BUDGET, `${JSON.stringify({ ...budget, pages, assets }, null, 2)}\n`);
    console.log(`perf budget: wrote ${Object.keys(pages).length} pages and ${Object.keys(assets).length} files`);
    return;
  }
  const found = [...overBudget(pages, budget.pages, budget.rules, "page"), ...overBudget(assets, budget.assets, budget.rules, "file")];
  const gone = Object.keys(budget.pages).filter((r) => !(r in pages));
  if (found.length) {
    console.error(`perf budget: ${found.length} over\n- ${found.join("\n- ")}\nIf the growth is wanted, run \`node scripts/perf-budget.mjs --write\` and say why in the PR.`);
    process.exit(1);
  }
  const heaviest = Object.entries(pages).sort((a, b) => b[1] - a[1])[0];
  console.log(`perf budget: ${Object.keys(pages).length} pages and ${Object.keys(assets).length} files within budget; heaviest page ${heaviest[0]} at ${heaviest[1]} kB`);
  if (gone.length) console.log(`(no longer built, can be dropped with --write: ${gone.join(", ")})`);
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) main();
