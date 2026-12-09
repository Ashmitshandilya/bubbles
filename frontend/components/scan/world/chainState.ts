// What a chain looks like follows how sure Bubbles is, and nothing else (plan 3.11). Pure, so the rules are tested:
//   no link: nothing · an association that holds: a thin thread · the learning loop is testing it: a forming chain, one steel link
//   per guess that held · earned (65% of 6 or more, the existing rule): a full chain · it stops holding up: links go back to ghosts.
// A chain never attaches to a gap, and the world shows at most three.

type ChainForm = "thread" | "forming" | "full" | "fading";

/** Guesses scored by the learning loop for one link. */
export type Ledger = { held: number; guesses: number };

export type LinkEvidence = {
  a: string;
  b: string;
  /** the association engine found it holds, after the false-discovery correction */
  association: boolean;
  ledger?: Ledger;
  /** this link was earned before (so a lost one fades instead of vanishing) */
  wasEarned?: boolean;
};

export type ChainSpec = { a: string; b: string; form: ChainForm; /** steel links out of `total` */ forged: number; total: number; held: number; guesses: number };

const EARN_MIN_GUESSES = 6;
const EARN_MIN_RATE = 0.65;
const MAX_CHAINS_IN_WORLD = 3;

export function isEarned(l: Ledger | undefined): boolean {
  return Boolean(l && l.guesses >= EARN_MIN_GUESSES && l.held / l.guesses >= EARN_MIN_RATE);
}

/** The form of one chain, or null for no chain. `total` is how many links the finished chain has. */
export function chainFor(e: LinkEvidence, total: number, gaps: ReadonlySet<string> = new Set()): ChainSpec | null {
  if (gaps.has(e.a) || gaps.has(e.b)) return null;
  const ledger = e.ledger;
  const held = ledger?.held ?? 0;
  const guesses = ledger?.guesses ?? 0;
  const base = { a: e.a, b: e.b, total, held, guesses };
  if (isEarned(ledger)) return { ...base, form: "full", forged: total };
  if (e.wasEarned) return { ...base, form: "fading", forged: Math.min(total - 1, Math.max(1, held)) };
  if (guesses > 0) return { ...base, form: "forming", forged: Math.min(total - 1, held) };
  if (e.association) return { ...base, form: "thread", forged: 0 };
  return null;
}

const rank = (c: ChainSpec) => (c.form === "full" ? 3 : c.form === "forming" ? 2 : c.form === "thread" ? 1 : 0) * 1000 + (c.guesses ? (c.held / c.guesses) * 100 : 0) + c.guesses * 0.01;

/** The chains the world draws: those that held best, at most three, never to a gap. */
export function chainsForWorld(evidence: LinkEvidence[], total: number, gaps: ReadonlySet<string> = new Set()): ChainSpec[] {
  return evidence
    .map((e) => chainFor(e, total, gaps))
    .filter((c): c is ChainSpec => c !== null)
    .sort((x, y) => rank(y) - rank(x))
    .slice(0, MAX_CHAINS_IN_WORLD);
}

/** The words for a chain's row in the list view (and its screen reader name). */
export function chainRow(name: (id: string) => string, c: ChainSpec): string {
  const pair = `${name(c.a)} and ${name(c.b)}`;
  if (c.form === "full") return `${pair}: holding up, ${c.held} of ${c.guesses}`;
  if (c.form === "forming") return `${pair}: still being tested, ${c.held} of ${c.guesses} so far`;
  if (c.form === "fading") return `${pair}: not holding up as well lately, ${c.held} of ${c.guesses}`;
  return `${pair}: move together in your logs, not tested yet`;
}
