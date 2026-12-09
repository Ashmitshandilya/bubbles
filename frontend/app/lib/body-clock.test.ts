import { describe, expect, it } from "vitest";
import { jetLagValue, progressLine, toggleFreeDay, WEEKDAY_OPTIONS, wordLabel } from "./body-clock";

describe("free days", () => {
  it("adds a day in order and takes one away", () => {
    expect(toggleFreeDay([5, 6], 4)).toEqual([4, 5, 6]);
    expect(toggleFreeDay([4, 5, 6], 5)).toEqual([4, 6]);
  });

  it("never turns the last free day off", () => {
    expect(toggleFreeDay([6], 6)).toEqual([6]);
  });

  it("names Monday to Sunday as 0 to 6, like the server", () => {
    expect(WEEKDAY_OPTIONS.map((d) => d.value)).toEqual([0, 1, 2, 3, 4, 5, 6]);
    expect(WEEKDAY_OPTIONS[0].label).toBe("Mon");
    expect(WEEKDAY_OPTIONS[6].label).toBe("Sun");
  });
});

describe("the words", () => {
  it("labels the three clocks", () => {
    expect(["early", "between", "late"].map((w) => wordLabel(w as "early"))).toEqual(["Early", "In between", "Late"]);
  });

  it("says how far a gap is along and never counts past the goal", () => {
    expect(progressLine({ logged: 9, timed: 8, free: 1 }, { nights: 14, free_nights: 4 })).toBe("8 of 14 nights have a bedtime and a wake time, 1 of 4 on free days");
    expect(progressLine({ logged: 40, timed: 30, free: 9 }, { nights: 14, free_nights: 4 })).toBe("14 of 14 nights have a bedtime and a wake time, 4 of 4 on free days");
  });

  it("gives social jet lag as a short phrase", () => {
    expect(jetLagValue({ hours: 1.5, direction: "later", text: "" })).toBe("1.5 h later");
  });
});
