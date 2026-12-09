import { describe, expect, it } from "vitest";
import type { Association } from "./associations";
import { buildMap, canAnswerToday, dayRange, linkLabel, pastLine, pickReview, readReviews, readTests, runningLine, startable, sureWords } from "./loop";

const running = (over: Record<string, unknown> = {}) => ({
  id: "wind_down:2026-12-01", cat: "wind_down", title: "A set wind-down time", status: "running", design: "ab", start: "2026-12-01", end: "2026-12-14", measures: "how long you slept",
  ask: "Did you start winding down at your set time?", part: "B", day: 9, of: 14, today_answer: null, ...over,
});

const option = (over: Record<string, unknown> = {}) => ({ cat: "screens_off", title: "Screens away 30 minutes before bed", why: "w", how: "h", measures: "your sleep rating", can_start: true, reason: null, suggested: false, ...over });

describe("reading the tests", () => {
  it("reads a running test, the finished ones and the catalogue", () => {
    const got = readTests({
      status: "success", running: running(),
      finished: [{ id: "a", title: "T", status: "finished", start: "2026-11-01", end: "2026-11-14", result: { text: "No clear difference this time.", clear: false, thin: false } }, { id: "b", title: "U", status: "stopped", start: "2026-10-01", end: "2026-10-14" }],
      catalogue: [option(), option({ cat: "water_by_noon", can_start: false, reason: "Your care team may have given you a fluid plan, so Bubbles does not offer this one." })],
    })!;
    expect(got.running).toMatchObject({ id: "wind_down:2026-12-01", part: "B", day: 9, of: 14, todayAnswer: null, design: "ab" });
    expect(got.past.map((p) => p.status)).toEqual(["finished", "stopped"]);
    expect(got.options).toHaveLength(2);
    expect(got.options[1].reason).toMatch(/fluid plan/);
  });

  it("drops anything not whole and refuses an answer that is not a success", () => {
    expect(readTests(null)).toBeUndefined();
    expect(readTests({ status: "error" })).toBeUndefined();
    const got = readTests({ status: "success", running: { id: "x" }, finished: [{ id: "a", title: "T", status: "weird" }, 3], catalogue: [{ title: "no cat" }] })!;
    expect(got).toEqual({ running: null, past: [], options: [] });
    expect(readTests({ status: "success", running: running({ status: "stopped" }) })!.running).toBeNull();
  });

  it("says where the person is in plain words, and when today's step can be answered", () => {
    const t = readTests({ status: "success", running: running() })!.running!;
    expect(runningLine(t)).toBe("Day 9 of 14, a week with the habit");
    expect(canAnswerToday(t)).toBe(true);
    const a = readTests({ status: "success", running: running({ part: "A", day: 3 }) })!.running!;
    expect(runningLine(a)).toBe("Day 3 of 14, a week as usual");
    expect(canAnswerToday(a)).toBe(false);
    expect(runningLine({ ...a, part: null })).toBe("Day 3 of 14");
  });

  it("words a finished, thin or stopped test without blame", () => {
    const base = { id: "a", title: "T", start: "", end: "" };
    expect(pastLine({ ...base, status: "stopped", result: null })).toBe("You stopped this one early, which is fine.");
    expect(pastLine({ ...base, status: "finished", result: { text: "No clear difference this time.", clear: false, thin: false } })).toBe("No clear difference this time.");
    expect(pastLine({ ...base, status: "finished", result: null })).toBe("There was nothing to compare this time.");
  });

  it("offers only what can be started, suggested ones first", () => {
    const opts = readTests({ status: "success", catalogue: [option({ cat: "a" }), option({ cat: "b", suggested: true }), option({ cat: "c", can_start: false })] })!.options;
    expect(startable(opts).map((o) => o.cat)).toEqual(["b", "a"]);
  });
});

