import { describe, expect, it } from "vitest";
import { buildMonth, daySentence, monthSummary, symptomDays } from "./month";

const now = new Date(2026, 11, 26, 12);
const at = (day: number) => `2026-12-${String(day).padStart(2, "0")}T08:00:00`;

describe("buildMonth", () => {
  it("keeps a day with nothing as a gap and adds up what was logged", () => {
    const month = buildMonth({
      sleep: { entries: [{ id: "a", date: at(26), duration: 6 }, { id: "b", date: at(26), duration: 1 }] },
      mood: { entries: [{ id: "d", date: "2026-12-26T11:00:00", mood: 8 }, { id: "c", date: at(26), mood: 6 }] },
      hydration: { entries: [{ id: "e", date: at(25), volume: 2500 }] },
      activity: { entries: [] },
    }, now);
    expect(month.days).toHaveLength(30);
    const today = month.days[29];
    expect(today.values).toEqual({ sleep: 7, mood: 8, water: null, movement: null });   // mood: the day's latest, as on Today
    expect(month.logged).toEqual({ sleep: 1, mood: 1, water: 1, movement: 0 });
    expect(month.top.water).toBe(2500);
    expect(daySentence(today)).toBe("Sleep 7 h and mood good. Water and movement not logged.");
    expect(daySentence(month.days[0])).toBe("Nothing logged.");
  });

  it("does not call a day empty when it was not loaded", () => {
    const many = Array.from({ length: 200 }, (_, i) => ({ id: String(i), date: at(20 + (i % 7)), volume: 100 }));
    const month = buildMonth({ hydration: { entries: many } }, now);
    expect(month.days[29 - 6].values.water).toBeUndefined();   // the oldest day returned may be cut short
    expect(month.days[29].values.water).toBeGreaterThan(0);
    expect(month.days[29].values.sleep).toBeUndefined();       // a tracker that did not load
    expect(daySentence(month.days[0])).toBe("Sleep, mood, water and movement not shown here.");
  });
});

describe("symptomDays", () => {
  it("marks the worst severity of each day and leaves the rest blank", () => {
    const days = symptomDays([
      { date: at(26), symptom: "headache", severity: 3 },
      { date: at(26), symptom: "nausea", severity: 6 },
      { date: at(1), symptom: "headache" },
    ], now, 30);
    expect(days).toHaveLength(30);
    expect(days[29]).toMatchObject({ severity: 6, names: ["headache", "nausea"] });
    expect(days.filter((d) => d.names.length)).toHaveLength(2);
  });
});

describe("monthSummary", () => {
  it("says how many days each lane holds, for the wheel's screen-reader text", () => {
    const month = buildMonth({}, new Date(2026, 11, 28));
    expect(monthSummary(month)).toBe(
      "Your last 30 days. Sleep logged on 0 of 30 days, Mood logged on 0 of 30 days, Water logged on 0 of 30 days, Movement logged on 0 of 30 days. Use the day slider below to hear each day.",
    );
  });
});
