import { describe, expect, it } from "vitest";
import { buildScreens, readWrapped, step, swipeDirection, tapDirection, SHARE_FIELDS } from "./story";

const stat = (label: string, extra: object = {}) => ({ label, number: null, unit: null, text: null, ...extra });
const card = (id: string) => ({ id, kicker: "Kicker", lead: stat("Lead", { number: 12, unit: "days" }), line: "A line.", stats: [], items: [], note: null });
const ready = { state: "ready", year: 2026, kind: "year", weeks: null, title: "Your 2026 with Bubbles", cards: [card("days"), card("month")], share: { days_with_bubbles: 12, logging_days: 9, secret: "kg" } };

describe("reading the server's answer", () => {
  it("reads a ready page and keeps only the share fields on the allow-list", () => {
    const w = readWrapped(ready)!;
    expect(w.state).toBe("ready");
    expect(w.cards.map((c) => c.id)).toEqual(["days", "month"]);
    expect(w.share).toEqual({ days_with_bubbles: 12, logging_days: 9 });
    expect([...SHARE_FIELDS]).toEqual(["days_with_bubbles", "logging_days", "active_month", "longest_run"]);
  });
  it("leaves out a card it cannot read instead of guessing", () => {
    const w = readWrapped({ ...ready, cards: [card("days"), { id: "broken" }, { ...card("x"), line: "" }, "nope"] })!;
    expect(w.cards.map((c) => c.id)).toEqual(["days"]);
  });
  it("gives a page that is not ready no cards, and rejects what is not a page", () => {
    expect(readWrapped({ ...ready, state: "hold" })!.cards).toEqual([]);
    expect(readWrapped({ state: "mystery" })).toBeNull();
    expect(readWrapped(null)).toBeNull();
    expect(readWrapped([])).toBeNull();
  });
});

describe("the screens", () => {
  it("are an intro, one per card and a finale", () => {
    const screens = buildScreens(readWrapped(ready)!);
    expect(screens.map((s) => s.id)).toEqual(["intro", "days", "month", "finale"]);
  });
  it("are none when the page is not ready or has no cards", () => {
    expect(buildScreens(readWrapped({ ...ready, state: "thin" })!)).toEqual([]);
    expect(buildScreens(readWrapped({ ...ready, cards: [] })!)).toEqual([]);
  });
  it("say 'start' not 'year' to someone in their first weeks, and use no dash in the words", () => {
    const screens = buildScreens(readWrapped({ ...ready, kind: "first_weeks", weeks: 6, title: "Your first 6 weeks with Bubbles" })!);
    const text = screens.flatMap((s) => (s.kind === "card" ? [] : [s.title, s.line])).join(" ");
    expect(text).toContain("your start");
    expect(text).not.toMatch(/[–—]/);
  });
});

describe("moving", () => {
  it("steps and stops at both ends", () => {
    expect(step(0, 5, -1)).toBe(0);
    expect(step(4, 5, 1)).toBe(4);
    expect(step(2, 5, 1)).toBe(3);
  });
  it("sends the left third back and the rest forward", () => {
    expect(tapDirection(110, 100, 400)).toBe(-1);
    expect(tapDirection(300, 100, 400)).toBe(1);
    expect(tapDirection(300, 100, 0)).toBe(1);
  });
  it("needs a real swipe, or a flick", () => {
    expect(swipeDirection(-80, 0)).toBe(1);
    expect(swipeDirection(80, 0)).toBe(-1);
    expect(swipeDirection(-10, -600)).toBe(1);
    expect(swipeDirection(-10, 100)).toBe(0);
  });
});
