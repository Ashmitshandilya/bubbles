import { describe, expect, it } from "vitest";
import { WHY_EXAMPLES } from "./data";

describe("the landing's sample answer", () => {
  it("opens to logs that add up to what its sentence says", () => {
    for (const e of WHY_EXAMPLES) {
      const [yes, all] = e.before.match(/\d+/g)!.map(Number);
      expect([e.key, e.receipt.days.filter((d) => d.yes).length, e.receipt.days.length]).toEqual([e.key, yes, all]);
    }
  });
});
