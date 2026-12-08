import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { DURATION, EASE_SCAN, EASE_SETTLE, PRESS_SCALE, SPRING_SQUISH, SPRING_UI, isPausedRoot } from "./scan-motion";

const css = readFileSync(new URL("../tokens.css", import.meta.url), "utf8");
const cssValue = (name: string) => new RegExp(`${name}:\\s*([^;]+);`).exec(css)?.[1].trim();

describe("scan motion tokens", () => {
  it("match the CSS easings", () => {
    expect(cssValue("--ease-scan")).toBe(`cubic-bezier(${EASE_SCAN.join(", ")})`);
    expect(cssValue("--ease-settle")).toBe(`cubic-bezier(${EASE_SETTLE.join(", ")})`);
  });

  it("match the CSS durations", () => {
    expect(cssValue("--scan-dur-tap")).toBe(`${DURATION.tap * 1000}ms`);
    expect(cssValue("--scan-dur-sheet")).toBe(`${DURATION.sheet * 1000}ms`);
    expect(cssValue("--scan-dur-flight")).toBe(`${DURATION.flight * 1000}ms`);
  });

  it("keep to the plan's ranges", () => {
    expect(DURATION.flight).toBeGreaterThanOrEqual(0.6);
    expect(DURATION.flight).toBeLessThanOrEqual(0.9);
    expect(DURATION.sheet).toBeLessThanOrEqual(0.5);
    expect(SPRING_SQUISH.stiffness).toBe(400);
    expect(SPRING_SQUISH.damping).toBe(22);
    expect(SPRING_UI.bounce).toBeGreaterThanOrEqual(0.15);
    expect(SPRING_UI.bounce).toBeLessThanOrEqual(0.25);
    expect(PRESS_SCALE).toBeCloseTo(0.94);
  });

  it("reads the pause switch", () => {
    expect(isPausedRoot({ hasAttribute: (n: string) => n === "data-paused" })).toBe(true);
    expect(isPausedRoot({ hasAttribute: () => false })).toBe(false);
    expect(isPausedRoot(null)).toBe(false);
  });
});
