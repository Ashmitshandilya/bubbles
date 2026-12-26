import { describe, expect, it } from "vitest";
import { hit, step, type Orb } from "./field";

const bounds = { left: 0, top: 0, right: 800, bottom: 500 };
const orb = (x: number, y: number, vx = 0, vy = 0): Orb => ({ x, y, vx, vy, r: 40 });
const run = (orbs: Orb[], links: [number, number][] = [], seconds = 5, held = -1) => {
  for (let i = 0; i < seconds * 60; i += 1) step(orbs, links, bounds, 1 / 60, i / 60, held);
};

describe("the playground lights", () => {
  it("never leave their box, however hard they are thrown", () => {
    const orbs = [orb(400, 250, 5000, -5000), orb(100, 100, -3000, 3000)];
    run(orbs);
    for (const o of orbs) {
      expect(o.x).toBeGreaterThanOrEqual(o.r - 1);
      expect(o.x).toBeLessThanOrEqual(bounds.right - o.r + 1);
      expect(o.y).toBeGreaterThanOrEqual(o.r - 1);
      expect(o.y).toBeLessThanOrEqual(bounds.bottom - o.r + 1);
    }
  });

  it("a thread draws a far pair together", () => {
    const orbs = [orb(50, 250), orb(750, 250)];
    run(orbs, [[0, 1]]);
    expect(Math.hypot(orbs[1].x - orbs[0].x, orbs[1].y - orbs[0].y)).toBeLessThan(400);
  });

  it("push apart when they overlap, and leave the held one where the finger is", () => {
    const orbs = [orb(400, 250), orb(410, 250)];
    run(orbs, [], 1, 0);
    expect(orbs[0]).toMatchObject({ x: 400, y: 250 });
    expect(Math.abs(orbs[1].x - 400)).toBeGreaterThanOrEqual(80);
  });

  it("finds the light under a point", () => {
    const orbs = [orb(100, 100), orb(300, 100)];
    expect(hit(orbs, 310, 110)).toBe(1);
    expect(hit(orbs, 600, 400)).toBe(-1);
  });
});
