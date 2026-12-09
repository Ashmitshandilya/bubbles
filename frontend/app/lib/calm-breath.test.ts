import { describe, expect, it } from "vitest";
import { DEFAULT_MINUTES, MINUTES, SAY, SMALLEST, TECHNIQUES, clock, cycleSeconds, keyframes, momentAt, runSeconds, scaleOf, sentence } from "./calm-breath";

const get = (id: string) => TECHNIQUES.find((t) => t.id === id)!;

describe("the three techniques", () => {
  it("slow breathing is about 5.5 breaths a minute", () => {
    const cycle = cycleSeconds(get("paced").steps);
    expect(60 / cycle).toBeGreaterThan(5.3);
    expect(60 / cycle).toBeLessThan(5.7);
  });

  it("box breathing is four equal sides", () => {
    expect(get("box").steps.map((s) => s.seconds)).toEqual([4, 4, 4, 4]);
  });

  it("the cyclic sigh is two breaths in and one longer breath out", () => {
    const [a, b, out] = get("sigh").steps;
    expect(out.seconds).toBeGreaterThan(a.seconds + b.seconds);
    expect(b.to).toBe(1);
    expect(out.to).toBe(0);
  });

  it("every step starts where the one before it ended, round and round", () => {
    for (const t of TECHNIQUES) {
      t.steps.forEach((s, i) => expect(s.from).toBe(t.steps[(i + t.steps.length - 1) % t.steps.length].to));
    }
  });

  it("makes no health claim beyond that many people find it calming", () => {
    expect(SAY).toMatch(/many people find slow breathing calming/i);
    for (const bad of ["lower", "reduce", "cure", "treat anxiety", "blood pressure", "heal", "—"]) expect(SAY.toLowerCase()).not.toContain(bad);
    for (const t of TECHNIQUES) for (const text of [t.name, t.how, ...t.steps.map((s) => s.label)]) expect(text).not.toMatch(/—|anxiety|stress|cure|lower/i);
  });
});

describe("momentAt", () => {
  const paced = get("paced").steps;
  it("says what to do, counts down and fills and empties", () => {
    expect(momentAt(paced, 0)).toMatchObject({ step: { label: "Breathe in" }, secondsLeft: 5, fill: 0, round: 0 });
    expect(momentAt(paced, 2.5)?.fill).toBeCloseTo(0.5);
    expect(momentAt(paced, 5)).toMatchObject({ step: { label: "Breathe out" }, secondsLeft: 6, fill: 1 });
    expect(momentAt(paced, 8)?.fill).toBeCloseTo(0.5);
    expect(momentAt(paced, 11)).toMatchObject({ round: 1, secondsLeft: 5 });
  });

  it("never gives a count below 1 or a fill outside 0 to 1, whatever the time", () => {
    for (const t of TECHNIQUES) {
      for (let s = -3; s < 130; s += 0.37) {
        const m = momentAt(t.steps, s)!;
        expect(m.secondsLeft).toBeGreaterThanOrEqual(1);
        expect(m.fill).toBeGreaterThanOrEqual(0);
        expect(m.fill).toBeLessThanOrEqual(1);
      }
    }
  });

  it("copes with nothing and with nonsense", () => {
    expect(momentAt([], 3)).toBeNull();
    expect(momentAt(paced, Number.NaN)?.fill).toBe(0);
  });
});

describe("the bubble", () => {
  it("is never smaller than its resting size or bigger than its box", () => {
    expect(scaleOf(0)).toBe(SMALLEST);
    expect(scaleOf(1)).toBe(1);
    expect(scaleOf(-4)).toBe(SMALLEST);
    expect(scaleOf(9)).toBe(1);
  });

  it("one set of keyframes per round, from first to last offset, using only transform", () => {
    for (const t of TECHNIQUES) {
      const frames = keyframes(t.steps);
      expect(frames).toHaveLength(t.steps.length + 1);
      expect(frames[0].offset).toBe(0);
      expect(frames[frames.length - 1].offset).toBe(1);
      expect(frames.map((f) => f.offset)).toEqual([...frames.map((f) => f.offset)].sort((a, b) => a - b));
      for (const f of frames) expect(Object.keys(f).sort()).toEqual(["easing", "offset", "transform"]);
      expect(frames[0].transform).toBe(frames[frames.length - 1].transform);   // a round ends where the next begins
    }
  });
});

describe("a run", () => {
  it("is whole rounds, so it never stops mid breath", () => {
    for (const t of TECHNIQUES) for (const m of MINUTES) expect(runSeconds(t.steps, m) % cycleSeconds(t.steps)).toBe(0);
    expect(MINUTES).toContain(DEFAULT_MINUTES);
  });

  it("is at least one round, and nothing for a technique with no steps", () => {
    expect(runSeconds(get("box").steps, 0.1)).toBe(16);
    expect(runSeconds([], 5)).toBe(0);
  });

  it("reads as a clock and a sentence", () => {
    expect(clock(0)).toBe("0:00");
    expect(clock(125.9)).toBe("2:05");
    expect(clock(-5)).toBe("0:00");
    expect(sentence(get("box").steps)).toBe("breathe in for 4, then hold gently for 4, then breathe out for 4, then rest for 4");
  });
});
