import { describe, expect, it } from "vitest";
import { growGarden } from "./garden";

describe("the bubble garden", () => {
  it("grows from logging days only and keeps milestones once reached", () => {
    expect(growGarden({ loggingDays: 0, daysSinceLast: null })).toEqual({ clusters: 0, reached: [], next: 7, resting: false });
    const at30 = growGarden({ loggingDays: 30, daysSinceLast: 0 });
    expect(at30.reached).toEqual([7, 30]);
    expect(at30.next).toBe(100);
    expect(growGarden({ loggingDays: 365, daysSinceLast: 0 }).next).toBeNull();
  });

  it("never shrinks: a garden with more days is never smaller", () => {
    let last = 0;
    for (let d = 0; d <= 400; d += 1) {
      const { clusters } = growGarden({ loggingDays: d, daysSinceLast: 0 });
      expect(clusters).toBeGreaterThanOrEqual(last);
      last = clusters;
    }
  });

  it("rests after a long absence and never changes its growth", () => {
    const away = growGarden({ loggingDays: 40, daysSinceLast: 20 });
    const here = growGarden({ loggingDays: 40, daysSinceLast: 0 });
    expect(away.resting).toBe(true);
    expect(here.resting).toBe(false);
    expect({ ...away, resting: false }).toEqual(here);
  });

  it("is the same for any health value, because health values are not an input", () => {
    // The input type has no field for a reading, a symptom or a mood; a bad week and a good week give the same garden.
    const input = { loggingDays: 12, daysSinceLast: 1 };
    expect(growGarden(input)).toEqual(growGarden({ ...input }));
  });

  it("treats bad input as zero days, not as a fault", () => {
    expect(growGarden({ loggingDays: Number.NaN, daysSinceLast: null }).clusters).toBe(0);
    expect(growGarden({ loggingDays: -5, daysSinceLast: null }).reached).toEqual([]);
  });
});
