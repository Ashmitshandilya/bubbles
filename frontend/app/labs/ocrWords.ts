// Words with their place on the picture, from what the reader returns. Shared by the phone (ocr.ts) and the eval.

import type { Piece } from "./labParse";

type Box = { x0: number; y0: number; x1: number; y1: number };
type ReadWord = { text: string; confidence?: number; bbox: Box };
export type ReadPage = { blocks?: { paragraphs: { lines: { words: ReadWord[] }[] }[] }[] | null };

/** Every word the reader found with some confidence, as a piece on the page. */
export function piecesFromPage(page: ReadPage): Piece[] {
  const out: Piece[] = [];
  for (const block of page.blocks ?? [])
    for (const para of block.paragraphs)
      for (const line of para.lines)
        for (const word of line.words) {
          const text = word.text.trim();
          if (!text || (word.confidence ?? 100) < 25) continue;
          out.push({ text, x: word.bbox.x0, y: word.bbox.y0, w: word.bbox.x1 - word.bbox.x0, h: word.bbox.y1 - word.bbox.y0 });
        }
  return out;
}

/** How the reader is set: "sparse text" finds each word wherever it sits (best for tables on a photographed page, measured in eval 9.8), spaces kept.
 *  The page size is stated (a photo carries none), so the engine does not guess it and log a warning on every read. */
export const OCR_PARAMS = { tessedit_pageseg_mode: "11", preserve_interword_spaces: "1", user_defined_dpi: "300" } as const;
/** Photos are scaled so the page is about this wide before reading (the eval's pictures are 1500 wide with 24 px text). */
export const OCR_PAGE_WIDTH = 1600;
