import { describe, expect, it } from "vitest";
import { cellLabel, consentBody, doneCount, localDay, readOverview, tickableDays, type Challenge } from "./challenges";

const raw = {
  status: "success",
  consent: { id: "challenges", granted: true, text_hash: "abc123" },
  goals: [{ id: "water", label: "Drink enough water" }, { id: "", label: "bad" }],
  challenges: [
    {
      id: "c1", name: "Water week", goal: "water", goal_label: "Drink enough water", start: "2026-12-07", days: ["2026-12-07", "2026-12-08", "2026-12-09"],
      role: "host", invite_open: false, kind_line: "Every tick is your own call. Nobody is keeping score.", ends_on: "2026-12-13",
      members: [
        { name: "Asha", is_you: true, marks: { "2026-12-07": "done", "2026-12-08": "maybe", "2026-12-09": "not_yet" } },
        { name: "Ravi", is_you: false, marks: { "2026-12-07": "done" }, amount_ml: 1800, notes: "should never render" },
      ],
    },
    { id: "", name: "broken", days: ["2026-12-07"] },
  ],
  max_people: 5,
  days: 7,
};

describe("challenges overview reader", () => {
  it("reads the consent, goals and challenges and drops anything malformed", () => {
    const o = readOverview(raw);
    expect(o).not.toBeNull();
    expect(o?.consent).toEqual({ granted: true, textHash: "abc123" });
    expect(o?.goals).toEqual([{ id: "water", label: "Drink enough water" }]);
    expect(o?.challenges).toHaveLength(1);
    expect(o?.challenges[0].members[0].marks).toEqual({ "2026-12-07": "done", "2026-12-09": "not_yet" });
  });

  it("never carries a value from any log through to the screen", () => {
    const o = readOverview(raw);
    const ravi = o?.challenges[0].members[1] as unknown as Record<string, unknown>;
    expect(Object.keys(ravi).sort()).toEqual(["isYou", "marks", "name"]);
    expect(JSON.stringify(o)).not.toContain("1800");
    expect(JSON.stringify(o)).not.toContain("should never render");
  });

  it("returns null without a consent answer", () => {
    expect(readOverview({ challenges: [] })).toBeNull();
  });
});

describe("challenge helpers", () => {
  const c = readOverview(raw)!.challenges[0] as Challenge;

  it("sends the wording hash only with a yes", () => {
    expect(JSON.parse(consentBody("abc123", true))).toEqual({ granted: true, source: "settings", text_hash: "abc123" });
    expect(JSON.parse(consentBody("abc123", false))).toEqual({ granted: false, source: "settings" });
  });

  it("uses the device calendar for today", () => {
    expect(localDay(new Date(2026, 11, 9, 23, 30))).toBe("2026-12-09");
  });

  it("offers only days up to today", () => {
    expect(tickableDays(c.days, "2026-12-08")).toEqual(["2026-12-07", "2026-12-08"]);
  });

  it("counts done ticks without ranking anyone", () => {
    expect(doneCount(c, "2026-12-07")).toBe(2);
    expect(doneCount(c, "2026-12-09")).toBe(0);
  });

  it("describes a not-yet day in neutral words", () => {
    expect(cellLabel("not_yet", "2026-12-09")).toBe("Not yet on 2026-12-09");
    expect(cellLabel(undefined, "2026-12-09")).toBe("Nothing ticked on 2026-12-09");
    expect(cellLabel("done", "2026-12-07")).toBe("Done on 2026-12-07");
  });
});
