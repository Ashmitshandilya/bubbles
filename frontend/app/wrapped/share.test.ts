import { describe, expect, it } from "vitest";
import { CARD, cardTexts, drawShareCard, shareLines, type Ctx, type Palette } from "./share";
import { SHARE_FIELDS, readWrapped } from "./story";

const PALETTE: Palette = { bg: "bg", ink: "ink", muted: "muted", accent: "accent", blue: "blue", pink: "pink", ice: "ice", font: "Display", body: "Body" };
// A poisoned answer: the server's share block plus things that must never reach a card.
const POISON = { days_with_bubbles: 120, logging_days: 99, active_month: "March", longest_run: 14, weight_kg: 83.7, calories: 1873, mood: "low", symptom: "headache", medicine: "x", rank: "top 5%", talks: 40 };

function paint(title: string, lines: ReturnType<typeof shareLines>) {
  const said: string[] = [];
  const noop = () => {};
  const ctx: Ctx = {
    fillStyle: "", strokeStyle: "", font: "", textAlign: "", textBaseline: "", shadowColor: "", shadowBlur: 0, lineWidth: 0, globalAlpha: 1,
    fillRect: noop, beginPath: noop, arc: noop, fill: noop, stroke: noop, save: noop, restore: noop,
    fillText: (text) => void said.push(text),
    measureText: () => ({ width: 10 }),
    createRadialGradient: () => ({ addColorStop: noop }),
  };
  drawShareCard(ctx, title, lines, PALETTE);
  return said;
}

describe("the share card", () => {
  it("takes only allow-listed facts, in a fixed order, whatever else the answer holds", () => {
    const lines = shareLines({ share: POISON as never });
    expect(lines.map((l) => l.field)).toEqual([...SHARE_FIELDS]);
    expect(lines.map((l) => l.value)).toEqual(["120", "99", "March", "14"]);
  });
  it("leaves out a fact the answer does not have, and holds no line when there is none", () => {
    expect(shareLines({ share: { days_with_bubbles: 30 } }).map((l) => l.field)).toEqual(["days_with_bubbles"]);
    expect(shareLines({ share: {} })).toEqual([]);
    expect(shareLines({ share: { days_with_bubbles: Number.NaN, active_month: "  " } as never })).toEqual([]);
  });
  it("paints only the brand, the title, the allow-listed facts and the site", () => {
    const lines = shareLines({ share: POISON as never });
    const said = paint("Your 2026 with Bubbles", lines);
    expect([...said].sort()).toEqual(cardTexts("Your 2026 with Bubbles", lines).sort());
    const all = said.join(" ").toLowerCase();
    for (const bad of ["83.7", "1873", "kg", "calor", "mood", "symptom", "medic", "top 5", "headache", "talks", "40"]) expect(all).not.toContain(bad);
    expect(all).not.toMatch(/[–—]/);
  });
  it("the allow-list comes through the reader too", () => {
    const w = readWrapped({ state: "ready", title: "t", cards: [], share: POISON })!;
    expect(Object.keys(w.share).sort()).toEqual([...SHARE_FIELDS].sort());
  });
  it("is a phone story image", () => {
    expect(CARD).toEqual({ width: 1080, height: 1920 });
  });
});
