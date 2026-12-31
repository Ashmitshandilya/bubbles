// A guest's first log, before they have an account (planner reel: "the first win comes before the sign-up wall").
// It lives in this page's memory and nowhere else: no storage, no cookie, nothing sent. Health data never sits on a device, so a tab that
// closes before sign-in loses it, and the landing card says so. Moving to /login and on into the app is client-side, so the memory comes
// along; once signed in, the app bar (GuestLogCarry) saves it to the new account and says what it saved.

import { MOOD_WORDS } from "./mood-words";
import { todayISO } from "./cycle-calendar";

export interface GuestEntry { kind: "sleep" | "mood"; path: string; body: Record<string, string | number>; said: string }

export const GUEST_SLEEP = [5, 6, 7, 8, 9] as const;
export const GUEST_MOOD = MOOD_WORDS;

let pending: GuestEntry[] = [];

export function sleepEntry(hours: number, now: Date = new Date()): GuestEntry {
  return { kind: "sleep", path: "/health/sleep", body: { duration: hours, date: todayISO(now) }, said: `${hours} h of sleep` };
}

export function moodEntry(value: number): GuestEntry {
  const word = MOOD_WORDS.find(([v]) => v === value)?.[1] ?? String(value);
  return { kind: "mood", path: "/health/mood", body: { mood: value }, said: `mood: ${word.toLowerCase()}` };
}

/** Keeps the newest answer for each kind, so a second tap changes the first rather than adding to it. */
export function keepGuest(entry: GuestEntry): GuestEntry[] {
  pending = [...pending.filter((p) => p.kind !== entry.kind), entry];
  return pending;
}

export function guestPending(): readonly GuestEntry[] {
  return pending;
}

/** Hands over everything waiting and empties the memory; whatever doesn't save is given back with putBackGuest. */
export function takeGuest(): GuestEntry[] {
  const out = pending;
  pending = [];
  return out;
}

export function putBackGuest(entries: GuestEntry[]): void {
  pending = [...entries.filter((e) => !pending.some((p) => p.kind === e.kind)), ...pending];
}
