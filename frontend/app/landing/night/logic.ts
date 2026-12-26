// The small pure rules behind the landing's working demos. Tested in logic.test.ts.
import { FITNESS_DEFAULT, FITNESS_REASONS, FITNESS_WORDS, GUESSES, MOOD_SERIES, SLEEP_SERIES } from "./data";

/** The learning loop's rule for speaking a link: right at least 65% of the time over 6 or more guesses. */
const isEarned = (l: { held: number; guesses: number }) => l.guesses >= 6 && l.held / l.guesses >= 0.65;

export type Parsed = { text: string; ask: boolean };

/** What "log a day in one sentence" understands. Symptoms and medicine are always asked first, never saved at once. */
export function parseLog(input: string): Parsed[] {
  const s = input.toLowerCase();
  const out: Parsed[] = [];
  const sleep = s.match(/(\d+(?:\.\d+)?)\s*(?:h\b|hrs?|hours?)/);
  if (sleep) out.push({ text: `Sleep ${sleep[1]} h`, ask: false });
  const water = s.match(/(\d+)\s*(?:glass(?:es)?|cups?)\s*(?:of\s*)?water/) ?? s.match(/(\d+(?:\.\d+)?)\s*l(?:itres?|iters?)?\b/);
  if (water) out.push({ text: `Water ${water[1]}${/glass|cup/.test(water[0]) ? " glasses" : " L"}`, ask: false });
  const mood = s.match(/\b(calm|happy|good|great|okay|ok|tired|low|sad|anxious|stressed|irritable)\b/);
  if (mood) out.push({ text: `Mood: ${mood[1]}`, ask: false });
  const steps = s.match(/(\d[\d,]*)\s*steps/);
  if (steps) out.push({ text: `Steps ${steps[1]}`, ask: false });
  for (const w of ["headache", "cramps", "fever", "nausea", "cough", "back pain", "dizzy"]) {
    if (s.includes(w)) out.push({ text: w[0].toUpperCase() + w.slice(1), ask: true });
  }
  if (/\b(paracetamol|ibuprofen|tablet|pill|medicine)\b/.test(s)) out.push({ text: "Medicine", ask: true });
  return out;
}

/** The phase words for a day of a 28-day sample cycle. Estimates, and labelled so. */
export function cyclePhase(day: number): string {
  if (day <= 5) return "Period, from your logs";
  if (day <= 11) return "Follicular phase (estimate)";
  if (day <= 16) return "Likely fertile window (estimate)";
  if (day <= 24) return "Luteal phase (estimate)";
  return "Period likely in a few days";
}

export type CycleTone = "period" | "window" | "plain";
export function cycleTone(index: number): CycleTone {
  return index < 5 ? "period" : index >= 11 && index <= 16 ? "window" : "plain";
}

/** Readiness in words and the reasons behind them, never a score. */
export function fitness(on: readonly (keyof typeof FITNESS_REASONS)[]): { words: string; reasons: string[] } {
  return { words: FITNESS_WORDS[Math.min(on.length, FITNESS_WORDS.length - 1)], reasons: on.length ? on.map((k) => FITNESS_REASONS[k]) : FITNESS_DEFAULT };
}

export function careCount(checked: number): string {
  return checked === 1 ? "1 question ready to take along" : `${checked} questions ready to take along`;
}

/** What the learning ring shows after `k` guesses: Bubbles only speaks once a link has held up (65% of 6 or more). */
export function learnState(k: number): { held: number; guesses: number; rate: number; earned: boolean; text: string; count: string } {
  const guesses = Math.min(k, GUESSES.length);
  const held = GUESSES.slice(0, guesses).reduce<number>((s, g) => s + g, 0);
  const rate = guesses ? held / guesses : 0;
  const earned = isEarned({ held, guesses });
  const text = earned ? "Held up. Now Bubbles can mention it, gently." : guesses < 6 ? "Still checking. Saying nothing yet." : "Not reliable enough. Saying nothing.";
  return { held, guesses, rate, earned, text, count: `${held} of ${guesses} ${guesses === 1 ? "guess" : "guesses"} right` };
}

/** The sleep and mood readout for a point of the pattern chart. A day with no log is a gap, not a zero. */
export function patternAt(i: number): { sleep: number | null; mood: number | null } {
  return { sleep: SLEEP_SERIES[i] ?? null, mood: MOOD_SERIES[i] ?? null };
}

export type CallItem = { ly: number; side: -1 | 1 };
/** Keep two callouts on the same side of the body from touching: push the lower one down. */
export function spreadCallouts<T extends CallItem>(items: T[], gap: number): T[] {
  for (const side of [-1, 1] as const) {
    const col = items.filter((q) => q.side === side).sort((m, n) => m.ly - n.ly);
    for (let j = 1; j < col.length; j += 1) if (col[j].ly < col[j - 1].ly + gap) col[j].ly = col[j - 1].ly + gap;
  }
  return items;
}

/** How many chat items are showing, from the chapter's scroll progress. */
export function chatShown(p: number, items: number): number {
  const t = Math.min(1, Math.max(0, (p - 0.04) / 0.86));
  return Math.floor(t * (items + 0.999));
}