describe("reading the reviews", () => {
  const review = (over: Record<string, unknown> = {}) => ({ id: "week:2026-11-30", kind: "week", title: "Your week", start: "2026-11-30", end: "2026-12-06", parts: [{ id: "logged", text: "You logged something on 6 of 7 days." }], note: "n", ...over });

  it("keeps whole reviews and drops empty or unknown ones", () => {
    const got = readReviews({ reviews: [review(), review({ id: "x", parts: [] }), review({ id: "y", kind: "year" }), { nope: 1 }, review({ id: "m", kind: "month", parts: [{ id: "", text: "no id" }] })] });
    expect(got.map((r) => r.id)).toEqual(["week:2026-11-30"]);
    expect(readReviews(null)).toEqual([]);
  });

  it("writes a day range and never a wrong one", () => {
    expect(dayRange("2026-11-30", "2026-12-06")).toBe("30 Nov to 6 Dec");
    expect(dayRange("2026-13-01", "2026-12-06")).toBe("");
    expect(dayRange("", "")).toBe("");
  });

  it("opens the review a link names, else the newest", () => {
    const list = readReviews({ reviews: [review({ id: "week:2", end: "2026-12-06" }), review({ id: "week:1" })] });
    expect(pickReview(list, "week:1")!.id).toBe("week:1");
    expect(pickReview(list, "nope")!.id).toBe("week:2");
    expect(pickReview(list, null)!.id).toBe("week:2");
    expect(pickReview([], "x")).toBeNull();
  });
});

describe("the connections map", () => {
  const link = (id: string, domains: string[], over: Partial<Association> = {}): Association => ({
    id, status: "repeated_pattern", strength: "moderate", direction: "up", domains, n_days: 40, text: "On days you slept longer, your logged mood tended to be higher (40 days logged). An association in your logs.",
    sources: [{ title: "A study", source_url: "https://example.org/a" }, { title: "Bad", source_url: "http://insecure.example" }], ...over,
  });

  it("draws each earned link once, between two named points, in a fixed order", () => {
    const map = buildMap([link("a", ["sleep_hours", "mood"]), link("b", ["mood", "sleep_hours"]), link("c", ["steps", "mood"], { strength: "strong", status: "candidate_association" }), link("d", ["only_one"]), link("e", [])]);
    expect(map.links.map((l) => l.id)).toEqual(["a", "c"]);
    expect(map.nodes.map((n) => n.id)).toEqual(["mood", "sleep_hours", "steps"]);
    expect(map.links[0]).toMatchObject({ steps: 2, sentence: "On days you slept longer, your logged mood tended to be higher.", sure: "Moderate link, 40 days logged together, seen in two periods" });
    expect(map.links[1].sure).toBe("Strong link, 40 days logged together");
    expect(map.links[0].sources).toEqual([{ title: "A study", url: "https://example.org/a" }]);
    expect(map.nodes.map((n) => n.label)).toEqual(["mood", "sleep", "steps"]);
    expect(buildMap([link("a", ["sleep_hours", "mood"])])).toEqual(buildMap([link("a", ["sleep_hours", "mood"])]));
  });

  it("has nothing to draw when no link was sent, and puts every point inside the picture", () => {
    expect(buildMap([])).toEqual({ nodes: [], links: [] });
    const map = buildMap([link("a", ["sleep_hours", "mood"]), link("b", ["steps", "mood"]), link("c", ["caffeine_drinks", "sleep_hours"]), link("d", ["alcohol_drinks", "mood"])], 320);
    for (const n of map.nodes) {
      expect(n.x).toBeGreaterThan(20);
      expect(n.x).toBeLessThan(300);
      expect(n.y).toBeGreaterThan(20);
      expect(n.y).toBeLessThan(300);
    }
    expect(map.nodes.map((n) => n.label)).toContain("tea and coffee");
  });

  it("names a link for a screen reader and says how sure in words only", () => {
    const map = buildMap([link("a", ["sleep_hours", "mood"])]);
    expect(linkLabel(map.links[0])).toMatch(/^Sleep and mood\./);
    expect(sureWords({ strength: "weak", status: "candidate_association", n_days: 21 })).toBe("Weak link, 21 days logged together");
    expect(sureWords({ strength: "weak", status: "candidate_association", n_days: 21 })).not.toMatch(/\d+\s?%|score/i);
  });
});
