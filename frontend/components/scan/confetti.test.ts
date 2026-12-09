import { describe, expect, it } from "vitest";
import { specks } from "./Confetti";
import { MILESTONES } from "./Milestone";

describe("confetti", () => {
  it("makes the bubbles it is asked for, the same every time", () => {
    expect(specks(8)).toEqual(specks(8));
    expect(specks(8)).toHaveLength(8);
    expect(specks(8).every((s) => s.size >= 6 && s.rise > 0)).toBe(true);
  });
  it("only ever celebrates a few real milestones", () => {
    expect([...MILESTONES]).toEqual(["first-week-logged", "quit-milestone", "experiment-finished", "wrapped-finale"]);
  });
});
