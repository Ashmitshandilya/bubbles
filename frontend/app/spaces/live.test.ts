import { describe, expect, it } from "vitest";
import { readBundle } from "../dashboard/dashboard/bundle";
import { liveLines } from "./live";

const NOW = new Date(2026, 11, 26, 12);

describe("live lines", () => {
  it("says nothing where nothing was logged", () => {
    expect(liveLines(readBundle({ trackers: { mood: { entries: [] }, activity: { entries: [] } }, visits: { entries: [] } }), NOW)).toEqual({});
  });
  it("reads the latest mood and the next visit", () => {
    const lines = liveLines(readBundle({ trackers: { mood: { entries: [{ id: "a", date: "2026-12-25", mood: 6 }] } }, visits: { entries: [{ id: "v", date: "2026-12-29" }] } }), NOW);
    expect(lines.mind).toBe("Mood last logged yesterday.");
    expect(lines.care).toMatch(/^Next visit /);
  });
});
