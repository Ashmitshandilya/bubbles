import { describe, expect, it } from "vitest";
import { chartSummary, isAppPath, parseBlocks, sparkSegments } from "./blocks";

const days = (vals: Array<number | null>) => vals.map((value, i) => ({ date: `2026-12-0${i + 1}`, value }));
const chart = (vals: Array<number | null>) => ({ type: "chart", series: "sleep", label: "Sleep", unit: "h", points: days(vals) });

describe("reply blocks", () => {
  it("keeps the four known kinds and drops everything else", () => {
    const out = parseBlocks([
      chart([7, 6, null, 8, 7]),
      { type: "save", event_id: "e1", label: "Headache, mild" },
      { type: "link", label: "Open Sleep", href: "/sleep" },
      { type: "sure", level: "good", text: "Based on 4 of the last 7 days you logged." },
      { type: "script", src: "x" },
      "junk",
    ]);
    expect(out.map((b) => b.type)).toEqual(["chart", "save", "link", "sure"]);
  });
  it("refuses a link that leaves the app and a chart with fewer than three logged days", () => {
    expect(parseBlocks([{ type: "link", label: "x", href: "https://evil.example" }, { type: "link", label: "x", href: "//evil.example" }])).toEqual([]);
    expect(isAppPath("/sleep")).toBe(true);
    expect(parseBlocks([chart([7, null, null, 6])])).toEqual([]);
  });
  it("is empty for old messages and odd input", () => {
    expect(parseBlocks(undefined)).toEqual([]);
    expect(parseBlocks({})).toEqual([]);
  });
  it("breaks the line at a missing day and says the gaps in words", () => {
    const [c] = parseBlocks([chart([7, 6, null, 8, 7])]);
    if (c.type !== "chart") throw new Error("chart expected");
    expect(sparkSegments(c).map((s) => s.length)).toEqual([2, 2]);
    expect(chartSummary(c)).toBe("Sleep, last 5 days: 4 logged, from 6 to 8 h. 1 day not logged.");
  });
});
