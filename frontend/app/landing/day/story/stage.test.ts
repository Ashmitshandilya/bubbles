import { describe, expect, it } from "vitest";
import { STAGE, WALK_STOPS, walkPoint } from "./stage";
import { CHAPTERS } from "./store";

describe("the choreography", () => {
  it("has a stand for every chapter", () => {
    expect(STAGE).toHaveLength(CHAPTERS.length);
  });

  it("keeps Bubbles on screen and no taller than the box she is drawn in (0.45 of the height), desktop and phone", () => {
    for (const mobile of [false, true]) {
      STAGE.forEach((stand, i) => {
        for (let p = 0; p <= 1.0001; p += 0.05) {
          const s = stand(p, mobile);
          const where = `${CHAPTERS[i].key} at ${p.toFixed(2)}`;
          expect(Math.abs(s.x), where).toBeLessThan(1);
          expect(Math.abs(s.y), where).toBeLessThan(1);
          expect(s.tall, where).toBeGreaterThan(0.1);
          expect(s.tall, where).toBeLessThanOrEqual(0.45);
        }
      });
    }
  });

  it("walks the memory road from the first stone to the last", () => {
    expect(walkPoint(WALK_STOPS[0]).x).toBeCloseTo(-0.62, 5);
    expect(walkPoint(WALK_STOPS[3]).x).toBeCloseTo(0.3, 5);
  });
});
