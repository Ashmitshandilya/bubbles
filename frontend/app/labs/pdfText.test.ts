import { describe, expect, it } from "vitest";
import { layoutLines } from "./labParse";
import { piecesFromItems } from "./pdfText";

const item = (str: string, x: number, y: number, width: number, height = 10) => ({ str, transform: [height, 0, 0, height, x, y], width, height });

describe("text items of a PDF page", () => {
  it("become lines, top of the page first, with the page's bottom-up y turned over", () => {
    const items = [item("13.2", 200, 700, 30), item("Haemoglobin", 20, 700, 90), item("Platelets", 20, 680, 60), item("250", 200, 680, 25), item("g/dL", 300, 700, 25)];
    expect(layoutLines(piecesFromItems(items, 800))).toEqual(["Haemoglobin  13.2  g/dL", "Platelets  250"]);
  });
  it("drops empty pieces", () => {
    expect(piecesFromItems([item("  ", 0, 0, 5), item("Hb", 0, 0, 10)], 800)).toHaveLength(1);
  });
});
