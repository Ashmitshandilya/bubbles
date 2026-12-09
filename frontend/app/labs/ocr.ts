// Reads a photo of a report on the phone. The picture is straightened and cleaned (imagePrep.ts), then read by tesseract.js using files this
// site serves itself (/reader, see scripts/copy-reader-assets.mjs). Nothing is uploaded and nothing is kept: the picture and the words live in
// this tab's memory until the person saves the rows they confirmed. tesseract.js is loaded only when the person taps "Read a report".

import { greyFromRgba, prepare, rgbaFromGrey } from "./imagePrep";
import { layoutLines } from "./labParse";
import { OCR_PAGE_WIDTH, OCR_PARAMS, piecesFromPage, type ReadPage } from "./ocrWords";

export type OcrStatus = (text: string, progress: number) => void;

/** A file the person picked as pixels, upright, no wider than the reader needs (and not much smaller). */
async function pixelsOf(file: Blob): Promise<ImageData> {
  const bitmap = await createImageBitmap(file, { imageOrientation: "from-image" });
  const scale = Math.min(1.5, OCR_PAGE_WIDTH / bitmap.width);
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(bitmap.width * scale);
  canvas.height = Math.round(bitmap.height * scale);
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  if (!ctx) throw new Error("no canvas");
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();
  return ctx.getImageData(0, 0, canvas.width, canvas.height);
}

/** Reads one or more pictures (a photo, or the pages of a scanned PDF) into lines of text. */
export async function readPictures(sources: (Blob | ImageData)[], onStatus: OcrStatus): Promise<string[]> {
  const { createWorker } = await import("tesseract.js");
  let current = 0;
  const worker = await createWorker("eng", 1, {
    workerPath: "/reader/worker.min.js",
    corePath: "/reader/core",
    langPath: "/reader/lang",
    gzip: true,
    workerBlobURL: false,
    cacheMethod: "none",
    logger: (m) => {
      if (m.status === "recognizing text") onStatus(`Reading page ${current + 1} of ${sources.length}`, m.progress);
    },
  });
  try {
    await worker.setParameters({ ...OCR_PARAMS } as never);
    const lines: string[] = [];
    for (; current < sources.length; current++) {
      onStatus(`Straightening page ${current + 1} of ${sources.length}`, 0);
      const source = sources[current];
      const pixels = source instanceof Blob ? await pixelsOf(source) : source;
      const { grey } = prepare(greyFromRgba(pixels.data, pixels.width, pixels.height));
      const canvas = document.createElement("canvas");
      canvas.width = grey.width;
      canvas.height = grey.height;
      const ctx = canvas.getContext("2d");
      if (!ctx) throw new Error("no canvas");
      const out = ctx.createImageData(grey.width, grey.height);
      out.data.set(rgbaFromGrey(grey));
      ctx.putImageData(out, 0, 0);
      const { data } = await worker.recognize(canvas, {}, { blocks: true });
      lines.push(...layoutLines(piecesFromPage(data as unknown as ReadPage)));
    }
    return lines;
  } finally {
    await worker.terminate();
  }
}
