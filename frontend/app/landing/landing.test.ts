import * as React from "react";
import { readFileSync } from "node:fs";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

// vitest compiles JSX with the classic runtime (tsconfig has jsx: "preserve"), so components expect `React` in scope.
(globalThis as { React?: typeof React }).React = React;

const css = readFileSync(new URL("./landing.css", import.meta.url), "utf8");

async function html(): Promise<string> {
  const { Landing } = await import("./Landing");
  return renderToStaticMarkup(createElement(Landing));
}

describe("the landing as the server sends it (what a crawler, a reader and a visitor without scripts get)", () => {
  it("has the question as real text, one h1, and every section in order", async () => {
    const page = await html();
    expect(page.match(/<h1[\s>]/g)).toHaveLength(1);
    expect(page.replace(/<[^>]+>/g, "")).toContain("Why do I feel like this today?");
    let at = -1;
    for (const id of ["hero", "how", "features", "trust", "start"]) {
      const found = page.indexOf(`id="${id}"`);
      expect(found, `section ${id} is missing`).toBeGreaterThan(at);
      at = found;
    }
  });

  it("has a skip link, a main landmark, and links to the public pages and the privacy notice", async () => {
    const page = await html();
    expect(page).toContain('href="#main"');
    expect(page).toContain('id="main"');
    for (const href of ["/features", "/safety", "/android", "/privacy", "/terms", "/login?mode=signup"]) expect(page).toContain(`href="${href}"`);
  });

  it("puts no em-dash or en-dash in visible text and no image without an alt", async () => {
    const page = await html();
    const visible = page.replace(/<[^>]+>/g, " ");
    expect(visible).not.toMatch(/[–—]/);
    for (const img of page.match(/<img\b[^>]*>/g) ?? []) expect(img).toMatch(/\balt=/);
  });

  it("says Bubbles never diagnoses, shows the emergency line and names sample numbers as sample data", async () => {
    const page = await html();
    expect(page).toContain("It never diagnoses.");
    expect(page).toContain("In an emergency in India, call 112.");
    expect(page).toContain("Numbers on this page are sample data.");
  });

  it("needs no canvas: the page is HTML, CSS and SVG, which is what keeps it smooth", async () => {
    expect(await html()).not.toContain("<canvas");
  });
});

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
