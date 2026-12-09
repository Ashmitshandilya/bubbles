// Eval 9.8, photo part: 20 synthetic report pictures (some blurred, tilted, shadowed or noisy) drawn here, then read by the real OCR
// (tesseract.js with the same files the app serves) after the same preparation the phone applies, then understood like any report text.
import { createCanvas, GlobalFonts } from "@napi-rs/canvas";
import { createWorker } from "tesseract.js";
import { describe, expect, it } from "vitest";
import { greyFromRgba, prepare, rgbaFromGrey } from "../imagePrep";
import { layoutLines } from "../labParse";
import { OCR_PARAMS, piecesFromPage } from "../ocrWords";
import { makeLabCases, type LabCase } from "./labCases";
import { score } from "./score";

const SANS = GlobalFonts.families.some((f) => f.family === "DejaVu Sans") ? "DejaVu Sans" : "sans-serif";

/** Tiny seeded noise so the same pictures are drawn every run. */
function noise(seed: number) {
  let s = seed;
  return () => {
    s = (s * 1664525 + 1013904223) % 4294967296;
    return s / 4294967296;
  };
}

type Look = { tilt: number; blur: number; shadow: boolean; speckle: number; size: number };
const LOOKS: Look[] = [
  { tilt: 0, blur: 0, shadow: false, speckle: 0, size: 24 },
  { tilt: 1.5, blur: 0, shadow: false, speckle: 0, size: 24 },
  { tilt: -2.5, blur: 0.6, shadow: false, speckle: 0.004, size: 22 },
  { tilt: 3.5, blur: 0, shadow: true, speckle: 0.004, size: 24 },
  { tilt: -1, blur: 1.1, shadow: false, speckle: 0.006, size: 26 },
];

/** A report as a picture: the lines drawn left to right, columns where the text has a wide gap, then tilted, blurred, shadowed. */
function drawReport(c: LabCase, look: Look, seed: number): { rgba: Uint8ClampedArray; width: number; height: number } {
  const width = 1500;
  const lineHeight = Math.round(look.size * 1.55);
  const height = lineHeight * (c.lines.length + 3);
  const canvas = createCanvas(width, height);
  const ctx = canvas.getContext("2d");
  ctx.fillStyle = "#f7f5ef";
  ctx.fillRect(0, 0, width, height);
  ctx.save();
  ctx.translate(width / 2, height / 2);
  ctx.rotate((look.tilt * Math.PI) / 180);
  ctx.translate(-width / 2, -height / 2);
  ctx.fillStyle = "#1a1a1a";
  ctx.font = `${look.size}px "${SANS}"`;
  ctx.textBaseline = "top";
  if (look.blur) ctx.filter = `blur(${look.blur}px)`;
  c.lines.forEach((line, row) => {
    let x = 50;
    for (const cell of line.split(/\s{2,}/)) {
      ctx.fillText(cell, x, lineHeight * (row + 1));
      x += ctx.measureText(cell).width + look.size * 2.6;
    }
  });
  ctx.restore();
  const image = ctx.getImageData(0, 0, width, height);
  const rand = noise(seed);
  for (let y = 0; y < height; y++) {
    const shade = look.shadow ? 1 - 0.45 * (y / height) * (0.4 + (0.6 * 0)) : 1;
    for (let x = 0; x < width; x++) {
      const p = (y * width + x) * 4;
      const sx = look.shadow ? shade * (1 - 0.25 * (x / width)) : 1;
      for (let k = 0; k < 3; k++) image.data[p + k] = image.data[p + k] * sx;
      if (look.speckle && rand() < look.speckle) image.data[p] = image.data[p + 1] = image.data[p + 2] = 20;
    }
  }
  return { rgba: image.data as unknown as Uint8ClampedArray, width, height };
}

const cases = makeLabCases(40).slice(0, 20); // 20 reports, every layout twice, five with a planted mistake

describe("eval 9.8: reading report pictures with the real OCR", () => {
  it(
    "reads 85% or more of the values and marks no wrong value as ready",
    async () => {
      const worker = await createWorker("eng", 1, {
        langPath: "node_modules/@tesseract.js-data/eng/4.0.0_best_int",
        gzip: true,
        cacheMethod: "none",
      });
      await worker.setParameters({ ...OCR_PARAMS } as never);
      const lines = new Map<string, string[]>();
      for (const [i, c] of cases.entries()) {
        const { rgba, width, height } = drawReport(c, LOOKS[i % LOOKS.length], 100 + i);
        const { grey } = prepare(greyFromRgba(rgba, width, height));
        const canvas = createCanvas(width, height);
        const ctx = canvas.getContext("2d");
        const out = ctx.createImageData(width, height);
        out.data.set(rgbaFromGrey(grey));
        ctx.putImageData(out, 0, 0);
        const { data } = await worker.recognize(canvas.toBuffer("image/png"), {}, { blocks: true });
        lines.set(c.id, layoutLines(piecesFromPage(data as never)));
      }
      await worker.terminate();
      const result = score(cases, (c) => lines.get(c.id) ?? []);
      for (let look = 0; look < LOOKS.length; look++) {
        const mine = cases.filter((_, i) => i % LOOKS.length === look);
        const r = score(mine, (c) => lines.get(c.id) ?? []);
        process.stdout.write(`[look ${look} ${JSON.stringify(LOOKS[look])}] ${r.read}/${r.truth}\n`);
      }
      process.stdout.write(`\n[eval 9.8 photos] ${result.read}/${result.truth} values read, ${result.exact} with the unit as well (${((100 * result.read) / result.truth).toFixed(1)}%), wrong-unit or spurious rows marked ready ${result.wrongReady}, digits misread into another real value ${result.misread}, planted mistakes asked ${result.plantedAsked}/${result.plantedTotal}\n${result.misses.slice(0, 60).join("\n")}\n`);
      expect(result.read / result.truth).toBeGreaterThanOrEqual(0.85);
      expect(result.wrongReady).toBe(0);
      expect(result.plantedAsked).toBe(result.plantedTotal);
    },
    900_000,
  );
});
