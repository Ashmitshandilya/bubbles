// The bubble garden (Renovation 2, Phase G). Growth comes only from logging days: a day with any log or check-in counts, and no
// health value does. Nothing shrinks, wilts or resets; a long absence only lets the garden rest. Pure logic: the scene draws what this returns.

export const MILESTONES = [7, 30, 100, 365] as const;
export type Milestone = (typeof MILESTONES)[number];

/** Only these inputs exist, so no health value can reach the garden by construction. */
export type GardenInput = {
  /** Days with at least one log or check-in, counted by the server. */
  loggingDays: number;
  /** Whole days since the last logging day, or null when there has never been one. */
  daysSinceLast: number | null;
};

export type Garden = {
  /** Foam clusters on the spine: one per milestone reached, plus growth inside the current band. */
  clusters: number;
  /** Milestones reached, in order. Once reached they stay. */
  reached: Milestone[];
  /** The next milestone still ahead, or null after 365. */
  next: Milestone | null;
  /** True after a long absence: drawn dim and still; the first log wakes it. */
  resting: boolean;
};

const REST_AFTER_DAYS = 14;

export function growGarden({ loggingDays, daysSinceLast }: GardenInput): Garden {
  const days = Math.max(0, Math.floor(Number.isFinite(loggingDays) ? loggingDays : 0));
  const reached = MILESTONES.filter((m) => days >= m);
  const next = MILESTONES.find((m) => days < m) ?? null;
  const base = reached.length;
  // Inside a band, growth is slow and capped so the garden never looks crowded.
  const lower = reached[reached.length - 1] ?? 0;
  const upper = next ?? lower;
  const within = upper > lower ? Math.min(1, (days - lower) / (upper - lower)) : 0;
  const clusters = base + (within >= 0.5 ? 1 : 0);
  const resting = daysSinceLast !== null && daysSinceLast >= REST_AFTER_DAYS;
  return { clusters, reached, next, resting };
}
