// Anti-slop guard (renovation plan 10.2). Run by `npm run lint`. Fails when a file under app/ or components/:
//   - uses CARD twice on one line (a box inside a box)
//   - lays out mapped children in grid-cols-3 / grid-cols-4 (a tile grid)
//   - writes "score" next to a percent in visible copy
//   - puts an emoji in visible copy
//   - uses a named spacing class (px-gutter) that Tailwind does not know: it builds no CSS, so the padding silently is 0
// Night Scan kit rules (renovation plan 3.7), only for files under components/scan/ and app/dev/scan/ (and quit-shame, for app/quit/):
//   - scan-raw-hex: a hex colour outside the tokens (app/tokens.css)
//   - scan-pearl: a Pearl or hub component inside a scan screen
//   - scan-glow-body: the neon glow class on body text (paragraphs, list items, labels), not a display word
//   - confetti-import: the confetti is imported anywhere but components/scan/Milestone.tsx
// Justified exceptions go in scripts/design-lint.allow, one per line: `path/relative/to/frontend  rule  reason`.
import { readFileSync, readdirSync, statSync, existsSync } from "node:fs";
import { join, relative, sep } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = join(fileURLToPath(import.meta.url), "..", "..");

// Tailwind 4 makes p-<name>, gap-<name> and the like only from a --spacing-<name> in @theme (app/globals.css).
const THEME_SPACING = new Set([...readFileSync(join(ROOT, "app", "globals.css"), "utf8").matchAll(/--spacing-([a-z][a-z-]*)\s*:/g)].map((m) => m[1]));
const NAMED_SPACING = /(?:^|[\s"'`{:])-?(?:p[xytrblse]?|m[xytrbl]?|gap(?:-[xy])?|space-[xy])-(?!(?:auto|px)(?=[\s"'`}]|$))([a-z][a-z-]*)(?=[\s"'`}]|$)/gm;

export const RULES = {
  "nested-card": (src) => src.split(/\r?\n/).some((line) => (line.match(/\bCARD\b/g) ?? []).length > 1),
  "tile-grid": (src) => /grid-cols-[34]\b/.test(src) && /\.map\(/.test(src),
  "score-percent": (src) => /score[^\n"'`]{0,24}\d+\s?%|\d+\s?%[^\n"'`]{0,12}score/i.test(src),
  "unknown-spacing": (src) => [...src.matchAll(NAMED_SPACING)].some((m) => !THEME_SPACING.has(m[1])),
  emoji: (src) => /[\u{1F300}-\u{1FAFF}\u{2600}-\u{26FF}\u{2705}\u{2728}\u{274C}\u{2764}\u{FE0F}]/u.test(src.replace(/\/\/.*$|\/\*[\s\S]*?\*\//gm, "")),
};

const inScan = (rel) => /^(components\/scan|app\/dev\/scan)\//.test(rel);
const noComments = (src) => src.replace(/\/\/.*$|\/\*[\s\S]*?\*\//gm, "");

// Each takes (source, path relative to frontend/).
export const SCAN_RULES = {
  "scan-raw-hex": (src, rel) => inScan(rel) && (/#[0-9a-fA-F]{6}(?:[0-9a-fA-F]{2})?\b/.test(noComments(src)) || /["'(\s:]#[0-9a-fA-F]{3}["')\s;]/.test(noComments(src))),
  "scan-pearl": (src, rel) => inScan(rel) && /from\s+["'][^"']*\/(pearl|hub\/HubKit|tracking\/kit)["']/.test(src),
  "scan-glow-body": (src, rel) => inScan(rel) && src.split(/\r?\n/).some((line) => /\bsc-neon\b/.test(line) && /<(p|li|span|label|td|dd|dt|a|button)\b/.test(line)),
  // Quit copy never shames (plan 6.4): no "failed", "relapsed", "reset", "clean", "dirty" and the like in what the Quit screen says
  "quit-shame": (src, rel) => rel.startsWith("app/quit/") && /(?:"[^"\n]*|'[^'\n]*|`[^`\n]*|(?<![=-])>[^<>{}=\n]*)\b(?:failed|failure|relapse[sd]?|reset|clean|dirty|weak|pathetic|disgusting)\b/i.test(noComments(src)),
  "confetti-import": (src, rel) => rel !== "components/scan/Milestone.tsx" && /from\s+["'][^"']*\/Confetti["']/.test(src),
};

export function lintSource(src, rel = "") {
  const css = rel.endsWith(".css");
  const base = css ? [] : Object.entries(RULES);
  return [...base, ...Object.entries(SCAN_RULES)].filter(([, test]) => test(src, rel)).map(([name]) => name);
}

function* walk(dir) {
  for (const name of readdirSync(dir)) {
    if (name === "node_modules" || name.startsWith(".")) continue;
    const full = join(dir, name);
    if (statSync(full).isDirectory()) yield* walk(full);
    else if ((/\.tsx$/.test(name) && !/\.test\.tsx$/.test(name)) || (name.endsWith(".css") && inScan(relative(ROOT, full).split(sep).join("/")))) yield full;
  }
}

function allowed() {
  const file = join(ROOT, "scripts", "design-lint.allow");
  if (!existsSync(file)) return new Set();
  const lines = readFileSync(file, "utf8").split(/\r?\n/).filter((l) => l.trim() && !l.startsWith("#"));
  return new Set(lines.map((l) => l.trim().split(/\s+/).slice(0, 2).join(" ")));
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const allow = allowed();
  const problems = [];
  for (const area of ["app", "components"]) {
    for (const file of walk(join(ROOT, area))) {
      const rel = relative(ROOT, file).split(sep).join("/");
      for (const rule of lintSource(readFileSync(file, "utf8"), rel)) if (!allow.has(`${rel} ${rule}`)) problems.push(`${rel}: ${rule}`);
    }
  }
  if (problems.length) {
    console.error(`design-lint: ${problems.length} problem(s)\n` + problems.join("\n"));
    process.exit(1);
  }
  console.log("design-lint: clean");
}
