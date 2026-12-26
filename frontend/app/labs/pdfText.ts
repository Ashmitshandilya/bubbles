// Reads a PDF on the phone. Most Indian labs send PDFs with a text layer, so the words are taken straight from it; a scanned PDF (pictures
// of pages) is drawn to a picture and read like a photo (see ocr.ts). The file is never uploaded. pdfjs-dist is loaded only when the person
// taps "Read a report", and its worker is served from /reader (scripts/copy-reader-assets.mjs). Both are pdf.js's "legacy" build with
// one fill (pdfFill.js): the usual build needs a browser newer than many phones have, and fails there before reading a word.

import { layoutLines, type Piece } from "./labParse";
import "./pdfFill.js";

const MAX_PAGES = 12;
/** A text layer with fewer letters than this is a scan with a few stray marks, not a typed report. */
const MIN_LETTERS = 80;

export type PdfRead = { kind: "text"; lines: string[] } | { kind: "scan"; pages: ImageData[] };

type TextItem = { str: string; transform: number[]; width: number; height: number };

/** Text items of one page as pieces, top of the page first. `top` flips the PDF's bottom-up y into a top-down one. */
export function piecesFromItems(items: TextItem[], pageHeight: number): Piece[] {
  return items
    .filter((i) => typeof i.str === "string" && i.str.trim() !== "")
    .map((i) => {
      const h = i.height || Math.abs(i.transform[3]) || 10;
      return { text: i.str, x: i.transform[4], y: pageHeight - i.transform[5] - h, w: i.width, h };
    });
}

export async function readPdf(file: Blob, onPage?: (done: number, total: number) => void): Promise<PdfRead> {
  const pdfjs = await import("pdfjs-dist/legacy/build/pdf.mjs");
  pdfjs.GlobalWorkerOptions.workerSrc = "/reader/pdf.worker.min.mjs";
  const task = pdfjs.getDocument({ data: new Uint8Array(await file.arrayBuffer()) });
  const doc = await task.promise;
  try {
    const total = Math.min(doc.numPages, MAX_PAGES);
    const lines: string[] = [];
    for (let n = 1; n <= total; n++) {
      const page = await doc.getPage(n);
      const view = page.getViewport({ scale: 1 });
      const content = await page.getTextContent();
      lines.push(...layoutLines(piecesFromItems(content.items as TextItem[], view.height)));
      onPage?.(n, total);
    }
    if (lines.join("").replace(/[^\p{L}]/gu, "").length >= MIN_LETTERS) return { kind: "text", lines };
    // no text layer: draw the first pages
    const pages: ImageData[] = [];
    for (let n = 1; n <= Math.min(total, 4); n++) {
      const page = await doc.getPage(n);
      const view = page.getViewport({ scale: 2 });
      const canvas = document.createElement("canvas");
      canvas.width = Math.round(view.width);
      canvas.height = Math.round(view.height);
      const ctx = canvas.getContext("2d");
      if (!ctx) break;
      await page.render({ canvas, canvasContext: ctx, viewport: view }).promise;
      pages.push(ctx.getImageData(0, 0, canvas.width, canvas.height));
    }
    return { kind: "scan", pages };
  } finally {
    void task.destroy();
  }
}
