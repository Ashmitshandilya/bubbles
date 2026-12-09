// The shape of GET /me/wrapped and the pure rules of the story: a tolerant reader, the screens in order, and how a screen advances. No React here.
// The words of every card are fixed on the server (backend/wrapped.py); this file only adds the intro, the finale and the states around them.

export interface Stat {
  label: string;
  number: number | null;
  unit: string | null;
  text: string | null;
}

export interface Card {
  id: string;
  kicker: string;
  lead: Stat;
  line: string;
  stats: Stat[];
  items: string[];
  note: string | null;
}

type WrappedState = "ready" | "thin" | "hold" | "unavailable" | "closed";

/** The only facts the share card may hold. Nothing about health: how often the person showed up, nothing they logged. */
export const SHARE_FIELDS = ["days_with_bubbles", "logging_days", "active_month", "longest_run"] as const;
export type ShareField = (typeof SHARE_FIELDS)[number];

export interface Wrapped {
  state: WrappedState;
  year: number;
  kind: "year" | "first_weeks";
  weeks: number | null;
  title: string;
  cards: Card[];
  share: Partial<Record<ShareField, string | number>>;
  opensOn: string | null;
}

const rec = (v: unknown): Record<string, unknown> | null => (v !== null && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : null);
const str = (v: unknown): string | null => (typeof v === "string" && v.trim() ? v : null);
const num = (v: unknown): number | null => (typeof v === "number" && Number.isFinite(v) ? v : null);

function readStat(raw: unknown): Stat | null {
  const s = rec(raw);
  const label = str(s?.label);
  if (!s || !label) return null;
  const number = num(s.number);
  const text = str(s.text);
  return { label, number, unit: str(s.unit), text };
}

function readCard(raw: unknown): Card | null {
  const c = rec(raw);
  const id = str(c?.id);
  const lead = readStat(c?.lead);
  if (!c || !id || !lead || !str(c.kicker) || !str(c.line)) return null;
  return {
    id,
    kicker: String(c.kicker),
    lead,
    line: String(c.line),
    stats: (Array.isArray(c.stats) ? c.stats : []).flatMap((s) => readStat(s) ?? []),
    items: (Array.isArray(c.items) ? c.items : []).flatMap((s) => str(s) ?? []),
    note: str(c.note),
  };
}

/** Reads the server's answer; a card it cannot read is left out, never guessed. */
export function readWrapped(raw: unknown): Wrapped | null {
  const w = rec(raw);
  const state = w?.state;
  if (!w || (state !== "ready" && state !== "thin" && state !== "hold" && state !== "unavailable" && state !== "closed")) return null;
  const share: Wrapped["share"] = {};
  const sh = rec(w.share);
  for (const field of SHARE_FIELDS) {
    const v = sh?.[field];
    if (typeof v === "string" || (typeof v === "number" && Number.isFinite(v))) share[field] = v;
  }
  return {
    state,
    year: num(w.year) ?? new Date().getFullYear(),
    kind: w.kind === "first_weeks" ? "first_weeks" : "year",
    weeks: num(w.weeks),
    title: str(w.title) ?? "Your year with Bubbles",
    cards: state === "ready" ? (Array.isArray(w.cards) ? w.cards : []).flatMap((c) => readCard(c) ?? []) : [],
    share,
    opensOn: str(w.opens_on),
  };
}

export type Screen =
  | { kind: "intro"; id: "intro"; title: string; line: string }
  | { kind: "card"; id: string; card: Card }
  | { kind: "finale"; id: "finale"; title: string; line: string };

const INTRO_LINE = "A look back at your days with Bubbles. Tap, swipe or use the arrow keys.";
const INTRO_LINE_LIST = "A look back at your days with Bubbles, one after another.";

/** Intro, then one screen per card that came back, then the finale. A page that is not ready has no screens. */
export function buildScreens(w: Wrapped, list = false): Screen[] {
  if (w.state !== "ready" || w.cards.length === 0) return [];
  return [
    { kind: "intro", id: "intro", title: w.title, line: list ? INTRO_LINE_LIST : INTRO_LINE },
    ...w.cards.map((card): Screen => ({ kind: "card", id: card.id, card })),
    { kind: "finale", id: "finale", title: "Thank you for the company", line: w.kind === "first_weeks" ? "That was your start. Bubbles will be here for what comes next." : "That was your year. Bubbles will be here for the next one." },
  ];
}

/** How long one screen stays when it plays by itself (ms). */
export const SCREEN_MS = 7000;

/** The next screen index; it stops at either end instead of wrapping. */
export function step(index: number, count: number, direction: 1 | -1): number {
  return Math.min(count - 1, Math.max(0, index + direction));
}

/** What a tap does by where it lands: the left third goes back, the rest goes on. */
export function tapDirection(x: number, left: number, width: number): 1 | -1 {
  return width > 0 && (x - left) / width < 0.3 ? -1 : 1;
}

/** A swipe of this many pixels, or a fast flick, moves the story. A left swipe goes on. */
export function swipeDirection(offsetX: number, velocityX: number): 1 | -1 | 0 {
  if (offsetX < -60 || velocityX < -450) return 1;
  if (offsetX > 60 || velocityX > 450) return -1;
  return 0;
}
