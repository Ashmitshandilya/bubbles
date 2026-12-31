// The day ring: how much of today's five everyday logs (sleep, water, mood, movement, meals) is in, as a share, the words for it and the one
// log to suggest next. A log that is not in yet is a gap, never a fail: the words never count down or scold, and nothing resets.
import { todayValue, type CheckKind, type LogKind } from "../../lib/check-in";
import { todayValueMeals } from "./today";
import type { Loadable, TrackerResponse } from "./types";

export type RingKind = CheckKind | "nutrition";

/** The ring's order, clockwise from the top: the shape of a day from waking. */
const RING_KINDS: readonly RingKind[] = ["sleep", "hydration", "mood", "activity", "nutrition"];

const LABEL: Record<RingKind, string> = { sleep: "sleep", hydration: "water", mood: "mood", activity: "movement", nutrition: "meals" };

interface RingPart { kind: RingKind; label: string; state: "done" | "open" | "loading" | "unknown" }

export interface Ring {
  parts: RingPart[];
  done: number;
  /** Out of the parts that could be read. */
  total: number;
  /** 0 to 100, rounded; null while nothing can be read yet. */
  percent: number | null;
  /** The log to suggest next, or null when all are in (or nothing is known). */
  next: LogKind | null;
  /** One plain sentence about the day so far. */
  words: string;
}

const list = (labels: string[]) => (labels.length <= 1 ? labels.join("") : `${labels.slice(0, -1).join(", ")} and ${labels[labels.length - 1]}`);

/** Which open log to offer first: last night's sleep in the morning, a meal around mealtimes, otherwise the ring's own order. */
function pickNext(open: RingKind[], now: Date): RingKind | null {
  if (!open.length) return null;
  const h = now.getHours();
  const prefer: RingKind[] = h < 11 ? ["sleep", "mood", "hydration"] : (h >= 12 && h < 15) || (h >= 19 && h < 22) ? ["nutrition", "hydration", "mood"] : ["hydration", "mood", "activity"];
  return prefer.find((k) => open.includes(k)) ?? open[0];
}

export function buildRing(trackers: Record<RingKind, Loadable<TrackerResponse>>, now: Date): Ring {
  const parts = RING_KINDS.map((kind): RingPart => {
    const t = trackers[kind];
    if (t.status === "loading") return { kind, label: LABEL[kind], state: "loading" };
    if (t.status === "error") return { kind, label: LABEL[kind], state: "unknown" };
    const value = kind === "nutrition" ? todayValueMeals(t.data.entries ?? [], now) : todayValue(kind, t.data.entries ?? [], now);
    return { kind, label: LABEL[kind], state: value === null ? "open" : "done" };
  });
  const known = parts.filter((p) => p.state === "done" || p.state === "open");
  const done = known.filter((p) => p.state === "done");
  const open = known.filter((p) => p.state === "open");
  const percent = known.length ? Math.round((done.length / known.length) * 100) : null;
  let words: string;
  if (!known.length) words = parts.some((p) => p.state === "loading") ? "Reading today…" : "Today's logs couldn't be read just now.";
  else if (!done.length) words = "Nothing logged yet today. One tap starts it.";
  else if (!open.length) words = `All ${known.length} logged today.`;
  else words = `${list(done.map((p) => p.label)).replace(/^./, (c) => c.toUpperCase())} in. Not logged yet: ${list(open.map((p) => p.label))}.`;
  return { parts, done: done.length, total: known.length, percent, next: pickNext(open.map((p) => p.kind), now), words };
}
