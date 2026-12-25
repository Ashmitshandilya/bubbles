import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { contrastRatio, type Hex } from "./colour";

/**
 * The app's palette in both looks (day: the pink block in :root; night: :root[data-appearance="dark"] laid over it), read from
 * app/tokens.css. Text tokens must reach 4.5:1 on the surfaces they sit on, so neither look can drift into unreadable.
 */
const css = readFileSync(new URL("../tokens.css", import.meta.url), "utf8");

function tokens(selector: string): Record<string, string> {
  const at = css.indexOf(selector);
  if (at < 0) throw new Error(`no ${selector} block in tokens.css`);
  const block = css.slice(at + selector.length, css.indexOf("\n}", at));
  return Object.fromEntries([...block.matchAll(/--([a-z-]+):\s*(#[0-9a-f]{6})/gi)].map((m) => [m[1], m[2]]));
}

const day = tokens("\n:root {\n  color-scheme: light;");
const night = { ...day, ...tokens('\n:root[data-appearance="dark"] {') };
const LOOKS: Record<string, Record<string, string>> = { day: { ...day, "on-brand": day["bubbles-white"] }, night: { ...night, "on-brand": night["color-text-on-brand"] } };

const SURFACES = ["bubbles-blush", "bubbles-white"];
const TEXT = ["bubbles-ink", "bubbles-ink-soft", "bubbles-ink-faint", "bubbles-pink-ink", "bubbles-pink-deep", "bubbles-grape", "bubbles-grape-deep", "bubbles-sun-deep", "bubbles-mint-deep", "bubbles-sky-deep", "bubbles-peach-deep", "bubbles-urgent", "bubbles-caution"];
const FILLS = ["bubbles-pink-ink", "bubbles-pink-deep", "bubbles-grape", "bubbles-grape-deep"];
const TINTS = ["pink", "grape", "sun", "mint", "sky", "peach"];

describe.each(Object.entries(LOOKS))("%s look", (_name, look) => {
  const ratio = (a: string, b: string) => contrastRatio(look[a] as Hex, look[b] as Hex);
  for (const surface of SURFACES) {
    it.each(TEXT)(`%s reads on ${surface}`, (text) => expect(ratio(text, surface)).toBeGreaterThanOrEqual(4.5));
  }
  it.each(FILLS)("text on a %s button reads", (fill) => expect(ratio("on-brand", fill)).toBeGreaterThanOrEqual(4.5));
  it.each(TINTS)("ink and the matching deep colour read on the %s tint", (tint) => {
    expect(ratio("bubbles-ink", `tint-${tint}`)).toBeGreaterThanOrEqual(4.5);
    expect(ratio(`bubbles-${tint}-deep`, `tint-${tint}`)).toBeGreaterThanOrEqual(4.5);
  });
});
