import { describe, expect, it } from "vitest";
import { denoise, flatten, greyFromRgba, otsu, prepare, rgbaFromGrey, rotate, sharpen, skewAngle, stretch, type Grey } from "./imagePrep";

/** A page of text rows: dark bars on white paper. */
function page(width = 600, height = 420): Grey {
  const data = new Uint8ClampedArray(width * height).fill(235);
  for (let row = 0; row < 12; row++) {
    const top = 30 + row * 30;
    const end = 120 + ((row * 97) % 380);
    for (let y = top; y < top + 9; y++) for (let x = 40; x < end; x++) if ((x - 40) % 14 < 10) data[y * width + x] = 30;
  }
  return { data, width, height };
}

describe("preparing a photo", () => {
  it("finds the tilt of a page and straightens it", () => {
    const tilted = rotate(page(), 3);
    const found = skewAngle(tilted);
    expect(Math.abs(Math.abs(found) - 3)).toBeLessThanOrEqual(0.6);
    expect(skewAngle(rotate(tilted, found))).toBeLessThanOrEqual(0.6);
  });
  it("leaves a level page alone", () => {
    expect(skewAngle(page())).toBe(0);
  });
  it("gives up quietly on an empty page", () => {
    expect(skewAngle({ data: new Uint8ClampedArray(100 * 100).fill(255), width: 100, height: 100 })).toBe(0);
  });
  it("removes single specks and keeps the text", () => {
    const g = page();
    const speck = g.data.slice();
    speck[5 * g.width + 5] = 0;
    speck[200 * g.width + 590] = 0;
    const clean = denoise({ ...g, data: speck });
    expect(clean.data[5 * g.width + 5]).toBeGreaterThan(200);
    expect(clean.data[35 * g.width + 44]).toBeLessThan(80);
  });
  it("evens out a shadow across the page", () => {
    const g = page();
    const shaded = new Uint8ClampedArray(g.data.length);
    for (let y = 0; y < g.height; y++) for (let x = 0; x < g.width; x++) shaded[y * g.width + x] = g.data[y * g.width + x] * (1 - 0.5 * (x / g.width));
    const flat = flatten({ ...g, data: shaded });
    const paper = (px: number) => flat.data[2 * g.width + px];
    expect(Math.abs(paper(10) - paper(590))).toBeLessThan(25);
  });
  it("splits ink from paper", () => {
    const t = otsu(page());
    expect(t).toBeGreaterThanOrEqual(30);
    expect(t).toBeLessThan(235);
  });
  it("stretches and sharpens without leaving the 0 to 255 range, and turns grey to pixels and back", () => {
    const g = sharpen(stretch(page()));
    expect(g.data.every((v) => v >= 0 && v <= 255)).toBe(true);
    const rgba = rgbaFromGrey(g);
    expect(rgba).toHaveLength(g.data.length * 4);
    expect(greyFromRgba(rgba, g.width, g.height).data[1000]).toBeCloseTo(g.data[1000], 0);
  });
  it("runs the whole preparation and reports the tilt it removed", () => {
    const { grey, angle } = prepare(rotate(page(), -2.5));
    expect(grey.width).toBe(600);
    expect(Math.abs(Math.abs(angle) - 2.5)).toBeLessThanOrEqual(0.6);
  });
});
