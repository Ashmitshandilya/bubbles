import { describe, expect, it } from "vitest";
import { chatShown, careCount, cyclePhase, cycleTone, fitness, learnState, parseLog, patternAt, spreadCallouts } from "./logic";
import { parsePose, seg, seeded, smooth } from "./scroll";
import { CALLS, FEATURES, PLAY_CHAINS, PLAY_SIGNALS, TRUST } from "./data";

describe("parseLog", () => {
  it("saves clear things at once and asks first about symptoms and medicine", () => {
    const out = parseLog("slept 7h, 2 glasses water, felt calm, slight headache, took a paracetamol");
    expect(out).toEqual([
      { text: "Sleep 7 h", ask: false },
      { text: "Water 2 glasses", ask: false },
      { text: "Mood: calm", ask: false },
      { text: "Headache", ask: true },
      { text: "Medicine", ask: true },
    ]);
  });
  it("finds nothing in a sentence with nothing to save", () => {
    expect(parseLog("hello there")).toEqual([]);
  });
});

describe("cycle, fitness and care", () => {
  it("words the cycle as estimates", () => {
    expect(cyclePhase(3)).toBe("Period, from your logs");
    expect(cyclePhase(14)).toContain("estimate");
    expect(cyclePhase(27)).toBe("Period likely in a few days");
    expect([cycleTone(0), cycleTone(12), cycleTone(20)]).toEqual(["period", "window", "plain"]);
  });
  it("gives readiness in words and never a number", () => {
    expect(fitness([]).words).toBe("Ready for a full day");
    expect(fitness(["sleep", "sore", "big"]).words).toBe("A rest day would suit you");
    expect(fitness(["sore"]).reasons).toEqual(["Sore legs, so skip heavy leg work"]);
    expect(JSON.stringify(fitness(["sleep"]))).not.toMatch(/\d+\s*\/\s*100|score/i);
  });
  it("counts questions", () => {
    expect(careCount(1)).toBe("1 question ready to take along");
    expect(careCount(2)).toBe("2 questions ready to take along");
  });
});

describe("learning ring", () => {
  it("says nothing before 6 guesses and speaks once the link holds up", () => {
    expect(learnState(3).earned).toBe(false);
    expect(learnState(3).text).toBe("Still checking. Saying nothing yet.");
    expect(learnState(6).earned).toBe(true);
    expect(learnState(10)).toMatchObject({ held: 8, guesses: 10, earned: true, count: "8 of 10 guesses right" });
    expect(learnState(1).count).toBe("1 of 1 guess right");
  });
});

describe("the pattern chart", () => {
  it("shows a day with no log as a gap, not a zero", () => {
    expect(patternAt(3).sleep).toBeNull();
    expect(patternAt(0).sleep).toBe(7.1);
  });
});

describe("callouts and chat", () => {
  it("keeps two callouts on the same side apart", () => {
    const items = [{ ly: 100, side: -1 as const }, { ly: 110, side: -1 as const }, { ly: 105, side: 1 as const }];
    spreadCallouts(items, 46);
    expect(items[1].ly - items[0].ly).toBeGreaterThanOrEqual(46);
    expect(items[2].ly).toBe(105);
  });
  it("shows more of the chat as the chapter scrolls", () => {
    expect(chatShown(0, 7)).toBe(0);
    expect(chatShown(1, 7)).toBe(7);
    expect(chatShown(0.5, 7)).toBeGreaterThan(2);
  });
});

describe("helpers and content", () => {
  it("parses a pose and uses the phone pose on a narrow screen", () => {
    expect(parsePose("1.55,0,6.4,1,1", "0,1.7,11,1,1", false)).toEqual({ bx: 1.55, cy: 0, z: 6.4, alpha: 1, auto: true });
    expect(parsePose("1.55,0,6.4,1,1", "0,1.7,11,1,0", true)).toEqual({ bx: 0, cy: 1.7, z: 11, alpha: 1, auto: false });
    expect(parsePose(undefined, undefined, false).alpha).toBe(0);
  });
  it("is deterministic and smooth", () => {
    expect(seeded(7)()).toBe(seeded(7)());
    expect(seg(5, 0, 10)).toBe(0.5);
    expect(smooth(0.5)).toBe(0.5);
  });
  it("has six features and four promises, and every callout names an organ in the model", () => {
    expect(FEATURES).toHaveLength(6);
    expect(TRUST).toHaveLength(4);
    const model = ["brain", "thyroid", "heart", "lungs", "liver", "stomach", "pancreas", "intestines", "kidneys", "bladder", "uterus", "ovaries"];
    for (const c of CALLS) expect(model).toContain(c[0]);
  });
  it("chains only between bubbles that exist", () => {
    for (const c of PLAY_CHAINS) {
      expect(PLAY_SIGNALS[c.a]).toBeDefined();
      expect(PLAY_SIGNALS[c.b]).toBeDefined();
    }
  });
  it("keeps every line of landing copy free of em-dashes and diagnosis words", () => {
    const all = JSON.stringify([FEATURES, TRUST, PLAY_SIGNALS]);
    expect(all).not.toContain("—");
    expect(all).not.toMatch(/diagnos(is|es|ed) you|you have (a|an) /i);
  });
});
