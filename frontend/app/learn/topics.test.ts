import * as React from "react";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";

// vitest compiles JSX with the classic runtime, so components expect `React` in scope.
(globalThis as { React?: typeof React }).React = React;

import { LEARN_NOTE, TOPICS, findTopic, learnRobots } from "./topics";
import { Article } from "./Article";

const allText = (t: (typeof TOPICS)[number]) => [t.title, t.lead, ...t.sections.flatMap((s) => [s.h, ...s.items]), ...t.see].join("\n");
const trusted = (JSON.parse(readFileSync(join(__dirname, "../../../backend/rag_sources.json"), "utf8")) as { base_url: string; enabled: boolean }[]).filter((s) => s.enabled).map((s) => new URL(s.base_url).host.replace(/^www\./, ""));

afterEach(() => vi.unstubAllEnvs());

describe("evidence pages", () => {
  it("are 10 to 15 with unique readable addresses", () => {
    expect(TOPICS.length).toBeGreaterThanOrEqual(10);
    expect(TOPICS.length).toBeLessThanOrEqual(15);
    expect(new Set(TOPICS.map((t) => t.slug)).size).toBe(TOPICS.length);
    for (const t of TOPICS) expect(t.slug).toMatch(/^[a-z0-9]+(-[a-z0-9]+)*$/);
    expect(findTopic("sleep")?.title).toMatch(/Sleep/);
    expect(findTopic("nope")).toBeUndefined();
  });

  it.each(TOPICS.map((t) => [t.slug, t] as const))("%s cites only sources from the verified library, over https", (_slug, t) => {
    expect(t.sources.length).toBeGreaterThan(0);
    for (const s of t.sources) {
      const url = new URL(s.url);
      expect(url.protocol).toBe("https:");
      expect(trusted.some((host) => url.host.replace(/^www\./, "") === host || url.host.endsWith(`.${host}`)), `${s.url} is not on the allow-list`).toBe(true);
      expect(s.name.length).toBeGreaterThan(5);
    }
    expect(t.see.length).toBeGreaterThan(0);
    expect(t.sections.length).toBeGreaterThanOrEqual(2);
  });

  it.each(TOPICS.map((t) => [t.slug, t] as const))("%s keeps the copy rules: no em-dash, no dose, no diagnosis or advice to you", (_slug, t) => {
    const text = allText(t);
    expect(text).not.toContain("—");
    expect(text).not.toMatch(/\b\d+(\.\d+)?\s?(mg|mcg|µg|iu|ml|g)\b/i);                       // no amounts to take
    expect(text).not.toMatch(/\b(you have|you probably|you are deficient|you should take|take \d|diagnos)/i);
    expect(text).not.toMatch(/\b(cure|treats?|prevents? disease|guarantee)\b/i);
  });

  it("send a person in a possible emergency to 112, and a person in distress to Tele-MANAS", () => {
    expect(allText(findTopic("blood-pressure")!)).toContain("emergency. In India call 112");
    expect(allText(findTopic("stress")!)).toMatch(/Tele-MANAS on 14416/);
  });

  it("carry the not-a-diagnosis line and the citations on every page", () => {
    for (const t of TOPICS) {
      const html = renderToStaticMarkup(createElement(Article, { topic: t }));
      expect(html).toContain(LEARN_NOTE);
      expect(html).toContain("Sources");
      for (const s of t.sources) expect(html).toContain(`href="${s.url}"`);
      expect(html).toContain("When to talk to a health professional");
    }
  });
});

describe("who may index a page", () => {
  it("nobody until the site is open AND the page is reviewed", () => {
    vi.stubEnv("NEXT_PUBLIC_ALLOW_INDEXING", "true");
    expect(learnRobots(true)).toEqual({ index: true, follow: true });
    expect(learnRobots(false)).toEqual({ index: false, follow: false });
    vi.stubEnv("NEXT_PUBLIC_ALLOW_INDEXING", "false");
    expect(learnRobots(true)).toEqual({ index: false, follow: false });
  });
});
