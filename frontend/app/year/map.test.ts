import { describe, expect, it } from "vitest";
import { nodePlaces } from "./map";

describe("focus map places", () => {
  it("starts at the top and keeps every pill inside the drawing", () => {
    const labels = ["Health", "Mind", "Relationships", "Learning", "Money", "Fitness"];
    const places = nodePlaces(labels);
    expect(places[0]).toMatchObject({ x: 180, y: 34 });
    for (const p of places) {
      expect(p.x - p.w / 2).toBeGreaterThanOrEqual(0);
      expect(p.x + p.w / 2).toBeLessThanOrEqual(360);
      expect(p.y - 15).toBeGreaterThanOrEqual(0);
      expect(p.y + 15).toBeLessThanOrEqual(240);
    }
  });

  it("draws nothing for no areas", () => {
    expect(nodePlaces([])).toEqual([]);
  });
});
