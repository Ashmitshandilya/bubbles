// Quit support (/quit): the shapes the server sends, tolerant readers, and the few pure helpers the screen uses. The rules (consent, the alcohol screen, what a slip
// means, every sentence Bubbles says) live on the server; nothing here decides whether someone should see a doctor or counts a day.

import { readPurpose, type ConsentPurpose } from "./consents";

export type HabitId = "tobacco" | "alcohol" | "porn";
export type Status = "on_track" | "urge" | "slip";
type Option = { id: string; label: string };
export type HabitOption = { id: HabitId; label: string; goals: Option[]; forms: Option[] };
export type AuditQuestion = { id: string; text: string; options: string[] };
type Options = { habits: HabitOption[]; triggers: Option[]; helped: Option[]; statuses: Option[]; audit: AuditQuestion[]; limits: { reasons: number; ifThen: number; text: number } };
type Milestone = { days: number; word: string; date: string; fact: string | null };
export type Progress = {
  monthOnTrack: number; monthSlips: number; monthElapsed: number; monthUnchecked: number; monthDays: number; longestRun: number; ring: number;
  moneySaved: number | null; today: Status | null; milestones: Milestone[]; unitsWeek: number | null; unitsWeekDaysLogged: number; unitsGoal: number | null;
};
export type CalendarDay = { date: string; state: Status | null };
export type Plan = {
  habit: HabitId; goal: string; start: string; reasons: string[]; ifThen: { when: string; then: string }[]; dailySpend: number | null; unitsWeek: number | null;
  goalText: string | null; forms: string[]; audit: { score: number; doctorFirst: boolean; daily: boolean } | null;
  progress: Progress; calendar: CalendarDay[]; riskWindow: string | null; timeline: string | null; notes: string[];
};
type Helpline = { name: string; number: string; note: string };
export type QuitState = {
  consent: ConsentPurpose | null; menu: { shown: boolean; name: "Quit" | "Habits" }; options: Options; banner: string; helplines: Helpline[]; plans: Plan[];
  suggest: HabitId[]; hardWeek: string | null; today: string;
};
export type Safety = { kind: string; message?: string };
export type QuitResult = { kind: "state"; state: QuitState; slip: { reply: string; next: string; ask: string } | null } | { kind: "safety"; safety: Safety } | { kind: "problem"; message: string };

type Obj = Record<string, unknown>;
const obj = (v: unknown): Obj => (v && typeof v === "object" && !Array.isArray(v) ? (v as Obj) : {});
const str = (v: unknown): string => (typeof v === "string" ? v : "");
const strOrNull = (v: unknown): string | null => (typeof v === "string" && v ? v : null);
const num = (v: unknown): number => (typeof v === "number" && Number.isFinite(v) ? v : 0);
const numOrNull = (v: unknown): number | null => (typeof v === "number" && Number.isFinite(v) ? v : null);
const arr = (v: unknown): unknown[] => (Array.isArray(v) ? v : []);
const HABITS: readonly HabitId[] = ["tobacco", "alcohol", "porn"];
const STATUSES: readonly Status[] = ["on_track", "urge", "slip"];
const status = (v: unknown): Status | null => STATUSES.find((s) => s === v) ?? null;
const list = (v: unknown): Option[] => arr(v).map((o) => ({ id: str(obj(o).id), label: str(obj(o).label) })).filter((o) => o.id);

function readOptions(raw: unknown): Options {
  const r = obj(raw);
  const limits = obj(r.limits);
  return {
    habits: arr(r.habits).flatMap((h) => {
      const o = obj(h);
      const id = HABITS.find((x) => x === o.id);
      return id ? [{ id, label: str(o.label), goals: list(o.goals), forms: list(o.forms) }] : [];
    }),
    triggers: list(r.triggers), helped: list(r.helped), statuses: list(r.statuses),
    audit: arr(r.audit).map((q) => ({ id: str(obj(q).id), text: str(obj(q).text), options: arr(obj(q).options).map(str) })).filter((q) => q.id),
    limits: { reasons: num(limits.reasons) || 5, ifThen: num(limits.if_then) || 3, text: num(limits.text) || 140 },
  };
}

function readProgress(raw: unknown): Progress {
  const p = obj(raw);
  return {
    monthOnTrack: num(p.month_on_track), monthSlips: num(p.month_slips), monthElapsed: num(p.month_elapsed), monthUnchecked: num(p.month_unchecked), monthDays: num(p.month_days) || 30,
    longestRun: num(p.longest_run), ring: Math.min(1, Math.max(0, num(p.ring))), moneySaved: numOrNull(p.money_saved), today: status(p.today),
    milestones: arr(p.milestones).map((m) => ({ days: num(obj(m).days), word: str(obj(m).word), date: str(obj(m).date), fact: strOrNull(obj(m).fact) })).filter((m) => m.days > 0),
    unitsWeek: numOrNull(p.units_week), unitsWeekDaysLogged: num(p.units_week_days_logged), unitsGoal: numOrNull(p.units_goal),
  };
}

