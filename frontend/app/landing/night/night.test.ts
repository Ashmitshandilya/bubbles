import * as React from "react";
import { readFileSync } from "node:fs";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { CHAPTERS } from "./data";

// vitest compiles JSX with the classic runtime (tsconfig has jsx: "preserve"), so components expect `React` in scope.
(globalThis as { React?: typeof React }).React = React;

// next/font only exists inside a Next build; the class name it hands back does not change the markup under test.
vi.mock("next/font/google", () => ({ Anybody: () => ({ variable: "font-slant" }) }));

const css = readFileSync(new URL("./night.css", import.meta.url), "utf8");

async function html(): Promise<string> {
  const { NightStory } = await import("./NightStory");
  return renderToStaticMarkup(createElement(NightStory));
}

describe("the night story as the server sends it (what a crawler, a reader and a visitor without scripts get)", () => {
  it("has the headline as real text, one h1, and every chapter in order", async () => {
    const page = await html();
    expect(page.match(/<h1[\s>]/g)).toHaveLength(1);
    expect(page).toContain("Your body keeps receipts.");
    let at = -1;
    for (const c of CHAPTERS) {
      const found = page.indexOf(`id="${c.id}"`);
      expect(found, `chapter ${c.id} is missing`).toBeGreaterThan(at);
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
    const visible = page.replace(/<script[\s\S]*?<\/script>/g, "").replace(/<style[\s\S]*?<\/style>/g, "").replace(/<[^>]+>/g, " ");
    expect(visible).not.toMatch(/[–—]/);
    for (const img of page.match(/<img\b[^>]*>/g) ?? []) expect(img).toMatch(/\balt=/);
  });

  it("answers the one question with the sample card, safety line included", async () => {
    const page = await html();
    expect(page).toContain("Why today? · sample data");
    expect(page).toContain("Sudden or severe? Do not wait for an app. In India, call 112.");
  });

  it("has no chained bubbles", async () => {
    expect(await html()).not.toMatch(/chain/i);
  });

  it("says Bubbles never diagnoses and shows the emergency line", async () => {
    const page = await html();
    expect(page).toContain("It never diagnoses.");
    expect(page).toContain("In an emergency in India, call 112.");
  });

  it("names every sample number as sample data", async () => {
    expect(await html()).toContain("Numbers on this page are sample data.");
  });
});

describe("night.css", () => {
  it("takes every text colour from the Night Scan tokens, so the token contrast test (scan-tokens.test.ts) covers it", () => {
    const literal = [...css.matchAll(/(^|[;{\s])color:\s*(#[0-9a-f]{3,8}|rgba?\()/gi)];
    expect(literal.map((m) => m[0].trim())).toEqual([]);
  });

  it("switches every animation off for reduced motion", () => {
    expect(css).toMatch(/prefers-reduced-motion: reduce\)[^}]*animation: none !important/);
  });

  it("has no blur filter on the aurora or the page layers (plan 3.2: gradients only)", () => {
    expect(css).not.toMatch(/filter:\s*blur\(/);
  });
});

describe("public/models/body-scan.glb (the landing's x-ray body)", () => {
  const glb = readFileSync(new URL("../../../public/models/body-scan.glb", import.meta.url));
  const json = JSON.parse(glb.subarray(20, 20 + glb.readUInt32LE(12)).toString("utf8")) as { extensionsRequired?: string[] };

  it("needs no decoder: only KHR_mesh_quantization (meshopt and Draco are WebAssembly, which the site's CSP does not allow)", () => {
    expect(json.extensionsRequired ?? []).toEqual(["KHR_mesh_quantization"]);
  });

  it("stays under 2.5 MB (the original body.glb is 5.9 MB)", () => {
    expect(glb.length).toBeLessThan(2_500_000);
  });
});
