import { describe, expect, it } from "vitest";
import { buildRing } from "./dayring";
import type { Loadable, TrackerResponse } from "./types";

const now = new Date(2026, 11, 31, 9, 30);
const today = new Date(2026, 11, 31, 8, 0).toISOString();
const ready = (entries: TrackerResponse["entries"]): Loadable<TrackerResponse> => ({ status: "ready", data: { entries } });
const none = ready([]);

describe("buildRing", () => {
  it("counts what is in today and names the gaps in words", () => {
    const ring = buildRing({ sleep: ready([{ id: "s", date: "2026-12-31", duration: 7 }]), hydration: ready([{ id: "w", date: today, volume: 250 }]), mood: none, activity: none, nutrition: none }, now);
    expect(ring.done).toBe(2);
    expect(ring.total).toBe(5);
    expect(ring.percent).toBe(40);
    expect(ring.words).toBe("Sleep and water in. Not logged yet: mood, movement and meals.");
    expect(ring.next).toBe("mood");
  });
  it("never scolds an empty day and offers one tap", () => {
    const ring = buildRing({ sleep: none, hydration: none, mood: none, activity: none, nutrition: none }, now);
    expect(ring.percent).toBe(0);
    expect(ring.words).toBe("Nothing logged yet today. One tap starts it.");
    expect(ring.next).toBe("sleep");
  });
  it("leaves a tracker that could not be read out of the share instead of counting it as missed", () => {
    const ring = buildRing({ sleep: { status: "error" }, hydration: ready([{ id: "w", date: today, volume: 250 }]), mood: none, activity: none, nutrition: none }, now);
    expect(ring.total).toBe(4);
    expect(ring.percent).toBe(25);
    expect(ring.parts[0].state).toBe("unknown");
  });
  it("does not count yesterday", () => {
    const ring = buildRing({ sleep: none, hydration: ready([{ id: "w", date: new Date(2026, 11, 30, 20).toISOString(), volume: 500 }]), mood: none, activity: none, nutrition: none }, now);
    expect(ring.done).toBe(0);
  });
  it("says so when every log is in", () => {
    const e = (extra: object) => ready([{ id: "x", date: today, ...extra }]);
    const ring = buildRing({ sleep: e({ duration: 7 }), hydration: e({ volume: 250 }), mood: e({ mood: 8 }), activity: e({ duration: 20 }), nutrition: e({ description: "Usual breakfast" }) }, now);
    expect(ring.percent).toBe(100);
    expect(ring.next).toBeNull();
    expect(ring.words).toBe("All 5 logged today.");
  });
  it("waits quietly while nothing has arrived", () => {
    const loading = { status: "loading" } as const;
    const ring = buildRing({ sleep: loading, hydration: loading, mood: loading, activity: loading, nutrition: loading }, now);
    expect(ring.percent).toBeNull();
    expect(ring.words).toBe("Reading today…");
  });
});