function readPlan(raw: unknown): Plan | null {
  const r = obj(raw);
  const habit = HABITS.find((h) => h === r.habit);
  if (!habit) return null;
  const audit = obj(r.audit);
  return {
    habit, goal: str(r.goal), start: str(r.start), reasons: arr(r.reasons).map(str).filter(Boolean),
    ifThen: arr(r.if_then).map((p) => ({ when: str(obj(p).when), then: str(obj(p).then) })).filter((p) => p.when && p.then),
    dailySpend: numOrNull(r.daily_spend), unitsWeek: numOrNull(r.units_week), goalText: strOrNull(r.goal_text), forms: arr(r.forms).map(str),
    audit: typeof audit.score === "number" ? { score: audit.score, doctorFirst: audit.doctor_first === true, daily: audit.daily === true } : null,
    progress: readProgress(r.progress),
    calendar: arr(r.calendar).map((d) => ({ date: str(obj(d).date), state: status(obj(d).state) })).filter((d) => d.date),
    riskWindow: strOrNull(obj(r.risk_window).text), timeline: strOrNull(r.timeline), notes: arr(r.notes).map(str).filter(Boolean),
  };
}

export function readState(raw: unknown): QuitState | null {
  const r = obj(raw);
  if (r.status !== "success") return null;
  const menu = obj(r.menu);
  return {
    consent: readPurpose(r.consent), menu: { shown: menu.shown === true, name: menu.name === "Habits" ? "Habits" : "Quit" }, options: readOptions(r.options),
    banner: str(r.review_banner), helplines: arr(r.helplines).map((h) => ({ name: str(obj(h).name), number: str(obj(h).number), note: str(obj(h).note) })).filter((h) => h.name),
    plans: arr(r.plans).map(readPlan).filter((p): p is Plan => p !== null), suggest: arr(r.suggest).flatMap((h) => HABITS.filter((x) => x === h)),
    hardWeek: strOrNull(r.hard_week), today: str(r.today),
  };
}

export async function readResult(res: Response): Promise<QuitResult> {
  let body: unknown = null;
  try {
    body = await res.json();
  } catch {
    /* not JSON: a plain problem below */
  }
  const r = obj(body);
  if (res.ok && r.status === "not_saved") return { kind: "safety", safety: { kind: str(obj(r.safety).kind), message: strOrNull(obj(r.safety).message) ?? undefined } };
  const state = res.ok ? readState(body) : null;
  if (state) {
    const s = obj(r.slip);
    return { kind: "state", state, slip: str(s.reply) ? { reply: str(s.reply), next: str(s.next), ask: str(s.ask) } : null };
  }
  const detail = r.detail;
  return { kind: "problem", message: typeof detail === "string" && detail ? detail : "That did not save. Nothing changed. Please try again." };
}

/** The answer to POST /quit/audit: whether the three answers mean "see a doctor before you stop", with the server's own two lines. Null when it could not be read. */
export function readAudit(raw: unknown): { doctorFirst: boolean; lines: string[] } | null {
  const r = obj(raw);
  if (r.status !== "success" || typeof r.doctor_first !== "boolean") return null;
  return { doctorFirst: r.doctor_first, lines: [strOrNull(r.line), strOrNull(r.watch)].filter((l): l is string => l !== null) };
}

// ---- pure helpers -----------------------------------------------------------------------------------------------------------------------

/** "12 days on track this month", one line for the ring's middle. A count of days the person checked in; never "days since". */
export function ringWords(p: Progress): string {
  return p.monthOnTrack === 1 ? "1 day on track this month" : `${p.monthOnTrack} days on track this month`;
}

/** What the person has not checked in is a gap, said as a gap. Empty when nothing is missing. */
export function gapWords(p: Progress): string {
  if (p.monthUnchecked <= 0) return "";
  return p.monthUnchecked === 1 ? "1 day not checked in" : `${p.monthUnchecked} days not checked in`;
}

export function moneyWords(rupees: number | null): string | null {
  return rupees === null ? null : `₹${Math.round(rupees).toLocaleString("en-IN")}`;
}

