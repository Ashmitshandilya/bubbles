import { describe, expect, it } from "vitest";
import { moonLit, moonPhase } from "./moon";

describe("moon", () => {
  it("is new on the reference new moon and full about two weeks later", () => {
    const newMoon = Date.UTC(2000, 0, 6, 18, 14);
    expect(moonPhase(newMoon)).toBeCloseTo(0, 5);
    expect(moonLit(moonPhase(newMoon))).toBeCloseTo(0, 5);
    const full = newMoon + 14.765 * 864e5;
    expect(moonLit(moonPhase(full))).toBeGreaterThan(0.99);
  });
  it("matches a known full moon (24 Dec 2026 is near the full moon of 24 Dec)", () => {
    expect(moonLit(moonPhase(Date.UTC(2026, 11, 24, 1, 0)))).toBeGreaterThan(0.95);
  });
  it("stays in 0 to 1 for dates before the reference", () => {
    const p = moonPhase(Date.UTC(1969, 6, 20));
    expect(p).toBeGreaterThanOrEqual(0);
    expect(p).toBeLessThan(1);
  });
});
