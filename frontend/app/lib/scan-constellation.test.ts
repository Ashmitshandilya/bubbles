import { describe, expect, it } from "vitest";
import { labelSide } from "./scan-constellation";

const nodes = [
  { id: "sleep", x: 18, y: 32 },
  { id: "mood", x: 52, y: 20 },
  { id: "move", x: 62, y: 66 },
];

describe("labelSide", () => {
  it("puts the label above a bubble whose link runs down, so the line misses the word", () => {
    expect(labelSide(nodes[1], nodes, [{ from: "sleep", to: "mood" }, { from: "mood", to: "move" }])).toBe("above");
  });
  it("puts it below when the links run up or there are none", () => {
    expect(labelSide(nodes[2], nodes, [{ from: "mood", to: "move" }])).toBe("below");
    expect(labelSide(nodes[0], nodes, [])).toBe("below");
  });
});
