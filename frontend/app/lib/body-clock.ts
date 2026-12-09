// The body clock on /sleep and Today: the shape of GET /me/body-clock and the few pure helpers its screens need.
// The words themselves come from the server (fixed wording with the person's own numbers); nothing here invents one.

export type ClockWord = "early" | "between" | "late";

interface BodyClockGap {
  text: string;
  detail: string;
  nights_to_go: number;
  free_nights_to_go: number;
}

export interface BodyClock {
  ready: boolean;
  window_days: number;
  off_weekdays: number[];
  disclaimer: string;
  counts: { logged: number; timed: number; free: number };
  need: { nights: number; free_nights: number };
  gap: BodyClockGap | null;
  prior: { answer: string; text: string } | null;
  chronotype: { word: ClockWord; mid_sleep: string; free_nights: number; work_nights: number; corrected: boolean; text: string } | null;
  social_jet_lag: { hours: number; direction: "earlier" | "later"; text: string } | null;
  caffeine: { cutoff: string; bedtime: string; text: string } | null;
  light: { time: string; text: string } | null;
  workouts: {
    usual_time: string | null;
    sessions: number;
    text?: string;
    gap: string | null;
    sleep_after: { text: string; diff_minutes: number; with_n: number; without_n: number } | null;
  } | null;
}

export const BODY_CLOCK_PATH = "/me/body-clock";

/** Monday is 0, as on the server. */
export const WEEKDAY_OPTIONS = [
  { value: 0, label: "Mon" },
  { value: 1, label: "Tue" },
  { value: 2, label: "Wed" },
  { value: 3, label: "Thu" },
  { value: 4, label: "Fri" },
  { value: 5, label: "Sat" },
  { value: 6, label: "Sun" },
] as const;

const WORD_LABEL: Record<ClockWord, string> = { early: "Early", between: "In between", late: "Late" };

export function wordLabel(word: ClockWord): string {
  return WORD_LABEL[word];
}

/** The free days after one chip is pressed. The last one cannot be turned off: the estimate needs at least one free day. */
export function toggleFreeDay(selected: number[], day: number): number[] {
  if (!selected.includes(day)) return [...selected, day].sort((a, b) => a - b);
  return selected.length > 1 ? selected.filter((d) => d !== day) : selected;
}

/** "5 of 14 nights have a bedtime and wake time, 1 of 4 on free days", so a gap says how far along it is. */
export function progressLine(counts: BodyClock["counts"], need: BodyClock["need"]): string {
  const nights = Math.min(counts.timed, need.nights);
  const free = Math.min(counts.free, need.free_nights);
  return `${nights} of ${need.nights} nights have a bedtime and a wake time, ${free} of ${need.free_nights} on free days`;
}

/** The social jet lag value as a short phrase: "2 h later". */
export function jetLagValue(lag: NonNullable<BodyClock["social_jet_lag"]>): string {
  return `${lag.hours} h ${lag.direction}`;
}
