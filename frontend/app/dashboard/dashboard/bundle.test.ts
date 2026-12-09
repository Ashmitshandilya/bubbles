import { describe, expect, it } from "vitest";
import { readBundle } from "./bundle";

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

describe("the shortcuts in the Today bundle", () => {
  it("reads them, and a bundle without them has none", () => {
    const sent = readBundle({ shortcuts: [{ id: "0a1b2c3d4e5f", kind: "repeat", label: "Repeat yesterday's drinks", detail: "d" }, { id: "x" }] });
    expect(sent.shortcuts.map((s) => s.id)).toEqual(["0a1b2c3d4e5f"]);
    expect(readBundle({}).shortcuts).toEqual([]);
    expect(readBundle(null).shortcuts).toEqual([]);
  });
});
