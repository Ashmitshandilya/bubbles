// Copies the files the lab report reader needs into public/reader/, so the app serves them itself (nothing is loaded from another site):
//   pdf.worker.min.mjs          reads the text layer of a PDF (pdfjs-dist)
//   worker.min.js, core/*.js    the text reader for photos (tesseract.js and its wasm core; the lstm builds only, three CPU variants)
//   lang/eng.traineddata.gz     English language data (@tesseract.js-data/eng, the small "best_int" model)
// Runs after `npm install` / `npm ci` (package.json "postinstall"), so the versions always match the pinned packages. public/reader is not committed.

import { copyFileSync, existsSync, mkdirSync, rmSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const nm = join(root, "node_modules");
const out = join(root, "public", "reader");

const tesseractCore = (() => {
  // tesseract.js brings its own core, which may be nested under it
  const req = createRequire(join(nm, "tesseract.js", "package.json"));
  return dirname(req.resolve("tesseract.js-core/package.json"));
})();

const files = [
  [join(nm, "pdfjs-dist", "build", "pdf.worker.min.mjs"), "pdf.worker.min.mjs"],
  [join(nm, "tesseract.js", "dist", "worker.min.js"), "worker.min.js"],
  [join(nm, "@tesseract.js-data", "eng", "4.0.0_best_int", "eng.traineddata.gz"), "lang/eng.traineddata.gz"],
  ...["tesseract-core-lstm.wasm.js", "tesseract-core-simd-lstm.wasm.js", "tesseract-core-relaxedsimd-lstm.wasm.js"].map((f) => [join(tesseractCore, f), `core/${f}`]),
];

rmSync(out, { recursive: true, force: true });
for (const [from, to] of files) {
  if (!existsSync(from)) {
    console.error(`copy-reader-assets: missing ${from}. Run npm ci first.`);
    process.exit(1);
  }
  mkdirSync(dirname(join(out, to)), { recursive: true });
  copyFileSync(from, join(out, to));
}
console.log(`copy-reader-assets: ${files.length} files in public/reader`);
