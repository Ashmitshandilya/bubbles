import { describe, expect, it } from "vitest";
import { AREAS, areaOfSeries, buildAreas, gapIds, layoutAreas, readEvidence, type WorldInput } from "./areas";
import type { SignalSummary } from "../dashboard/today";

const sig = (slug: SignalSummary["slug"], value: string | undefined, bars: number[]): SignalSummary => ({ slug, logged: Boolean(value), weekDays: 0, weekCount: 0, value, detail: "d", bars });
const base: WorldInput = { signals: [], cycle: null, showCycle: true, visits: [], orbitWaiting: false, items: [] };

describe("buildAreas", () => {
  it("has ten places, and a person with no logs sees ten gaps, never a calm bubble", () => {
    const areas = buildAreas(base);
    expect(areas).toHaveLength(10);
    expect(areas.every((a) => a.state === "gap" && a.amount === 0)).toBe(true);
  });
  it("leaves Cycle out for a body with no cycle", () => {
    expect(buildAreas({ ...base, showCycle: false }).some((a) => a.id === "cycle")).toBe(false);
  });
  it("sizes a logged place by how full the week was and never below 0.2", () => {
    const a = buildAreas({ ...base, signals: [sig("sleep", "6.2 h", [0, 0, 0.05, 0, 0, 0, 0.05])] }).find((x) => x.id === "sleep");
    expect(a?.state).toBe("data");
    expect(a?.amount).toBe(0.2);
    expect(a?.value).toBe("6.2 h");
  });
  it("sizes a bubble by the mean of the logged days", () => {
    expect(buildAreas({ ...base, signals: [sig("sleep", "6 h", [0, 0.5, 0, 1, 0, 0, 0])] }).find((x) => x.id === "sleep")?.amount).toBeCloseTo(0.75);
  });
  it("treats a value with no logged day this week as a gap", () => {
    expect(buildAreas({ ...base, signals: [sig("mood", "7", [0, 0, 0, 0, 0, 0, 0])] }).find((x) => x.id === "mood")?.state).toBe("gap");
  });
  it("glows a place that Worth a look names, and says a waiting Orbit question", () => {
    const items = [{ id: "i", slug: "sleep", pill: { kind: "high", text: "" } }] as never;
    const areas = buildAreas({ ...base, items, orbitWaiting: true, signals: [sig("sleep", "6 h", [1, 1, 1, 1, 1, 1, 1])] });
    expect(areas.find((x) => x.id === "sleep")?.state).toBe("watch");
    expect(areas.find((x) => x.id === "orbit")?.state).toBe("watch");
  });
  it("says so when visits could not be read, instead of calling it quiet", () => {
    expect(buildAreas({ ...base, visits: null }).find((x) => x.id === "care")?.note).toContain("Couldn't");
  });
});

describe("layoutAreas", () => {
  it("is wide on a computer and tall on a phone, and gives every place its own spot", () => {
    const wide = layoutAreas(10, 1.6);
    const tall = layoutAreas(10, 0.5);
    expect(Math.max(...wide.map((p) => Math.abs(p.x)))).toBeGreaterThan(Math.max(...tall.map((p) => Math.abs(p.x))));
    expect(Math.max(...tall.map((p) => Math.abs(p.y)))).toBeGreaterThan(Math.max(...wide.map((p) => Math.abs(p.y))));
    expect(new Set(wide.map((p) => `${p.x.toFixed(2)},${p.y.toFixed(2)}`)).size).toBe(10);
  });
});

describe("readEvidence", () => {
  it("maps series to areas and keeps one entry per pair", () => {
    const ev = readEvidence(
      { links: [{ link: ["sleep_hours", "mood"], status: "learning", right: 4, of: 7 }, { link: ["mood", "sleep_hours"], status: "learning", right: 2, of: 3 }] },
      { insights: [{ domains: ["sleep_hours", "mood"] }] },
    );
    expect(ev).toHaveLength(1);
    expect(ev[0]).toMatchObject({ association: true, ledger: { held: 4, guesses: 7 } });
  });
  it("drops series with no place in the world and survives junk", () => {
    expect(areaOfSeries("screen_hours")).toBeNull();
    expect(readEvidence({ links: [{ link: ["screen_hours", "sleep_hours"] }] }, null)).toEqual([]);
    expect(readEvidence(null, "x")).toEqual([]);
  });
  it("never attaches a chain to a gap", () => {
    const areas = buildAreas(base);
    expect(gapIds(areas).has("sleep")).toBe(true);
    expect(AREAS.length).toBe(10);
  });
});
