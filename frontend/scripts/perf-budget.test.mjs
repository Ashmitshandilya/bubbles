import { describe, expect, it } from "vitest";
import { allowance, isVisitorPage, measurePages, overBudget, routeOf, segmentsFor } from "./perf-budget.mjs";

const rules = { slackKb: 5, slackPercent: 3, newPageKb: 250 };

describe("speed budget", () => {
  it("counts every layout above a page", () => {
    expect(segmentsFor("/fitness/diet/page")).toEqual(["/layout", "/fitness/layout", "/fitness/diet/layout", "/fitness/diet/page"]);
    expect(segmentsFor("/page")).toEqual(["/layout", "/page"]);
  });

  it("names a page by its address", () => {
    expect(routeOf("/page")).toBe("/");
    expect(routeOf("/learn/[topic]/page")).toBe("/learn/[topic]");
    expect(routeOf("/(app)/sleep/page")).toBe("/sleep");
  });

  it("leaves out route handlers, error pages and the dev galleries", () => {
    expect(isVisitorPage("/sleep/page")).toBe(true);
    expect(isVisitorPage("/robots.txt/route")).toBe(false);
    expect(isVisitorPage("/_not-found/page")).toBe(false);
    expect(isVisitorPage("/dev/pearl/page")).toBe(false);
  });

  it("counts a chunk shared by the layout and the page once, and ignores CSS", () => {
    const manifest = { pages: { "/layout": ["a.js", "x.css"], "/sleep/page": ["a.js", "b.js"] } };
    const size = { "a.js": 1000, "b.js": 500 };
    expect(measurePages(manifest, (f) => size[f])).toEqual({ "/sleep": 1500 });
  });

  it("allows the larger of the fixed and the percentage slack", () => {
    expect(allowance(100, rules)).toBe(105);
    expect(allowance(300, rules)).toBe(309);
  });

  it("reports growth past the budget and a heavy new page", () => {
    expect(overBudget({ "/sleep": 104 }, { "/sleep": 100 }, rules, "page")).toEqual([]);
    expect(overBudget({ "/sleep": 106 }, { "/sleep": 100 }, rules, "page")).toEqual(["page /sleep: 106 kB, budget 105 kB (was 100 kB)"]);
    expect(overBudget({ "/new": 251 }, {}, rules, "page")).toEqual(["page /new: 251 kB, budget 250 kB (new, no record yet)"]);
  });
});
