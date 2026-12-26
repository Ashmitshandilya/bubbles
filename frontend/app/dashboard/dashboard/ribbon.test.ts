import { describe, expect, it } from "vitest";
import { ribbonDays } from "./ribbon";

const now = new Date(2026, 11, 26, 15);
const at = (date: string) => ({ id: date, date });

describe("the last 7 days", () => {
  it("runs oldest first and ends today", () => {
    const days = ribbonDays({}, now);
    expect(days.map((d) => d.key)).toEqual(["2026-12-20", "2026-12-21", "2026-12-22", "2026-12-23", "2026-12-24", "2026-12-25", "2026-12-26"]);
    expect(days.filter((d) => d.today).map((d) => d.key)).toEqual(["2026-12-26"]);
  });

  it("shows a day with nothing as not logged", () => {
    expect(ribbonDays({}, now).every((d) => d.level === 0 && d.label.endsWith("not logged"))).toBe(true);
  });

  it("counts kinds, not entries", () => {
    const days = ribbonDays({ hydration: [at("2026-12-26"), at("2026-12-26")], sleep: [at("2026-12-25")], mood: [at("2026-12-25")] }, now);
    expect(days[6].level).toBe(1);
    expect(days[5].level).toBe(2);
    expect(days[5].label).toMatch(/sleep and mood logged$/);
  });
});
