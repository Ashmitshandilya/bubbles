import { readFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { guestPending, keepGuest, moodEntry, putBackGuest, sleepEntry, takeGuest } from "./guest-log";

afterEach(() => { takeGuest(); });

describe("a guest's first log", () => {
  it("builds the same bodies as Today's taps", () => {
    expect(sleepEntry(7, new Date(2026, 11, 31, 8))).toEqual({ kind: "sleep", path: "/health/sleep", body: { duration: 7, date: "2026-12-31" }, said: "7 h of sleep" });
    expect(moodEntry(8)).toEqual({ kind: "mood", path: "/health/mood", body: { mood: 8 }, said: "mood: good" });
  });

  it("keeps one answer per kind, the newest", () => {
    keepGuest(sleepEntry(6));
    keepGuest(moodEntry(4));
    keepGuest(sleepEntry(8));
    expect(guestPending().map((e) => e.said)).toEqual(["mood: low", "8 h of sleep"]);
  });

  it("hands everything over once and takes back what didn't save, without overwriting a newer tap", () => {
    keepGuest(sleepEntry(6));
    keepGuest(moodEntry(4));
    const taken = takeGuest();
    expect(guestPending()).toEqual([]);
    keepGuest(moodEntry(10));
    putBackGuest(taken);
    expect(guestPending().map((e) => e.said)).toEqual(["6 h of sleep", "mood: great"]);
  });

  it("never touches storage, cookies or the network itself", () => {
    const source = readFileSync(join(__dirname, "guest-log.ts"), "utf8").replace(/^\s*\/\/.*$/gm, "");
    expect(source).not.toMatch(/localStorage|sessionStorage|indexedDB|document\.cookie|fetch\(/);
  });
});
