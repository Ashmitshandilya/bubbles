import { describe, expect, it } from "vitest";
import { bubbleSignals, readBundle } from "./bundle";
import type { SignalSummary } from "./today";

const summary = (over: Partial<SignalSummary>): SignalSummary => ({ slug: "sleep", logged: true, weekDays: 3, weekCount: 3, detail: "", bars: [0, 0.5, 0, 1, 0, 0, 0], value: "6h", ...over });

describe("readBundle", () => {
  it("turns a null part into a gap, not a guess", () => {
    const b = readBundle({ lede: { kind: "warm", text: "Hello." }, trackers: { sleep: { entries: [] }, mood: null }, visits: null, brief: null, nudges: null });
    expect(b.lede?.text).toBe("Hello.");
    expect(b.trackers.sleep).toBeDefined();
    expect(b.trackers.mood).toBeUndefined();
    expect(b.visits).toBeUndefined();
    expect(b.brief).toBeUndefined();
    expect(b.nudges).toEqual([]);
  });

  it("survives junk", () => {
    expect(readBundle(null).trackers).toEqual({});
    expect(readBundle("x").lede).toBeUndefined();
    expect(readBundle({ lede: { text: "" } }).lede).toBeUndefined();
  });

  it("reads the maintenance notice the owner chose, and nothing when there is none", () => {
    expect(readBundle({ notice: { id: "maintenance", text: "A short pause is planned." } }).notice).toBe("A short pause is planned.");
    expect(readBundle({ notice: null }).notice).toBeUndefined();
  });

  it("shows the wind-down row only when the server sent a bedtime it knows", () => {
    expect(readBundle({ calm: { bedtime: "23:00", winddown: "22:15", basis: "your usual bedtime" } }).calm).toEqual({ label: "Wind down", value: "Your usual bedtime is 23:00", href: "/calm?routine=winddown" });
    expect(readBundle({ calm: null }).calm).toBeUndefined();
    expect(readBundle({}).calm).toBeUndefined();
  });

  it("reads the profile in either shape", () => {
    expect(readBundle({ profile: { profile: { display_name: "Riya" } } }).profile?.display_name).toBe("Riya");
  });
});

describe("bubbleSignals", () => {
  it("gives every daily signal a bubble and marks unlogged ones empty", () => {
    const out = bubbleSignals([summary({}), summary({ slug: "mood", value: undefined, bars: [0, 0, 0, 0, 0, 0, 0] })]);
    expect(out.map((o) => o.id)).toEqual(["sleep", "mood", "hydration", "activity"]);
    expect(out[0].amount).toBeCloseTo(0.75);
    expect(out[1].amount).toBeNull();
    expect(out[2].amount).toBeNull();
  });

  it("carries the trend only when there is data", () => {
    const [sleep, mood] = bubbleSignals([summary({ trend: "down" }), summary({ slug: "mood", value: undefined, bars: [0, 0, 0, 0, 0, 0, 0], trend: "up" })]);
    expect(sleep.trend).toBeLessThan(0);
    expect(mood.trend).toBeNull();
  });
});

describe("the shortcuts in the Today bundle", () => {
  it("reads them, and a bundle without them has none", () => {
    const sent = readBundle({ shortcuts: [{ id: "0a1b2c3d4e5f", kind: "repeat", label: "Repeat yesterday's drinks", detail: "d" }, { id: "x" }] });
    expect(sent.shortcuts.map((s) => s.id)).toEqual(["0a1b2c3d4e5f"]);
    expect(readBundle({}).shortcuts).toEqual([]);
    expect(readBundle(null).shortcuts).toEqual([]);
  });
});
