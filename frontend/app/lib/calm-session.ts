// What /calm and Today say about calm time. Pure: shapes from backend/calm_api.py and GET /wellness/associations, and the wording built from them.
// Every sentence is a count of what the person did and tapped. Nothing says calm time helped; a link is shown only when the association engine
// has found one under its own false-discovery gate, in its own words, which already say "in your logs" and "not a cause".

export const MOODS = [
  { value: 1, label: "Very low" },
  { value: 2, label: "Low" },
  { value: 3, label: "Okay" },
  { value: 4, label: "Good" },
  { value: 5, label: "Great" },
] as const;

export type CalmKind = "paced" | "box" | "sigh" | "winddown" | "brown" | "pink" | "rain" | "sea" | "drone";

export interface Summary {
  days: number;
  count: number;
  minutes: number;
  days_used: number;
  rated: number;
  better: number;
  same: number;
  worse: number;
}

export interface Bedtime {
  bedtime: string;
  winddown: string;
  basis: string;
}

export interface Overview {
  summary: Summary;
  /** Only a bedtime the person chose or usually keeps. Never a guess from a wake time. */
  bedtime: Bedtime | null;
}

const object = (value: unknown): Record<string, unknown> | undefined => (value && typeof value === "object" && !Array.isArray(value) ? (value as Record<string, unknown>) : undefined);
const count = (value: unknown): number => (typeof value === "number" && Number.isFinite(value) && value >= 0 ? value : 0);
const text = (value: unknown): string | null => (typeof value === "string" && value.trim() ? value : null);

export function readBedtime(raw: unknown): Bedtime | null {
  const b = object(raw);
  const bedtime = text(b?.bedtime);
  const winddown = text(b?.winddown);
  return bedtime && winddown && /^\d{2}:\d{2}$/.test(bedtime) ? { bedtime, winddown, basis: text(b?.basis) ?? "" } : null;
}

export function readOverview(raw: unknown): Overview {
  const s = object(object(raw)?.summary) ?? {};
  return {
    summary: { days: count(s.days) || 30, count: count(s.count), minutes: count(s.minutes), days_used: count(s.days_used), rated: count(s.rated), better: count(s.better), same: count(s.same), worse: count(s.worse) },
    bedtime: readBedtime(object(raw)?.bedtime),
  };
}

const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
const minutesText = (m: number) => (m < 60 ? `${Math.round(m)} minutes` : `${Math.round(m / 6) / 10} hours`);

/** How much calm time there was. A person who has not used it yet gets an invitation, never a count of zero dressed as a failure. */
export function usageLine(s: Summary): string {
  if (!s.count) return "Nothing here yet. Your first session will show up here.";
  return `${plural(s.count, "session")} on ${plural(s.days_used, "day")} in the last ${s.days} days, about ${minutesText(s.minutes)} in all.`;
}

/** What people tapped before and after. Counted, not explained: it says how it went, not why. Under three rated sessions it says what is missing. */
export function moodLine(s: Summary): string {
  if (s.rated < 3) return "Tap how you feel before and after a few sessions, and this shows how they went for you.";
  const parts = [`${s.better} of ${s.rated} felt better`, `${s.same} felt the same`, `${s.worse} felt lower`].filter((_, i) => [s.better, s.same, s.worse][i] > 0);
  return `Of the ${s.rated} sessions where you tapped before and after: ${parts.join(", ")}.`;
}

export const LINK_ID = "calm_minutes->sleep_hours";
export const LINK_WAIT = "Bubbles checks whether calm time and your sleep move together once you have logged both on enough days. It will say so only if the pattern holds up, and it will never say calm time is the cause.";

interface Association { id?: string; text?: string; n_days?: number }
interface Gap { id?: string; text?: string }

/** The one sentence under "What your logs say": the engine's own wording when a link held up, its gap text when more days are needed, otherwise the plain wait. */
export function linkLine(raw: unknown): { kind: "found" | "gap" | "wait"; text: string } {
  const body = object(raw) ?? {};
  const found = (Array.isArray(body.insights) ? (body.insights as Association[]) : []).find((i) => i.id === LINK_ID && text(i.text));
  if (found?.text) return { kind: "found", text: found.text };
  const gap = (Array.isArray(body.gaps) ? (body.gaps as Gap[]) : []).find((g) => g.id === LINK_ID && text(g.text));
  return gap?.text ? { kind: "gap", text: gap.text } : { kind: "wait", text: LINK_WAIT };
}

/** A fresh id for one session (the same id again replaces it, so a retry never counts twice). */
export function newSessionId(random: () => string = () => globalThis.crypto.randomUUID()): string {
  return random().replace(/-/g, "").slice(0, 32);
}

export interface SessionBody {
  id: string;
  kind: CalmKind;
  minutes: number;
  mood_before?: number;
  mood_after?: number;
}

/** Minutes the server will take: at least half a minute, one decimal. */
export function sessionMinutes(seconds: number): number {
  return Math.max(0.5, Math.round((Math.max(0, seconds) / 60) * 10) / 10);
}

export function sessionBody(id: string, kind: CalmKind, seconds: number, moodBefore: number | null, moodAfter: number | null): SessionBody {
  return { id, kind, minutes: sessionMinutes(seconds), ...(moodBefore ? { mood_before: moodBefore } : {}), ...(moodAfter ? { mood_after: moodAfter } : {}) };
}

const two = (n: number) => String(n).padStart(2, "0");
const localDay = (d: Date) => `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}`;

/** "Lights out": tonight's bedtime is dated by the morning it ends. From noon on that is tomorrow; after midnight it is today. */
export function nightEnding(now: Date): string {
  const d = new Date(now.getFullYear(), now.getMonth(), now.getDate() + (now.getHours() >= 12 ? 1 : 0));
  return localDay(d);
}

export const clockText = (now: Date) => `${two(now.getHours())}:${two(now.getMinutes())}`;

export function lightsOutBody(bedtime: string, now: Date): { bedtime: string; date: string } {
  return { bedtime, date: nightEnding(now) };
}

/** The row on Today, or null: only in the evening and only when the server sent a bedtime it knows. */
export function eveningRow(raw: unknown): { label: string; value: string; href: string } | null {
  const b = readBedtime(raw);
  return b ? { label: "Wind down", value: `Your ${b.basis === "your chosen bedtime" ? "chosen" : "usual"} bedtime is ${b.bedtime}`, href: "/calm?routine=winddown" } : null;
}
