// Eval 9.8, text and PDF part: 40 synthetic reports in the layouts Indian labs use.
import { describe, expect, it } from "vitest";
import { makeLabCases } from "./labCases";
import { idx, score } from "./score";
import { parseReport } from "../labParse";

const cases = makeLabCases(40);

describe("eval 9.8: reading report text", () => {
  const result = score(cases, (c) => c.lines);
  it("reads 95% or more of the values correctly", () => {
    process.stdout.write(`\n[eval 9.8 text] ${result.read}/${result.truth} values read, ${result.exact} with the unit as well (${((100 * result.read) / result.truth).toFixed(1)}%), wrong-unit or spurious rows marked ready ${result.wrongReady}, digits misread into another real value ${result.misread}, planted mistakes asked ${result.plantedAsked}/${result.plantedTotal}\n`);
    if (result.misses.length) process.stdout.write(result.misses.slice(0, 40).join("\n") + "\n");
    expect(result.read / result.truth).toBeGreaterThanOrEqual(0.95);
  });
  it("marks no wrong value or wrong unit as ready", () => {
    expect(result.wrongReady).toBe(0);
  });
  it("asks about every planted mistake", () => {
    expect(result.plantedTotal).toBeGreaterThanOrEqual(8);
    expect(result.plantedAsked).toBe(result.plantedTotal);
  });
  it("reads the sample date and the lab's name", () => {
    let ok = 0;
    for (const c of cases) {
      const report = parseReport(c.lines, idx, new Date("2026-12-08T00:00:00Z"));
      if (report.date === c.date && report.lab === c.lab) ok++;
    }
    expect(ok / cases.length).toBeGreaterThanOrEqual(0.95);
  });
  it("draws forty different reports in ten layouts", () => {
    expect(cases).toHaveLength(40);
    expect(new Set(cases.map((c) => c.style)).size).toBe(10);
  });
});
