// One-tap logging on Today: what each tile offers, what it shows for today, and the body each tap sends.
// A tile with nothing logged says so (a gap); a tracker that could not be read says that instead.
import { daysAgo } from "../dashboard/dashboard/today";
import { parseWhen } from "./dates";
import type { TrackerEntry } from "../dashboard/dashboard/types";

export type CheckKind = "sleep" | "mood" | "hydration" | "activity";
/** What a tap on Today can log: the four lanes, and a meal (its words follow the time of day, so it is built when tapped). */
export type LogKind = CheckKind | "nutrition";

interface Choice {
  label: string;
  /** What the status line says once it is saved. */
  said: string;
  body: (today: string) => Record<string, string | number>;
}

interface Check {
  label: string;
  question: string;
  path: string;
  more: string;
  choices: Choice[];
}

const hours = (n: number): Choice => ({ label: `${n} h`, said: `${n} h of sleep`, body: (date) => ({ duration: n, date }) });
const mood = (value: number, label: string): Choice => ({ label, said: `mood: ${label.toLowerCase()}`, body: () => ({ mood: value }) });
const water = (ml: number): Choice => ({ label: `${ml} ml`, said: `${ml} ml of water`, body: () => ({ volume: ml }) });
const walk = (min: number): Choice => ({ label: `${min} min`, said: `a ${min} minute walk`, body: () => ({ type: "Walk", duration: min }) });

/** The same five words and numbers as the Mood page. */
const MOOD_WORDS: Array<[number, string]> = [[2, "Awful"], [4, "Low"], [6, "Okay"], [8, "Good"], [10, "Great"]];

/** The word for a mood score: the five taps' own words, or "7/10" between them. Today, the last 7 days and Days all say it this way. */
export function moodWord(score: number): string {
  return MOOD_WORDS.find(([v]) => v === score)?.[1] ?? `${Math.round(score * 10) / 10}/10`;
}

export const CHECKS: Record<CheckKind, Check> = {
  sleep: { label: "Sleep", question: "How long did you sleep?", path: "/health/sleep", more: "/sleep?log=1", choices: [5, 6, 7, 8, 9].map(hours) },
  mood: { label: "Mood", question: "How are you feeling?", path: "/health/mood", more: "/mood?log=1", choices: MOOD_WORDS.map(([v, word]) => mood(v, word)) },
  hydration: { label: "Water", question: "How much water?", path: "/health/hydration", more: "/hydration?log=1", choices: [150, 250, 500].map(water) },
  activity: { label: "Movement", question: "How long did you walk?", path: "/health/activity", more: "/activity?log=1", choices: [10, 20, 30, 45, 60].map(walk) },
};

type MealType = "breakfast" | "lunch" | "snack" | "dinner";

/** The meal a tap means at this hour of the person's own day. */
export function mealType(now: Date): MealType {
  const h = now.getHours();
  if (h >= 4 && h < 11) return "breakfast";
  if (h >= 11 && h < 16) return "lunch";
  if (h >= 16 && h < 18) return "snack";
  return "dinner";
}

const MEAL_SIZES = [["Light", "light"], ["Usual", "usual"], ["Big", "big"]] as const;

/** Meals in a tap: light, usual or big, as the meal this hour means. What was eaten can be added on the Meals page. */
export function mealCheck(now: Date): Check {
  const meal = mealType(now);
  return {
    label: "Meals",
    question: `How was your ${meal}?`,
    path: "/health/nutrition",
    more: "/nutrition?log=1",
    choices: MEAL_SIZES.map(([label, word]) => ({ label, said: `a ${word} ${meal}`, body: () => ({ description: `${label} ${meal}`, meal_type: meal }) })),
  };
}

export function checkFor(kind: LogKind, now: Date): Check {
  return kind === "nutrition" ? mealCheck(now) : CHECKS[kind];
}

const sum = (values: number[]) => values.reduce((a, b) => a + b, 0);
const round1 = (n: number) => Math.round(n * 10) / 10;

/** Today's total (sleep, water, movement) or latest word (mood) from the person's own entries; null when nothing is logged today. */
export function todayValue(kind: CheckKind, entries: TrackerEntry[], now: Date): string | null {
  const today = entries.filter((e) => daysAgo(e.date, now) === 0);
  const pick = (read: (e: TrackerEntry) => number | undefined) => today.map(read).filter((n): n is number => typeof n === "number" && Number.isFinite(n));
  if (kind === "mood") {
    // Newest by the moment it was logged. A calendar day ("2026-12-28", or that day's UTC midnight from chat) counts as the start of
    // that local day, so a tap later the same day wins; comparing the strings put a chat day ahead of an evening tap in India.
    const when = (e: TrackerEntry) => parseWhen(e.date).getTime() || 0;
    const latest = [...today].filter((e) => typeof e.mood === "number").sort((a, b) => when(b) - when(a))[0]?.mood;
    if (latest === undefined) return null;
    return moodWord(latest);
  }
  const values = pick(kind === "hydration" ? (e) => e.volume : (e) => e.duration);
  if (!values.length) return null;
  const total = sum(values);
  if (kind === "sleep") return `${round1(total)} h`;
  if (kind === "activity") return `${Math.round(total)} min`;
  return total >= 1000 ? `${round1(total / 1000)} L` : `${Math.round(total)} ml`;
}
