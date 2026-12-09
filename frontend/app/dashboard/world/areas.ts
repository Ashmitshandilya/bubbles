// The places of the home world (plan section 4), as plain data: one bubble per area, what it says, and where it sits. Pure, so the rules are
// tested: a place with nothing logged lately is a gap (no film, no light, a dashed ring and the words), never a small calm bubble.
import type { CycleInfo, SignalSummary, TodayItem } from "../dashboard/today";
import type { TrackerEntry } from "../dashboard/types";
import type { Ledger, LinkEvidence } from "../../../components/scan/world/chainState";

export type AreaId = "sleep" | "mood" | "water" | "move" | "food" | "cycle" | "fitness" | "mind" | "orbit" | "care";
type AreaState = "data" | "watch" | "gap";
type SignalToken = "sleep" | "mood" | "water" | "move" | "cycle" | "fitness" | "accent";

type AreaMeta = { id: AreaId; label: string; href: string; hex: string; token: SignalToken; /** the tracker behind it, when it has one */ slug?: SignalSummary["slug"] };

// The same pastel colours as the scan tokens, as hex for the 3D film light.
export const AREAS: readonly AreaMeta[] = [
  { id: "sleep", label: "Sleep", href: "/sleep", hex: "#A39AFF", token: "sleep", slug: "sleep" },
  { id: "mood", label: "Mood", href: "/mood", hex: "#FFB48F", token: "mood", slug: "mood" },
  { id: "water", label: "Water", href: "/hydration", hex: "#6EC1FF", token: "water", slug: "hydration" },
  { id: "move", label: "Move", href: "/activity", hex: "#86F0BE", token: "move", slug: "activity" },
  { id: "food", label: "Food", href: "/nutrition", hex: "#FFD98F", token: "accent", slug: "nutrition" },
  { id: "cycle", label: "Cycle", href: "/cycle", hex: "#F58EAA", token: "cycle" },
  { id: "fitness", label: "Fitness", href: "/fitness", hex: "#C9F06A", token: "fitness" },
  { id: "mind", label: "Mind", href: "/mind", hex: "#B79CFF", token: "mood" },
  { id: "orbit", label: "Orbit", href: "/orbit", hex: "#FFC4E1", token: "cycle" },
  { id: "care", label: "Care", href: "/care", hex: "#8FE3FF", token: "accent" },
];

export type WorldArea = {
  id: AreaId;
  label: string;
  href: string;
  hex: string;
  token: SignalToken;
  state: AreaState;
  /** 0 to 1: how much was logged lately (0 for a gap) */
  amount: number;
  /** the latest value in words, "Sleep, 6.2 h last night" without the name: "6.2 h last night" */
  value?: string;
  /** one calm line for the list view and the sheet; says "nothing here yet" for a gap */
  note: string;
};

const NOTHING_YET = "Nothing logged here lately";

export type WorldInput = {
  signals: SignalSummary[];
  cycle: CycleInfo | null;
  /** false for a male body: no Cycle bubble at all */
  showCycle: boolean;
  /** upcoming visits, or null when they could not be read */
  visits: TrackerEntry[] | null;
  orbitWaiting: boolean;
  items: TodayItem[];
};

/** Size is how full the week's logging was (never below 0.2 once something is logged); nothing logged this week is a gap. */
function amountOf(s: SignalSummary | undefined): number | null {
  const logged = s?.bars.filter((b) => b > 0) ?? [];
  if (!s?.value || logged.length === 0) return null;
  return Math.min(1, Math.max(0.2, logged.reduce((a, b) => a + b, 0) / logged.length));
}