/** The alcohol week against the goal; a gap when no day this week has units. */
export function unitsWords(p: Progress): string {
  if (p.unitsWeek === null) return "No units logged this week";
  const days = p.unitsWeekDaysLogged === 1 ? "1 day" : `${p.unitsWeekDaysLogged} days`;
  return p.unitsGoal !== null ? `${p.unitsWeek} of ${p.unitsGoal} units (${days} logged)` : `${p.unitsWeek} units (${days} logged)`;
}

/** The urge wave over three minutes: it rises for a minute, peaks, then falls. Returns the phase word and the wave's height from 0 to 1. Pure, so it is tested. */
export const SURF_SECONDS = 180;
export function surf(elapsed: number): { phase: "rising" | "peak" | "falling" | "done"; height: number; words: string } {
  const t = Math.max(0, elapsed);
  if (t >= SURF_SECONDS) return { phase: "done", height: 0, words: "It has passed, or it is smaller. Either way, you rode it out." };
  const height = Math.sin((Math.PI * t) / SURF_SECONDS) ** 1.2;
  if (t < 60) return { phase: "rising", height, words: "It is rising. Notice where you feel it. You do not have to do anything." };
  if (t < 120) return { phase: "peak", height, words: "This is the peak. Urges do not last. Keep watching it." };
  return { phase: "falling", height, words: "It is falling. Stay with it a little longer." };
}

/** A breathing cycle: four seconds in, six out. */
export function breath(elapsed: number): { phase: "in" | "out"; left: number } {
  const t = Math.max(0, elapsed) % 10;
  return t < 4 ? { phase: "in", left: Math.ceil(4 - t) } : { phase: "out", left: Math.ceil(10 - t) };
}

export const clock = (seconds: number): string => `${Math.floor(Math.max(0, seconds) / 60)}:${String(Math.floor(Math.max(0, seconds) % 60)).padStart(2, "0")}`;

export type PlanForm = {
  goal: string; forms: string[]; reasons: string[]; ifThen: { when: string; then: string }[]; dailySpend: string; unitsWeek: string; goalText: string; answers: (number | null)[]; daily: boolean;
};

export function blankForm(habit: HabitOption, plan?: Plan): PlanForm {
  return {
    goal: plan?.goal ?? habit.goals[0]?.id ?? "", forms: plan?.forms ?? (habit.id === "tobacco" ? ["smoking"] : []), reasons: plan?.reasons.length ? plan.reasons : [""],
    ifThen: plan?.ifThen ?? [], dailySpend: plan?.dailySpend != null ? String(plan.dailySpend) : "", unitsWeek: plan?.unitsWeek != null ? String(plan.unitsWeek) : "",
    goalText: plan?.goalText ?? "", answers: [null, null, null], daily: plan?.audit?.daily ?? false,
  };
}

const maybe = (s: string): number | null => {
  const n = Number(s.trim().replace(",", "."));
  return s.trim() !== "" && Number.isFinite(n) ? n : null;
};

/** The body of PUT /quit/plans/{habit}. Empty reasons and half-filled if-then plans are left out; the server still checks everything. */
export function planBody(habit: HabitId, f: PlanForm): Record<string, unknown> {
  const body: Record<string, unknown> = {
    goal: f.goal, reasons: f.reasons.map((r) => r.trim()).filter(Boolean),
    if_then: f.ifThen.map((p) => ({ when: p.when.trim(), then: p.then.trim() })).filter((p) => p.when && p.then), daily_spend: maybe(f.dailySpend),
  };
  if (habit === "tobacco") body.forms = f.forms;
  if (habit === "porn") body.goal_text = f.goalText.trim() || null;
  if (habit === "alcohol") {
    body.units_week = maybe(f.unitsWeek);
    if (f.answers.every((a) => a !== null)) body.audit = { answers: f.answers, daily: f.daily };
  }
  return body;
}

/** True when the three alcohol questions are all answered, so the screen can ask the server for the score. */
export const auditReady = (f: PlanForm): boolean => f.answers.every((a) => a !== null);

/** Which habit the Quit page opens the helper or the slip note for, from the `?urge=` or `?slip=` address that Talk links to. */
export function launch(search: string): { urge: HabitId | null; slip: HabitId | null } {
  const p = new URLSearchParams(search);
  const pick = (k: string): HabitId | null => HABITS.find((h) => h === p.get(k)) ?? null;
  return { urge: pick("urge"), slip: pick("slip") };
}

/** The sentence for a calendar day, for a screen reader. */
export function dayLabel(d: CalendarDay): string {
  const word = d.state === "slip" ? "a slip" : d.state === "urge" ? "had an urge" : d.state === "on_track" ? "on track" : "not checked in";
  return `${d.date}: ${word}`;
}
