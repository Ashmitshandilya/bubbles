import { describe, expect, it } from "vitest";
import { advanceChain, createChain, linkCount, settleChain, stepChain, STEP, worstLinkError, type Vec3 } from "./chainSim";

const A: Vec3 = { x: -3, y: 0, z: 0 };
const B: Vec3 = { x: 3, y: 0.5, z: 0 };

describe("chainSim", () => {
  it("keeps every link within 2% of its length after settling", () => {
    const c = createChain(A, B, 14);
    settleChain(c, A, B);
    expect(worstLinkError(c)).toBeLessThan(0.02);
  });

  it("keeps the ends on their anchors", () => {
    const c = createChain(A, B, 14);
    settleChain(c, A, B);
    expect([c.pts[0], c.pts[1], c.pts[2]]).toEqual([A.x, A.y, A.z]);
    expect([c.pts[14 * 3], c.pts[14 * 3 + 1], c.pts[14 * 3 + 2]]).toEqual([B.x, B.y, B.z]);
  });

  it("hangs below the straight line (slack makes it sag)", () => {
    const c = createChain(A, B, 14);
    settleChain(c, A, B);
    const mid = c.pts[7 * 3 + 1];
    expect(mid).toBeLessThan((A.y + B.y) / 2);
  });

  it("goes to sleep when still and wakes when a bubble moves", () => {
    const c = createChain(A, B, 14);
    settleChain(c, A, B, 1200);
    expect(c.asleep).toBe(true);
    const before = Array.from(c.pts);
    stepChain(c, A, B, STEP, 5);
    expect(Array.from(c.pts)).toEqual(before);
    stepChain(c, { ...A, x: A.x - 0.3 }, B, STEP, 5);
    expect(c.asleep).toBe(false);
  });

  it("gives the same chain for the same fixed step, whatever the frame length", () => {
    const one = createChain(A, B, 12);
    const two = createChain(A, B, 12);
    let carryOne = 0;
    let carryTwo = 0;
    for (let i = 0; i < 60; i += 1) carryOne = advanceChain(one, A, B, 1 / 60, i / 60, carryOne);
    for (let i = 0; i < 120; i += 1) carryTwo = advanceChain(two, A, B, 1 / 120, i / 120, carryTwo);
    for (let j = 0; j < one.pts.length; j += 1) expect(one.pts[j]).toBeCloseTo(two.pts[j], 2);
  });

  it("never needs fewer than five links", () => {
    expect(linkCount(0.5, 0.4)).toBe(5);
    expect(linkCount(4, 0.4)).toBe(11);
  });

  it("simulates three live chains of 24 links well inside the 2 ms frame budget (plan 3.11)", () => {
    const chains = [0, 1, 2].map((k) => createChain({ ...A, y: k }, { ...B, y: k + 0.5 }, 24));
    let carry = 0;
    const frames = 300;
    const start = performance.now();
    for (let f = 0; f < frames; f += 1) {
      for (const [k, c] of chains.entries()) carry = advanceChain(c, { ...A, y: k + Math.sin(f / 9) * 0.3 }, { ...B, y: k + 0.5 }, 1 / 60, f / 60, 0);
    }
    const perFrame = (performance.now() - start) / frames;
    expect(carry).toBeGreaterThanOrEqual(0);
    // a loose CI-safe bound: the real budget is 2 ms on a phone, and the work here is only the physics of three chains
    expect(perFrame).toBeLessThan(2);
  });
});