export function buildAreas(input: WorldInput): WorldArea[] {
  const watching = new Set(input.items.filter((i) => i.slug && (i.pill.kind === "high" || i.pill.kind === "medium")).map((i) => i.slug as string));
  const out: WorldArea[] = [];
  for (const meta of AREAS) {
    const base = { id: meta.id, label: meta.label, href: meta.href, hex: meta.hex, token: meta.token };
    if (meta.id === "cycle") {
      if (!input.showCycle) continue;
      const c = input.cycle;
      if (!c?.logged) out.push({ ...base, state: "gap", amount: 0, note: NOTHING_YET });
      else out.push({ ...base, state: watching.has("cycle") ? "watch" : "data", amount: 0.6, value: c.value, note: c.detail });
    } else if (meta.slug) {
      const s = input.signals.find((x) => x.slug === meta.slug);
      const amount = amountOf(s);
      if (amount === null || !s) out.push({ ...base, state: "gap", amount: 0, note: NOTHING_YET });
      else out.push({ ...base, state: watching.has(meta.slug) ? "watch" : "data", amount, value: s.value, note: s.detail });
    } else if (meta.id === "care") {
      const next = input.visits?.[0];
      if (next) out.push({ ...base, state: "data", amount: 0.5, value: next.doctor_name ? `Visit with ${next.doctor_name}` : "A visit is coming up", note: "Coming up" });
      else out.push({ ...base, state: "gap", amount: 0, note: input.visits === null ? "Couldn't load this just now" : "No visit on your list" });
    } else if (meta.id === "orbit") {
      if (input.orbitWaiting) out.push({ ...base, state: "watch", amount: 0.5, value: "Today's question is waiting", note: "Whenever you like" });
      else out.push({ ...base, state: "gap", amount: 0, note: "Nothing waiting here" });
    } else {
      // Fitness and Mind have no reading in Today's one call yet, so they stay honest gaps until their own pages say more.
      out.push({ ...base, state: "gap", amount: 0, note: "Open it to see more" });
    }
  }
  return out;
}

/** Where each bubble sits: an ellipse around the body, wider than tall on a computer and taller than wide on a phone. x, y in world units. */
export function layoutAreas(count: number, aspect: number): { x: number; y: number; z: number }[] {
  const rx = aspect >= 1 ? 3.1 : 1.45;
  const ry = aspect >= 1 ? 1.65 : 2.3;
  // on a tall screen the greeting sits over the top, so the ring sits a little lower
  const lift = aspect >= 1 ? 0 : -0.55;
  return Array.from({ length: count }, (_, i) => {
    const a = -Math.PI / 2 + (i / Math.max(1, count)) * Math.PI * 2 + 0.31;
    return { x: Math.cos(a) * rx, y: Math.sin(a) * ry * 0.92 + lift, z: Math.sin(a * 2) * 0.3 };
  });
}

/** The series names the learning loop and the association engine use, as the area each belongs to. */
const SERIES_AREA: Record<string, AreaId> = {
  sleep_hours: "sleep",
  mood: "mood",
  hydration_ml: "water",
  activity_minutes: "move",
};

export function areaOfSeries(series: string): AreaId | null {
  return SERIES_AREA[series] ?? null;
}

type RawLink = { link?: unknown; status?: unknown; right?: unknown; of?: unknown };
type RawInsight = { domains?: unknown };

const pair = (v: unknown): [string, string] | null => (Array.isArray(v) && typeof v[0] === "string" && typeof v[1] === "string" ? [v[0], v[1]] : null);

/**
 * The evidence for chains, from GET /me/predictions (the learning loop's links) and GET /wellness/associations (links that hold).
 * A link between two areas appears once; a link whose series has no area in the world is left out.
 */
export function readEvidence(predictions: unknown, associations: unknown): LinkEvidence[] {
  const byKey = new Map<string, LinkEvidence>();
  const put = (x: string, y: string, patch: Partial<LinkEvidence>) => {
    const a = areaOfSeries(x);
    const b = areaOfSeries(y);
    if (!a || !b || a === b) return;
    const key = [a, b].sort().join("|");
    const had = byKey.get(key);
    // a link counted twice (sleep to mood and mood to sleep) keeps the better ledger
    const ledger = patch.ledger && (!had?.ledger || patch.ledger.held > had.ledger.held) ? patch.ledger : had?.ledger;
    byKey.set(key, { a, b, association: Boolean(had?.association || patch.association), ledger, wasEarned: had?.wasEarned || patch.wasEarned });
  };
  const preds = (predictions && typeof predictions === "object" ? (predictions as { links?: unknown }).links : null) as RawLink[] | null;
  for (const l of Array.isArray(preds) ? preds : []) {
    const p = pair(l.link);
    if (!p) continue;
    const held = typeof l.right === "number" ? l.right : 0;
    const guesses = typeof l.of === "number" ? l.of : 0;
    const ledger: Ledger | undefined = guesses > 0 ? { held, guesses } : undefined;
    put(p[0], p[1], { ledger, wasEarned: l.status === "doubted" && guesses >= 6 });
  }
  const assoc = (associations && typeof associations === "object" ? (associations as { insights?: unknown }).insights : null) as RawInsight[] | null;
  for (const i of Array.isArray(assoc) ? assoc : []) {
    const p = pair(i.domains);
    if (p) put(p[0], p[1], { association: true });
  }
  return [...byKey.values()];
}

/** The areas with no data, which no chain may attach to. */
export const gapIds = (areas: WorldArea[]): Set<string> => new Set(areas.filter((a) => a.state === "gap").map((a) => a.id));
