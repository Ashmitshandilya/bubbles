// The month on Days: four lanes over the last 30 days, and the calendar of logged symptoms. Pure, tested.
// A day with nothing is `null` (drawn as "not logged", never zero); a day older than what was loaded is `undefined` (not shown).

import { dayKey } from "../dashboard/dashboard/today";
import { moodWord } from "../lib/check-in";
import { parseWhen } from "../lib/dates";
import type { TrackerEntry, TrackerResponse } from "../dashboard/dashboard/types";

export const LANES = [
  { id: "sleep", slug: "sleep", label: "Sleep", word: "sleep", href: "/sleep" },
  { id: "mood", slug: "mood", label: "Mood", word: "mood", href: "/mood" },
  { id: "water", slug: "hydration", label: "Water", word: "water", href: "/hydration" },
  { id: "movement", slug: "activity", label: "Movement", word: "movement", href: "/activity" },
] as const;
export type LaneId = (typeof LANES)[number]["id"];

export const MONTH_DAYS = 30;
/** A tracker read stops at this many rows (health_logs.ROW_LIMIT), so days older than the last row are unknown, not empty. */
const ROW_LIMIT = 200;

export interface MonthDay {
  key: string;
  date: Date;
  values: Record<LaneId, number | null | undefined>;
}

export interface Month {
  days: MonthDay[];
  /** Days with a value, per lane. */
  logged: Record<LaneId, number>;
  /** What fills a lane's mark completely: a fixed scale for mood, else the most in this window (with a floor). */
  top: Record<LaneId, number>;
}

const PICK: Record<LaneId, (e: TrackerEntry) => number | undefined> = {
  sleep: (e) => e.duration,
  mood: (e) => e.mood,
  water: (e) => e.volume,
  movement: (e) => e.duration,
};
const FLOOR: Record<LaneId, number> = { sleep: 9, mood: 10, water: 2000, movement: 30 };

export function buildMonth(trackers: Partial<Record<string, TrackerResponse>>, now: Date): Month {
  const dates = Array.from({ length: MONTH_DAYS }, (_, i) => new Date(now.getFullYear(), now.getMonth(), now.getDate() - (MONTH_DAYS - 1 - i)));
  const days: MonthDay[] = dates.map((date) => ({ key: dayKey(date), date, values: { sleep: null, mood: null, water: null, movement: null } }));
  const logged = { sleep: 0, mood: 0, water: 0, movement: 0 } as Month["logged"];
  const top = { ...FLOOR };
  for (const lane of LANES) {
    const tracker = trackers[lane.slug];
    const entries = tracker?.entries ?? [];
    const byDay = new Map<string, number[]>();
    // Mood is the day's latest, as on Today (a second tap corrects the first); the rest add up.
    const latestMood = new Map<string, { at: number; value: number }>();
    for (const entry of entries) {
      const value = PICK[lane.id](entry);
      if (typeof value !== "number" || !Number.isFinite(value)) continue;
      const key = dayKey(entry.date);
      byDay.set(key, [...(byDay.get(key) ?? []), value]);
      const at = parseWhen(entry.date).getTime() || 0;
      if (lane.id === "mood" && (latestMood.get(key)?.at ?? -Infinity) <= at) latestMood.set(key, { at, value });
    }
    const oldest = entries.length >= ROW_LIMIT ? entries.map((e) => dayKey(e.date)).sort()[0] : "";
    for (const day of days) {
      // A tracker that did not load is unknown too.
      if (!tracker || day.key <= oldest) { day.values[lane.id] = undefined; continue; }
      const values = byDay.get(day.key);
      if (!values) continue;
      const total = values.reduce((a, b) => a + b, 0);
      const value = lane.id === "mood" ? latestMood.get(day.key)!.value : total;
      day.values[lane.id] = value;
      logged[lane.id] += 1;
      top[lane.id] = Math.max(top[lane.id], value);
    }
  }
  return { days, logged, top };
}

const round1 = (n: number) => Math.round(n * 10) / 10;

export function laneText(lane: LaneId, value: number): string {
  if (lane === "sleep") return `${round1(value)} h`;
  if (lane === "mood") return moodWord(value);
  if (lane === "water") return value >= 1000 ? `${round1(value / 1000)} L` : `${Math.round(value)} ml`;
  return `${Math.round(value)} min`;
}

const list = (words: string[]) => (words.length < 2 ? words.join("") : `${words.slice(0, -1).join(", ")} and ${words[words.length - 1]}`);

/** "Sleep 6 h, mood 7/10. Water and movement not logged." */
export function daySentence(day: MonthDay): string {
  const have = LANES.filter((l) => typeof day.values[l.id] === "number").map((l) => `${l.word} ${l.id === "mood" ? laneText(l.id, day.values[l.id] as number).toLowerCase() : laneText(l.id, day.values[l.id] as number)}`);
  const missing = LANES.filter((l) => day.values[l.id] === null).map((l) => l.word);
  const unknown = LANES.filter((l) => day.values[l.id] === undefined).map((l) => l.word);
  const parts = [
    have.length ? list(have) : "",
    missing.length === LANES.length ? "nothing logged" : missing.length ? `${list(missing)} not logged` : "",
    unknown.length ? `${list(unknown)} not shown here` : "",
  ].filter(Boolean);
  return parts.map((p) => `${p.charAt(0).toUpperCase()}${p.slice(1)}.`).join(" ");
}

/** The wheel's and the rows' words for a screen reader: how many days each lane was logged, and how to go day by day. */
export function monthSummary(month: Month): string {
  const lanes = LANES.map((lane) => `${lane.label} logged on ${month.logged[lane.id]} of ${MONTH_DAYS} days`).join(", ");
  return `Your last ${MONTH_DAYS} days. ${lanes}. Use the day slider below to hear each day.`;
}

export function longDay(date: Date): string {
  return date.toLocaleDateString(undefined, { weekday: "long", day: "numeric", month: "long" });
}

export interface SymptomDay {
  key: string;
  date: Date;
  /** Highest severity logged that day (null when logged without one). */
  severity: number | null;
  names: string[];
}

/** The last `days` days, each with what was logged as a symptom. A day without one means none was logged, not that there was none. */
export function symptomDays(entries: { date: string; symptom?: unknown; severity?: unknown }[], now: Date, days = 90): SymptomDay[] {
  const out: SymptomDay[] = Array.from({ length: days }, (_, i) => {
    const date = new Date(now.getFullYear(), now.getMonth(), now.getDate() - (days - 1 - i));
    return { key: dayKey(date), date, severity: null, names: [] };
  });
  const byKey = new Map(out.map((d) => [d.key, d]));
  for (const entry of entries) {
    const day = byKey.get(dayKey(entry.date));
    if (!day) continue;
    day.names.push(typeof entry.symptom === "string" && entry.symptom ? entry.symptom : "Symptom");
    if (typeof entry.severity === "number") day.severity = Math.max(day.severity ?? 0, entry.severity);
  }
  return out;
}
