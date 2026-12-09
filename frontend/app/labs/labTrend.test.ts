import { describe, expect, it } from "vitest";
import fixture from "./catalog.fixture.json";
import type { Catalog } from "./labParse";
import { convertValue, pointText, seriesOf, seriesSummary, shortDate, storedRange, trendGeometry } from "./labTrend";

const catalog = fixture as unknown as Catalog;
const test = (id: string) => catalog.tests.find((t) => t.id === id)!;

describe("lab series", () => {
  const entries = [
    { id: "1", date: "2026-09-01", test_name: "HbA1c", value: 6.1, unit: "%", reference_range: "<5.7" },
    { id: "2", date: "2026-03-01", test_name: "Glycosylated haemoglobin", value: 5.9, unit: "%", reference_range: "<5.7" },
    { id: "3", date: "2026-06-01", test_name: "Ferritin", value: 40, unit: "ng/mL", reference_range: "15-150" },
    { id: "4", date: "2026-06-01", test_name: "Something new", value: "12", unit: "x", reference_range: "" },
    { id: "5", date: "2026-06-01", test_name: "TSH", value: "<0.01", unit: "µIU/mL", reference_range: "0.4-4" },
  ];
  const series = seriesOf(entries, catalog);
  it("joins a test printed under different names into one line, oldest first", () => {
    const a1c = series.find((s) => s.key === "hba1c")!;
    expect(a1c.points.map((p) => p.value)).toEqual([5.9, 6.1]);
    expect(a1c.name).toBe("HbA1c");
  });
  it("keeps the range printed with each result, one-sided or both ends", () => {
    expect(series.find((s) => s.key === "hba1c")!.points[0]).toMatchObject({ low: null, high: 5.7, printed: "< 5.7".replace(" ", "") });
    expect(series.find((s) => s.key === "ferritin")!.points[0]).toMatchObject({ low: 15, high: 150 });
  });
  it("keeps a test Bubbles does not know, under its own name", () => {
    expect(series.find((s) => s.name === "Something new")?.points).toHaveLength(1);
  });
  it("leaves out a result that is not a plain number", () => {
    expect(series.find((s) => s.key === "tsh")).toBeUndefined();
  });
  it("turns another unit into this line's unit exactly, and lists what it cannot", () => {
    const mixed = seriesOf(
      [
        { id: "a", date: "2026-01-01", test_name: "Fasting glucose", value: 5.5, unit: "mmol/L" },
        { id: "b", date: "2026-02-01", test_name: "Fasting glucose", value: 99, unit: "mg/dL" },
        { id: "c", date: "2026-03-01", test_name: "Fasting glucose", value: 5, unit: "zz" },
        { id: "d", date: "2026-04-01", test_name: "Fasting glucose", value: 101, unit: "mg/dL" },
      ],
      catalog,
    )[0];
    expect(mixed.unit).toBe("mg/dL");
    expect(mixed.points.map((p) => Math.round(p.value))).toEqual([99, 99, 101]);
    expect(mixed.other).toBe(1);
  });
  it("converts both ways", () => {
    expect(convertValue(test("fbs"), "mg/dL", "mmol/L", 99)).toBeCloseTo(5.5, 1);
    expect(convertValue(test("hba1c"), "%", "mmol/mol", 6.5)).toBeCloseTo(48, 0);
    expect(convertValue(test("hb"), "mg/dL", "g/dL", 1)).toBeNull();
  });
});

describe("drawing", () => {
  const box = { width: 320, height: 120, padX: 10, padY: 10 };
  const points = [
    { date: "2026-01-01", value: 10, low: 8, high: 12, printed: "8-12", id: "a" },
    { date: "2026-03-01", value: 14, low: 8, high: 12, printed: "8-12", id: "b" },
    { date: "2026-07-01", value: 9, low: null, high: null, printed: "", id: "c" },
  ];
  it("places points by date, so a long gap looks long", () => {
    const g = trendGeometry(points, box);
    expect(g.xs[1] - g.xs[0]).toBeLessThan(g.xs[2] - g.xs[1]);
    expect(g.path.startsWith("M")).toBe(true);
  });
  it("draws a band only where a range with both ends was printed", () => {
    expect(trendGeometry(points, box).bands).toHaveLength(2);
  });
  it("shows one result as a dot with no line", () => {
    expect(trendGeometry([points[0]], box).path).toBe("");
  });
});

describe("words", () => {
  const s = { key: "hb", name: "Haemoglobin", group: "Blood count", unit: "g/dL", other: 0, points: [{ date: "2026-11-12", value: 13.2, low: 13, high: 17, printed: "13.0 - 17.0", id: "x" }] };
  it("says the range is the one printed on the report and never judges", () => {
    const text = pointText(s, s.points[0]);
    expect(text).toBe("12 Nov 2026: 13.2 g/dL. Range printed on your report: 13.0 - 17.0");
    expect(text + seriesSummary(s)).not.toMatch(/normal|abnormal|high|low|healthy|good|bad/i);
  });
  it("says so when no range was printed", () => {
    expect(pointText(s, { ...s.points[0], printed: "" })).toContain("No range was printed on this report.");
  });
  it("reads a stored range", () => {
    expect(storedRange("<5.7")).toMatchObject({ low: null, high: 5.7 });
    expect(storedRange("")).toEqual({ low: null, high: null, printed: "" });
    expect(shortDate("2026-01-05")).toBe("5 Jan 2026");
  });
});
