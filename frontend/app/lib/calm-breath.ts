// Breathing for /calm. Pure: a technique is a list of steps, and everything the screen shows (the words, the count, the size of the bubble) is read
// from "how many seconds in". The bubble itself is one Web Animation built from the same steps, so the picture and the words cannot drift apart.
// Nothing here claims a health effect: the only line anyone reads is that many people find slow breathing calming.

type BreathId = "paced" | "box" | "sigh";

export interface Step {
  /** What to do, said the way it is on screen. */
  label: string;
  seconds: number;
  /** How full the lungs are at the start and at the end of the step, 0 (empty) to 1 (full). */
  from: number;
  to: number;
}

export interface Technique {
  id: BreathId;
  name: string;
  /** One plain line under the name. */
  how: string;
  steps: Step[];
}

export const TECHNIQUES: readonly Technique[] = [
  {
    id: "paced",
    name: "Slow breathing",
    how: "In for 5, out for 6. About 5.5 breaths a minute.",
    steps: [{ label: "Breathe in", seconds: 5, from: 0, to: 1 }, { label: "Breathe out", seconds: 6, from: 1, to: 0 }],
  },
  {
    id: "box",
    name: "Box breathing",
    how: "In 4, hold 4, out 4, rest 4.",
    steps: [
      { label: "Breathe in", seconds: 4, from: 0, to: 1 }, { label: "Hold gently", seconds: 4, from: 1, to: 1 },
      { label: "Breathe out", seconds: 4, from: 1, to: 0 }, { label: "Rest", seconds: 4, from: 0, to: 0 },
    ],
  },
  {
    id: "sigh",
    name: "Cyclic sigh",
    how: "Two small breaths in through the nose, one long breath out.",
    steps: [
      { label: "Breathe in", seconds: 2, from: 0, to: 0.75 }, { label: "A second small breath in", seconds: 1, from: 0.75, to: 1 },
      { label: "Breathe out slowly", seconds: 6, from: 1, to: 0 },
    ],
  },
];

export const SAY = "Many people find slow breathing calming. Stop and breathe normally if you feel dizzy or uncomfortable. This is a relaxation tool, not treatment.";
export const MINUTES = [2, 5, 10] as const;
export const DEFAULT_MINUTES = 5;

/** The bubble is never a dot and never bigger than its box: a full breath is 1, an empty one is this much of it. */
export const SMALLEST = 0.55;
export const scaleOf = (fill: number) => SMALLEST + (1 - SMALLEST) * Math.min(1, Math.max(0, fill));

export const cycleSeconds = (steps: Step[]) => steps.reduce((sum, s) => sum + s.seconds, 0);

export interface Moment {
  step: Step;
  index: number;
  /** Whole seconds left in this step, counting down to 1. */
  secondsLeft: number;
  fill: number;
  /** Completed rounds so far. */
  round: number;
}

/** Where the breath is `elapsed` seconds in. A technique with no steps gives null. */
export function momentAt(steps: Step[], elapsed: number): Moment | null {
  const total = cycleSeconds(steps);
  if (!steps.length || total <= 0) return null;
  const t = Math.max(0, Number.isFinite(elapsed) ? elapsed : 0);
  const round = Math.floor(t / total);
  let within = t - round * total;
  for (let index = 0; index < steps.length; index += 1) {
    const step = steps[index];
    if (within < step.seconds || index === steps.length - 1) {
      const progress = Math.min(1, within / step.seconds);
      return { step, index, secondsLeft: Math.max(1, Math.ceil(step.seconds - within)), fill: step.from + (step.to - step.from) * progress, round };
    }
    within -= step.seconds;
  }
  return null;
}

const SOFT = "cubic-bezier(0.37, 0, 0.63, 1)";

/** Keyframes for one round, for `element.animate(frames, { duration: cycle * 1000, iterations: Infinity })`. Only transform: it runs on the compositor. */
export function keyframes(steps: Step[]): Array<{ transform: string; offset: number; easing: string }> {
  const total = cycleSeconds(steps);
  let at = 0;
  const frames = steps.map((s) => {
    const frame = { transform: `scale(${scaleOf(s.from).toFixed(3)})`, offset: at / total, easing: s.from === s.to ? "linear" : SOFT };
    at += s.seconds;
    return frame;
  });
  const last = steps[steps.length - 1];
  return [...frames, { transform: `scale(${scaleOf(last.to).toFixed(3)})`, offset: 1, easing: "linear" }];
}

/** How long a run lasts: whole rounds, so it never stops half way through a breath. */
export function runSeconds(steps: Step[], minutes: number): number {
  const cycle = cycleSeconds(steps);
  return cycle > 0 ? Math.max(1, Math.round((minutes * 60) / cycle)) * cycle : 0;
}

/** "0:42". */
export function clock(seconds: number): string {
  const s = Math.max(0, Math.floor(seconds));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
}

/** The text-only description, for people who have motion off and for screen readers. */
export function sentence(steps: Step[]): string {
  return steps.map((s) => `${s.label.toLowerCase()} for ${s.seconds}`).join(", then ");
}
