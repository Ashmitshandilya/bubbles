import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const css = readFileSync(new URL("./landing.css", import.meta.url), "utf8");

describe("landing.css", () => {
  it("takes every colour from the palette in app/tokens.css, so day and night follow the one switch", () => {
    expect(css.replace(/\/\*[\s\S]*?\*\//g, "")).not.toMatch(/#[0-9a-f]{3,8}\b(?![^{]*\{)|rgba?\(/i);
  });

  it("switches every animation off for reduced motion", () => {
    expect(css).toMatch(/prefers-reduced-motion: reduce\)[^}]*animation: none !important/);
  });

  it("has no blur filter and no animation that runs on its own", () => {
    expect(css).not.toMatch(/filter:\s*blur\(/);
    expect(css).not.toMatch(/\binfinite\b/);
  });
});
