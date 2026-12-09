// Tonight's real moon, faint (plan 3.11): the phase from the mean synodic month since a known new moon (6 Jan 2000, 18:14 UTC).
// No network call. Pure, so it is tested.

const SYNODIC = 29.530588853;
const REFERENCE_NEW_MOON_DAYS = Date.UTC(2000, 0, 6, 18, 14) / 864e5;

/** 0 = new moon, 0.5 = full, back to 1 = new. */
export function moonPhase(nowMs: number): number {
  const days = nowMs / 864e5 - REFERENCE_NEW_MOON_DAYS;
  return (((days % SYNODIC) + SYNODIC) % SYNODIC) / SYNODIC;
}

/** The lit fraction of the disc, 0 to 1. */
export function moonLit(phase: number): number {
  return (1 - Math.cos(2 * Math.PI * phase)) / 2;
}
