import { describe, expect, it } from "vitest";
import { LINK_ID, LINK_WAIT, MOODS, clockText, eveningRow, lightsOutBody, linkLine, moodLine, newSessionId, nightEnding, readBedtime, readOverview, sessionBody, sessionMinutes, usageLine, type Summary } from "./calm-session";

const base: Summary = { days: 30, count: 0, minutes: 0, days_used: 0, rated: 0, better: 0, same: 0, worse: 0 };

describe("what it says about use", () => {
  it("invites when nothing is there yet, and counts plainly when something is", () => {
    expect(usageLine(base)).toBe("Nothing here yet. Your first session will show up here.");
    expect(usageLine({ ...base, count: 1, days_used: 1, minutes: 5 })).toBe("1 session on 1 day in the last 30 days, about 5 minutes in all.");
    expect(usageLine({ ...base, count: 9, days_used: 6, minutes: 95 })).toBe("9 sessions on 6 days in the last 30 days, about 1.6 hours in all.");
  });

  it("says what is missing until three sessions were rated, then only counts", () => {
    expect(moodLine({ ...base, rated: 2, better: 2 })).toMatch(/^Tap how you feel/);
    expect(moodLine({ ...base, rated: 10, better: 7, same: 2, worse: 1 })).toBe("Of the 10 sessions where you tapped before and after: 7 of 10 felt better, 2 felt the same, 1 felt lower.");
    expect(moodLine({ ...base, rated: 3, better: 3 })).toBe("Of the 3 sessions where you tapped before and after: 3 of 3 felt better.");
  });

  it("never claims help, cure or cause, and has no em-dash", () => {
    const all = [usageLine(base), usageLine({ ...base, count: 3, days_used: 3, minutes: 12 }), moodLine(base), moodLine({ ...base, rated: 5, better: 5 }), LINK_WAIT];
    for (const t of all) expect(t).not.toMatch(/—|helps|improv|cure|treat|reduce|because/i);
  });
});

describe("the link line", () => {
  it("shows the engine's own sentence only when the link held up", () => {
    const found = linkLine({ insights: [{ id: "sleep_hours->mood", text: "other" }, { id: LINK_ID, text: "After evenings with more calm time, you tended to sleep longer (40 days logged)." }] });
    expect(found).toEqual({ kind: "found", text: "After evenings with more calm time, you tended to sleep longer (40 days logged)." });
  });

  it("shows its gap text while more days are needed, and the plain wait otherwise", () => {
    expect(linkLine({ gaps: [{ id: LINK_ID, text: "Log calm time and sleep on the same days to check this link (you have 6 of the 14 days needed)." }] }).kind).toBe("gap");
    for (const raw of [null, {}, { insights: [] }, { insights: [{ id: LINK_ID }] }, "nonsense"]) expect(linkLine(raw)).toEqual({ kind: "wait", text: LINK_WAIT });
  });
});

describe("reading the server", () => {
  it("an empty or broken answer is a summary of nothing, never an error", () => {
    expect(readOverview(null).summary).toEqual(base);
    expect(readOverview({ summary: { count: -4, minutes: "x" } }).summary.count).toBe(0);
    expect(readOverview({}).bedtime).toBeNull();
  });

  it("only a well formed bedtime is used", () => {
    expect(readBedtime({ bedtime: "23:00", winddown: "22:15", basis: "your usual bedtime" })).toEqual({ bedtime: "23:00", winddown: "22:15", basis: "your usual bedtime" });
    for (const bad of [null, {}, { bedtime: "late", winddown: "22:00" }, { bedtime: "23:00" }]) expect(readBedtime(bad)).toBeNull();
  });

  it("the Today row names the bedtime and links to the routine, and is absent without one", () => {
    expect(eveningRow({ bedtime: "23:00", winddown: "22:15", basis: "your chosen bedtime" })).toEqual({ label: "Wind down", value: "Your chosen bedtime is 23:00", href: "/calm?routine=winddown" });
    expect(eveningRow({ bedtime: "23:20", winddown: "22:35", basis: "your usual bedtime" })?.value).toBe("Your usual bedtime is 23:20");
    expect(eveningRow(null)).toBeNull();
  });
});

describe("saving a session", () => {
  it("at least half a minute, one decimal", () => {
    expect(sessionMinutes(0)).toBe(0.5);
    expect(sessionMinutes(10)).toBe(0.5);
    expect(sessionMinutes(300)).toBe(5);
    expect(sessionMinutes(333)).toBe(5.6);
  });

  it("carries a mood only when one was tapped", () => {
    expect(sessionBody("a".repeat(32), "box", 240, null, null)).toEqual({ id: "a".repeat(32), kind: "box", minutes: 4 });
    expect(sessionBody("a".repeat(32), "box", 240, 2, 4)).toMatchObject({ mood_before: 2, mood_after: 4 });
  });

  it("makes ids the server accepts", () => {
    const id = newSessionId(() => "123e4567-e89b-12d3-a456-426614174000");
    expect(id).toMatch(/^[A-Za-z0-9_-]{8,64}$/);
    expect(newSessionId()).toMatch(/^[A-Za-z0-9_-]{8,64}$/);
  });

  it("five moods from very low to great, and nothing else", () => {
    expect(MOODS.map((m) => m.value)).toEqual([1, 2, 3, 4, 5]);
    expect(MOODS[0].label).toBe("Very low");
  });
});

describe("Lights out", () => {
  it("dates tonight's bedtime by the morning it ends", () => {
    expect(nightEnding(new Date(2026, 11, 8, 22, 40))).toBe("2026-12-09");
    expect(nightEnding(new Date(2026, 11, 9, 0, 20))).toBe("2026-12-09");
    expect(nightEnding(new Date(2026, 11, 31, 23, 59))).toBe("2027-01-01");
    expect(nightEnding(new Date(2026, 11, 8, 12, 0))).toBe("2026-12-09");
    expect(nightEnding(new Date(2026, 11, 8, 11, 59))).toBe("2026-12-08");
  });

  it("builds the same body the sleep log takes", () => {
    expect(lightsOutBody("23:05", new Date(2026, 11, 8, 23, 5))).toEqual({ bedtime: "23:05", date: "2026-12-09" });
    expect(clockText(new Date(2026, 11, 8, 7, 4))).toBe("07:04");
  });
});
