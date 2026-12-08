import { describe, expect, it } from "vitest";
import { againstUsual, buildChart, domain, formatReading, nearestIndex, summarise, type ChartPoint } from "./scan-chart";

const BOX = { width: 100, height: 50, padX: 0, padY: 0 };
const pts = (...v: (number | null)[]): ChartPoint[] => v.map((value, i) => ({ label: `Day ${i + 1}`, value }));

describe("buildChart", () => {
  it("draws one path for an unbroken run and no bridge", () => {
    const g = buildChart(pts(1, 2, 3), BOX, null);
    expect(g.segments).toHaveLength(1);
    expect(g.bridges).toHaveLength(0);
    expect(g.dots).toHaveLength(0);
  });

  it("breaks the line at a missing day and bridges it with a dashed path, never a zero", () => {
    const g = buildChart(pts(1, 2, null, 4, 5), BOX, null);
    expect(g.segments).toHaveLength(2);
    expect(g.bridges).toHaveLength(1);
    expect(g.ys[2]).toBeNull();
    // the bridge runs from the last known day (x=25) to the next known day (x=75)
    expect(g.bridges[0]).toMatch(/^M25 /);
    expect(g.bridges[0]).toMatch(/L75 /);
  });

  it("bridges a long gap once and shows a lone day as a dot", () => {
    const g = buildChart(pts(3, null, null, null, 4, null, 2, 2), BOX, null);
    expect(g.dots).toHaveLength(2);
    expect(g.segments).toHaveLength(1);
    expect(g.bridges).toHaveLength(2);
  });

  it("draws nothing for a series with no data at all", () => {
    const g = buildChart(pts(null, null), BOX, null);
    expect(g.segments).toHaveLength(0);
    expect(g.dots).toHaveLength(0);
  });

  it("puts the usual band where the values are, higher values higher on screen", () => {
    const g = buildChart(pts(0, 10), BOX, { low: 4, high: 6 });
    expect(g.ys[1] as number).toBeLessThan(g.ys[0] as number);
    expect(g.band).not.toBeNull();
    expect(g.band!.y).toBeGreaterThan(g.ys[1] as number);
    expect(g.band!.y + g.band!.height).toBeLessThan(g.ys[0] as number);
  });
});

describe("domain", () => {
  it("never collapses a flat series", () => {
    const [lo, hi] = domain(pts(5, 5, 5), null);
    expect(hi).toBeGreaterThan(lo);
  });
  it("includes the usual band", () => {
    const [lo, hi] = domain(pts(5, 6), { low: 1, high: 9 });
    expect(lo).toBeLessThanOrEqual(1);
    expect(hi).toBeGreaterThanOrEqual(9);
  });
});

describe("words", () => {
  it("finds the nearest day", () => {
    expect(nearestIndex(60, [0, 25, 50, 75, 100])).toBe(2);
    expect(nearestIndex(-20, [0, 50])).toBe(0);
  });
  it("formats a reading with its unit, or says there is no data", () => {
    expect(formatReading(6.04, "h")).toBe("6.0 h");
    expect(formatReading(8, "glasses")).toBe("8 glasses");
    expect(formatReading(null, "h")).toBe("No data");
  });
  it("compares only to the person's own usual", () => {
    expect(againstUsual(5, { low: 6, high: 8 })).toBe("a bit lower than your usual");
    expect(againstUsual(9, { low: 6, high: 8 })).toBe("a bit higher than your usual");
    expect(againstUsual(7, { low: 6, high: 8 })).toBe("within your usual");
    expect(againstUsual(7, null)).toBe("no usual yet");
    expect(againstUsual(null, { low: 6, high: 8 })).toBe("no data");
  });
  it("summarises in words, names the gaps and uses no dash", () => {
    const text = summarise("Sleep", pts(7, null, 6, null), "h", { low: 6.5, high: 7.5 });
    expect(text).toContain("usual 7 h");
    expect(text).toContain("2 days have no data");
    expect(text).not.toMatch(/[—–]/);
    expect(summarise("Sleep", pts(null), "h", null)).toBe("Sleep: no data in this period.");
  });
});
