import { describe, expect, it } from "vitest";
import { CYCLE_FROM, CYCLE_TO, cycleDayStart } from "./feel";

// The counter in CycleDay.tsx: day = floor(range(p, CYCLE_FROM, CYCLE_TO) * 27.999) + 1.
const counterDay = (p: number) => Math.min(28, Math.floor(Math.min(1, Math.max(0, (p - CYCLE_FROM) / (CYCLE_TO - CYCLE_FROM))) * 27.999) + 1);

describe("example cycle days", () => {
  it("turns the counter to each day exactly where that day starts", () => {
    for (let day = 1; day <= 28; day += 1) {
      expect(counterDay(cycleDayStart(day) + 1e-6)).toBe(day);
      if (day > 1) expect(counterDay(cycleDayStart(day) - 1e-6)).toBe(day - 1);
    }
  });

  it("puts the luteal card on day 17, as its label says, not on day 16", () => {
    expect(counterDay(cycleDayStart(17))).toBe(17);
    expect(cycleDayStart(17)).toBeGreaterThan(0.355);
  });
});
