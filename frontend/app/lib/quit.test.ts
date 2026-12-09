import { describe, expect, it } from "vitest";
import { readAudit, blankForm, breath, clock, dayLabel, gapWords, launch, moneyWords, planBody, readResult, readState, ringWords, surf, unitsWords, type Progress } from "./quit";

const progress = (over: Partial<Progress> = {}): Progress => ({ monthOnTrack: 0, monthSlips: 0, monthElapsed: 9, monthUnchecked: 9, monthDays: 31, longestRun: 0, ring: 0, moneySaved: null, today: null, milestones: [], unitsWeek: null, unitsWeekDaysLogged: 0, unitsGoal: null, ...over });
const server = {
  status: "success", consent: null, menu: { shown: true, name: "Habits" }, review_banner: "waiting", helplines: [], suggest: ["tobacco", "x"], hard_week: null, today: "2026-12-09",
  options: { habits: [{ id: "tobacco", label: "Tobacco", goals: [{ id: "quit", label: "Stop on a date" }], forms: [{ id: "smoking", label: "Cigarettes" }] }, { id: "weird", label: "x", goals: [], forms: [] }], triggers: [{ id: "stress", label: "Stress" }], helped: [], statuses: [], audit: [], limits: { reasons: 5, if_then: 3, text: 140 } },
  plans: [{ habit: "tobacco", goal: "quit", start: "2026-12-01", notes: ["Ask a doctor"], progress: { month_on_track: 3, month_days: 31, ring: 0.1 }, calendar: [{ date: "2026-12-01", state: "slip" }, { date: "2026-12-02", state: "nonsense" }] }, { habit: "cannabis" }],
};

describe("reading the server", () => {
  it("keeps only what it knows and never trusts the rest", () => {
    const s = readState(server)!;
    expect(s.menu).toEqual({ shown: true, name: "Habits" });
    expect(s.options.habits.map((h) => h.id)).toEqual(["tobacco"]);
    expect(s.plans.map((p) => p.habit)).toEqual(["tobacco"]);
    expect(s.plans[0].calendar.map((d) => d.state)).toEqual(["slip", null]);
    expect(s.plans[0].notes).toEqual(["Ask a doctor"]);
    expect(s.suggest).toEqual(["tobacco"]);
    expect(readState({ status: "error" })).toBeNull();
    expect(readState(null)).toBeNull();
  });
  it("reads a safety answer, a slip reply and a plain problem", async () => {
    const res = (body: unknown, ok = true) => ({ ok, json: async () => body }) as unknown as Response;
    expect((await readResult(res({ status: "not_saved", safety: { kind: "crisis", message: "m" } }))).kind).toBe("safety");
    const slip = await readResult(res({ ...server, slip: { reply: "One slip", next: "n", ask: "a" } }));
    expect(slip.kind === "state" && slip.slip?.reply).toBe("One slip");
    expect(await readResult(res({ detail: "Choose today" }, false))).toEqual({ kind: "problem", message: "Choose today" });
  });
});

describe("words never reset and never read a gap as good", () => {
  it("counts days on track and names the gap", () => {
    expect(ringWords(progress({ monthOnTrack: 1 }))).toBe("1 day on track this month");
    expect(ringWords(progress({ monthOnTrack: 5 }))).toBe("5 days on track this month");
    expect(gapWords(progress({ monthUnchecked: 0 }))).toBe("");
    expect(gapWords(progress({ monthUnchecked: 4 }))).toBe("4 days not checked in");
    for (const s of [ringWords(progress()), gapWords(progress()), unitsWords(progress())]) expect(s).not.toMatch(/reset|days since|streak/i);
  });
  it("money and units", () => {
    expect(moneyWords(null)).toBeNull();
    expect(moneyWords(12500)).toBe("₹12,500");
    expect(unitsWords(progress())).toBe("No units logged this week");
    expect(unitsWords(progress({ unitsWeek: 4, unitsWeekDaysLogged: 2, unitsGoal: 7 }))).toBe("4 of 7 units (2 days logged)");
  });
  it("labels a day for a screen reader", () => {
    expect(dayLabel({ date: "2026-12-01", state: "slip" })).toBe("2026-12-01: a slip");
    expect(dayLabel({ date: "2026-12-02", state: null })).toBe("2026-12-02: not checked in");
  });
});

describe("the urge wave", () => {
  it("rises, peaks mid-way, falls and ends at zero", () => {
    expect(surf(0).phase).toBe("rising");
    expect(surf(90).phase).toBe("peak");
    expect(surf(90).height).toBeCloseTo(1, 1);
    expect(surf(150).phase).toBe("falling");
    expect(surf(180)).toMatchObject({ phase: "done", height: 0 });
    expect(surf(-5).height).toBe(0);
    expect(surf(60).height).toBeGreaterThan(surf(10).height);
    expect(surf(170).height).toBeLessThan(surf(120).height);
  });
  it("breathes four in and six out, and formats the clock", () => {
    expect(breath(0)).toEqual({ phase: "in", left: 4 });
    expect(breath(5)).toEqual({ phase: "out", left: 5 });
    expect(breath(10)).toEqual({ phase: "in", left: 4 });
    expect(clock(185)).toBe("3:05");
    expect(clock(-3)).toBe("0:00");
  });
  it("never uses a shame word", () => {
    for (const t of [0, 30, 90, 150, 200]) expect(surf(t).words).not.toMatch(/fail|relapse|reset|clean|dirty|weak/i);
  });
});

describe("the alcohol screen answer", () => {
  it("reads the doctor lines the server wrote and nothing else", () => {
    expect(readAudit({ status: "success", doctor_first: true, line: "See a doctor", watch: "Call 112" })).toEqual({ doctorFirst: true, lines: ["See a doctor", "Call 112"] });
    expect(readAudit({ status: "success", doctor_first: false, line: null, watch: null })).toEqual({ doctorFirst: false, lines: [] });
    expect(readAudit({ status: "success" })).toBeNull();
    expect(readAudit(null)).toBeNull();
  });
});

describe("the plan form", () => {
  const habit = readState(server)!.options.habits[0];
  it("drops empty reasons and half-filled plans", () => {
    const f = { ...blankForm(habit), reasons: [" my kids ", ""], ifThen: [{ when: "after lunch", then: "walk" }, { when: "x", then: "" }], dailySpend: "100" };
    expect(planBody("tobacco", f)).toEqual({ goal: "quit", reasons: ["my kids"], if_then: [{ when: "after lunch", then: "walk" }], daily_spend: 100, forms: ["smoking"] });
  });
  it("sends the alcohol screen only when all three are answered", () => {
    const a = { ...habit, id: "alcohol" as const, goals: [{ id: "cut_down", label: "x" }], forms: [] };
    const f = blankForm(a);
    expect(planBody("alcohol", f).audit).toBeUndefined();
    expect(planBody("alcohol", { ...f, answers: [1, 2, 0], daily: true, unitsWeek: "7" })).toMatchObject({ audit: { answers: [1, 2, 0], daily: true }, units_week: 7 });
  });
  it("opens the urge helper from a Talk link", () => {
    expect(launch("?urge=alcohol")).toEqual({ urge: "alcohol", slip: null });
    expect(launch("?slip=tobacco")).toEqual({ urge: null, slip: "tobacco" });
    expect(launch("?urge=cannabis")).toEqual({ urge: null, slip: null });
  });
});
