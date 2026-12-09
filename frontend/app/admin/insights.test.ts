import { describe, expect, it } from "vitest";
import { INSIGHT_RANGES, NONE, eventSentence, rangeFor, type OpsEvent } from "./format";
import { MIN_GROUP, alertTab, barGeometry, canarySentence, dayLabel, inGroup, ratePhrase, readDraft, valueWords, type Setting } from "./insights";

const audit = (d: Record<string, unknown>): OpsEvent => ({ seq: 1, at: "2026-12-09T08:00:00Z", kind: "audit", request_id: null, data: d });

describe("Insights wording", () => {
  it("always shows a rate with its interval, and says why when it cannot", () => {
    expect(ratePhrase(0.62, [0.51, 0.72])).toBe("62% (about 51% to 72%)");
    expect(ratePhrase(null, null)).toContain(`${MIN_GROUP}`);
    expect(ratePhrase(0.5, null)).toContain("Not enough");
    expect(ratePhrase(0.5, null)).not.toContain("—");
  });

  it("keeps the whisker on the track", () => {
    expect(barGeometry(0.5, [0.4, 0.6])).toEqual({ marker: 50, from: 40, to: 60 });
    expect(barGeometry(1.2, [-0.1, 1.5])).toEqual({ marker: 100, from: 0, to: 100 });
  });

  it("words the canary, with a gap before its first run", () => {
    expect(canarySentence({ limit: 0.05, alert: false, latest: null, daily: [] })).toContain("not run yet");
    const s = canarySentence({ limit: 0.05, alert: false, daily: [], latest: { day: "2026-12-08", people: 200, false: 4, rate: 0.02, interval: [0.01, 0.05] } });
    expect(s).toContain("4 of 200");
    expect(s).toContain("limit is 5%");
  });

  it("sends an alert to a tab the console has, else the overview", () => {
    expect(alertTab("insights")).toBe("insights");
    expect(alertTab("todo")).toBe("todo");
    expect(alertTab("nope")).toBe("overview");
  });

  it("gives Insights only whole days", () => {
    expect(INSIGHT_RANGES.map((r) => r.id)).toEqual(["24h", "7d", "30d"]);
    expect(rangeFor("insights", "15m")).toBe("7d");
    expect(rangeFor("insights", "30d")).toBe("30d");
    expect(rangeFor("ai", "all")).toBe("30d");
  });

  it("formats a day without guessing", () => {
    expect(dayLabel("2026-12-08")).toBe("8 Dec");
    expect(dayLabel("junk")).toBe(NONE);
  });
});

describe("Settings", () => {
  const base = { help: "", default: 0, value: 0, changed: false, preview: false, updated_at: null, updated_by: null, label: "x", key: "k", group: "g" };
  const gate: Setting = { ...base, type: "float", min: 2, max: 8, unit: "spreads" };
  const count: Setting = { ...base, type: "int", min: 0, max: 3, unit: "items" };

  it("says every value with its unit", () => {
    expect(valueWords({ type: "bool" }, true)).toBe("On");
    expect(valueWords({ type: "bool" }, false)).toBe("Off");
    expect(valueWords(count, 3)).toBe("3 items");
    expect(valueWords({ type: "percent" }, 100)).toBe("100%");
    expect(valueWords({ type: "time" }, "22:30")).toBe("22:30");
    expect(valueWords({ type: "enum", options: { a: "A notice" } }, "a")).toBe("A notice");
  });

  it("checks a typed value like the server does", () => {
    expect(readDraft(count, "2")).toEqual({ value: 2 });
    expect(readDraft(count, "4")).toEqual({ error: "Use a number from 0 to 3." });
    expect(readDraft(count, "1.5")).toEqual({ error: "Use a whole number." });
    expect(readDraft(count, "")).toEqual({ error: "Use a whole number." });
    expect(readDraft(gate, "3.64")).toEqual({ value: 3.6 });
    expect(readDraft(gate, "9")).toEqual({ error: "Use a number from 2 to 8." });
    expect(readDraft({ type: "time" }, "7:5")).toEqual({ error: "Use 24 hour time, like 22:30." });
    expect(readDraft({ type: "time" }, "07:05")).toEqual({ value: "07:05" });
    expect(readDraft({ type: "enum", options: { a: "A" } }, "b")).toHaveProperty("error");
  });

  it("keeps the server order inside a group", () => {
    const list = [{ ...count, key: "a", group: "x" }, { ...count, key: "b", group: "y" }, { ...count, key: "c", group: "x" }];
    expect(inGroup(list, "x").map((s) => s.key)).toEqual(["a", "c"]);
  });
});

describe("Audit sentences", () => {
  it("words a change with its reason, and an undo", () => {
    expect(eventSentence(audit({ action: "setting_changed", target: "kind_paused.link", old: false, new: true, reason: "too noisy" }))).toBe("Link items paused: too noisy");
    expect(eventSentence(audit({ action: "setting_changed", target: "inbox_items", old: 3, new: 2, reason: "less" }))).toBe("Inbox items changed from 3 to 2: less");
    expect(eventSentence(audit({ action: "setting_rolled_back", target: "provider_paused.groq", old: true, new: false, reason: "back" }))).toContain("(undone)");
  });

  it("words the daily look", () => {
    expect(eventSentence({ seq: 2, at: "2026-12-09T08:00:00Z", kind: "inspector", request_id: null, data: { event: "run_done" } })).toBe("Daily look run done");
  });
});
