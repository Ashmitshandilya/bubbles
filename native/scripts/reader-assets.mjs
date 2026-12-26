// Builds the Android report reader's page into the folder given as the only argument (Gradle runs this before every build). The reading
// code is the website's (frontend/app/labs); the libraries are the website's pinned ones, so run `npm ci` in frontend/ first.

import { copyFileSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const native = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const frontend = resolve(native, "..", "frontend");
const nm = join(frontend, "node_modules");
if (!process.argv[2]) throw new Error("usage: node reader-assets.mjs <output folder>");
if (!existsSync(join(nm, "tesseract.js"))) throw new Error("The report reader needs the website's libraries. Run `npm ci` in frontend/ first.");

const out = join(resolve(process.argv[2]), "reader");
rmSync(out, { recursive: true, force: true });
mkdirSync(join(out, "core"), { recursive: true });
mkdirSync(join(out, "lang"), { recursive: true });

const require = createRequire(join(frontend, "package.json"));
const coreDir = dirname(createRequire(join(nm, "tesseract.js", "package.json")).resolve("tesseract.js-core/package.json"));

for (const [from, to] of [
  [join(native, "reader", "index.html"), "index.html"],
  [join(nm, "tesseract.js", "dist", "worker.min.js"), "worker.min.js"],
  // One build of the text reader: every Android WebView that can run this app has SIMD (ReaderFiles.kt answers the other names with it).
  [join(coreDir, "tesseract-core-simd-lstm.wasm.js"), "core/tesseract-core-simd-lstm.wasm.js"],
  // Not named .gz: the Android build would unpack it and drop the ending.
  [join(nm, "@tesseract.js-data", "eng", "4.0.0_best_int", "eng.traineddata.gz"), "lang/eng.bin"],
]) copyFileSync(from, join(out, to));

// pdf.js's "legacy" build, here and below: the usual one needs a WebView newer than many phones have.
const worker = [join(native, "reader", "polyfills.js"), join(nm, "pdfjs-dist", "legacy", "build", "pdf.worker.min.mjs")];
writeFileSync(join(out, "pdf.worker.min.mjs"), worker.map((file) => readFileSync(file, "utf8")).join("\n"));

await require("esbuild").build({
  entryPoints: [join(native, "reader", "entry.ts")],
  outfile: join(out, "reader.js"),
  bundle: true,
  format: "esm",
  platform: "browser",
  target: "es2022",
  minify: true,
  nodePaths: [nm],
  alias: { "pdfjs-dist": "pdfjs-dist/legacy/build/pdf.mjs" },
  logLevel: "warning",
});
console.log("report reader built in", out);
