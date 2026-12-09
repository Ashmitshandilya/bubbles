// Renders feature-graphic.html to a 1024 x 500 PNG with the Chromium Playwright already has. Run from the frontend folder:
//   BUBBLES_CHROMIUM=<chromium> node ../native/play/render-feature-graphic.mjs
import { createRequire } from "node:module";
import { fileURLToPath, pathToFileURL } from "node:url";
import { dirname, join } from "node:path";

const here = dirname(fileURLToPath(import.meta.url));
// Playwright is the frontend's dependency, so it is resolved from there (not from this folder).
const { chromium } = createRequire(join(process.cwd(), "package.json"))("playwright");
const browser = await chromium.launch({ executablePath: process.env.BUBBLES_CHROMIUM || undefined });
const page = await browser.newPage({ viewport: { width: 1024, height: 500 }, deviceScaleFactor: 1 });
await page.goto(pathToFileURL(join(here, "feature-graphic.html")).href, { waitUntil: "load" });
await page.screenshot({ path: join(here, "feature-graphic.png") });
await browser.close();
console.log("wrote feature-graphic.png");
