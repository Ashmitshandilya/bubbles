import { describe, expect, it } from "vitest";
import { catenaryLinks, linkCount2D, sagFor } from "./catenary2d";

describe("catenary2d", () => {
  const a = { x: 0, y: 0 };
  const b = { x: 100, y: 0 };
  it("lays n links, alternating ring and bar", () => {
    const links = catenaryLinks(a, b, 8);
    expect(links).toHaveLength(8);
    expect(links.map((l) => l.kind)).toEqual(["ring", "bar", "ring", "bar", "ring", "bar", "ring", "bar"]);
  });
  it("hangs: the middle is lower (larger y) than the ends", () => {
    const links = catenaryLinks(a, b, 9);
    expect(links[4].y).toBeGreaterThan(links[0].y);
    expect(links[4].y).toBeGreaterThan(links[8].y);
  });
  it("spaces links evenly along the curve", () => {
    const links = catenaryLinks(a, b, 10);
    const gaps = links.slice(1).map((l, i) => Math.hypot(l.x - links[i].x, l.y - links[i].y));
    const mean = gaps.reduce((s, g) => s + g, 0) / gaps.length;
    for (const g of gaps) expect(Math.abs(g - mean) / mean).toBeLessThan(0.12);
  });
  it("stays between the two bubble edges", () => {
    const links = catenaryLinks(a, b, 10);
    for (const l of links) {
      expect(l.x).toBeGreaterThan(0);
      expect(l.x).toBeLessThan(100);
    }
  });
  it("has no sag when there is no slack", () => {
    expect(sagFor(100, 1)).toBe(0);
    expect(linkCount2D(a, b, 10)).toBe(11);
    expect(linkCount2D(a, { x: 10, y: 0 }, 10)).toBe(5);
  });
});
