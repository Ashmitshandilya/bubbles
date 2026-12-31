// Before and after, in one table: Lighthouse (phone, slowed 4G, production build) for the public pages of this branch and of the branch
// it goes into. Signed-in screens cannot be measured this way (the preview pair only runs in development, where speed means nothing),
// so their speed shows as JavaScript per page in `npm run check:perf`.
//   node scripts/speed-report.mjs <before-dir> <after-dir> > speed.md   (each dir holds <page>.json from `lighthouse --output=json`)
import { readdirSync, readFileSync, existsSync } from "node:fs";
import { join } from "node:path";

const [before, after] = process.argv.slice(2);
const read = (dir, file) => (existsSync(join(dir, file)) ? JSON.parse(readFileSync(join(dir, file), "utf8")) : null);
const num = (r, id, scale = 1, digits = 0) => {
  const v = r?.audits?.[id]?.numericValue;
  return typeof v === "number" ? (v / scale).toFixed(digits) : "?";
};
const score = (r, cat) => (r?.categories?.[cat]?.score != null ? Math.round(r.categories[cat].score * 100) : "?");
const pair = (a, b) => (a === b ? `${b}` : `${a} → ${b}`);

const lines = ["# Speed (Lighthouse, phone, slowed 4G, production build)", "", "Before → after. Performance score out of 100; LCP and Speed index in seconds; TBT in ms.", "",
  "| Page | Performance | LCP | TBT | CLS | Speed index | Accessibility |", "|---|---|---|---|---|---|---|"];
for (const file of readdirSync(after).filter((f) => f.endsWith(".json")).sort()) {
  const a = read(before, file), b = read(after, file);
  lines.push(`| /${file.replace(/\.json$/, "").replace(/^home$/, "")} | ${pair(score(a, "performance"), score(b, "performance"))} | ${pair(num(a, "largest-contentful-paint", 1000, 1), num(b, "largest-contentful-paint", 1000, 1))} | ${pair(num(a, "total-blocking-time"), num(b, "total-blocking-time"))} | ${pair(num(a, "cumulative-layout-shift", 1, 3), num(b, "cumulative-layout-shift", 1, 3))} | ${pair(num(a, "speed-index", 1000, 1), num(b, "speed-index", 1000, 1))} | ${pair(score(a, "accessibility"), score(b, "accessibility"))} |`);
}
console.log(lines.join("\n"));
