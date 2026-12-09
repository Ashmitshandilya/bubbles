/**
 * Insights, Insight lab, Wording and Settings: the small pure decisions behind those tabs, kept apart so they are tested (insights.test.ts).
 * Copy rules: plain words, units and time ranges always shown, no em-dashes, a missing number is "None yet" and never a zero.
 * Privacy: the API already returns nothing for a group of fewer than 20 people; this file only words what it gets, and never guesses one back.
 */
import { NONE, pct } from "./format";

export const MIN_GROUP = 20;

/** A row of one of the Insights tables: numbers, or nothing when fewer than 20 people are behind it. */
export type Cell =
  | { key: string; label: string; suppressed: true }
  | {
      key: string; label: string; suppressed: false; people: number; shown: number; useful: number; answered: number; later: number; fewer: number;
      no_reaction: number; reactions: number; rate: number | null; interval: number[] | null;
    };

export const SMALL_GROUP = `Fewer than ${MIN_GROUP} people, so nothing is shown`;

/** "62% (about 51% to 72%)": a rate always comes with its 95% interval; without both it says why. */
export function ratePhrase(rate: number | null | undefined, interval: number[] | null | undefined): string {
  if (rate === null || rate === undefined || !interval || interval.length !== 2) return `Not enough answers yet (needs ${MIN_GROUP})`;
  return `${pct(rate)} (about ${pct(interval[0])} to ${pct(interval[1])})`;
}

/** Where the marker and the whisker of a rate sit on a 0 to 100 track. */
export function barGeometry(rate: number, interval: number[]): { marker: number; from: number; to: number } {
  const clamp = (n: number) => Math.max(0, Math.min(100, n * 100));
  return { marker: clamp(rate), from: clamp(interval[0]), to: clamp(interval[1]) };
}

export type Canary = { limit: number; alert: boolean; latest: { day: string; people: number; false: number; rate: number | null; interval: number[] | null } | null; daily: { day: string; people: number; false: number; rate: number | null; interval: number[] | null }[] };

export function canarySentence(c: Canary): string {
  const l = c.latest;
  if (!l || l.rate === null) return "The canary has not run yet. It runs once a day after the nightly look.";
  const n = `${l.false} of ${l.people} synthetic people with nothing planted were told something false`;
  return `${n}: ${ratePhrase(l.rate, l.interval)}. The limit is ${pct(c.limit)}.`;
}

export type Alert = { id: string; level: "warn" | "fail"; text: string; tab: string };

/** The tab an alert points to (a name the console knows), else the overview. */
export function alertTab(tab: string): "overview" | "ai" | "api" | "insights" | "todo" {
  return tab === "ai" || tab === "api" || tab === "insights" || tab === "todo" ? tab : "overview";
}

type SettingType = "bool" | "int" | "float" | "percent" | "time" | "enum";
export type Setting = {
  key: string; group: string; type: SettingType; label: string; help: string; default: boolean | number | string; value: boolean | number | string;
  min?: number; max?: number; step?: number; unit?: string; options?: Record<string, string>; changed: boolean; preview: boolean;
  updated_at: string | null; updated_by: string | null;
};

/** A value with its unit, the way the console says it ("3 items", "22:30", "100%", "Off"). */
export function valueWords(s: Pick<Setting, "type" | "unit" | "options">, value: boolean | number | string): string {
  if (s.type === "bool") return value === true ? "On" : "Off";
  if (s.type === "enum") return s.options?.[String(value)] ?? String(value);
  if (s.type === "percent") return `${value}%`;
  if (s.type === "time") return String(value);
  return s.unit ? `${value} ${s.unit}` : String(value);
}

/** What was typed into a setting, checked the way the server checks it (the server still decides). Returns the value or a plain sentence. */
export function readDraft(s: Pick<Setting, "type" | "min" | "max" | "options">, text: string): { value: number | string } | { error: string } {
  if (s.type === "time") return /^([01]\d|2[0-3]):[0-5]\d$/.test(text) ? { value: text } : { error: "Use 24 hour time, like 22:30." };
  if (s.type === "enum") return s.options && text in s.options ? { value: text } : { error: "Choose one of the listed notices." };
  const n = Number(text);
  const whole = s.type === "int" || s.type === "percent";
  if (text.trim() === "" || !Number.isFinite(n) || (whole && !Number.isInteger(n))) return { error: whole ? "Use a whole number." : "Use a number." };
  if (s.min !== undefined && s.max !== undefined && (n < s.min || n > s.max)) return { error: `Use a number from ${s.min} to ${s.max}.` };
  return { value: whole ? n : Math.round(n * 10) / 10 };
}

/** Settings of one group, in the order the server sent them. */
export function inGroup(settings: Setting[], group: string): Setting[] {
  return settings.filter((s) => s.group === group);
}

export function dayLabel(day: string): string {
  const d = new Date(`${day}T00:00:00Z`);
  return Number.isNaN(d.getTime()) ? NONE : d.toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: "UTC" });
}
