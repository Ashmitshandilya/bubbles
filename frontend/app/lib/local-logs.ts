// What this person just logged or took back on this device, until the server's next answer shows it. Today, the last 7 days, Days'
// month and the chat tray all draw from the server's entries merged with this, so a tap changes every screen in the same frame and
// Undo takes it out the same way, even while the heavy Today read (GET /today) is still on its way or failed.
// A note is dropped once the server's answer agrees (an added id is there, a removed id is gone), or after two minutes. Memory only.
import { useSyncExternalStore } from "react";
import { parseWhen } from "./dates";
import type { TrackerEntry, TrackerResponse } from "../dashboard/dashboard/types";

const KEEP_MS = 120_000;

interface Note { at: number; entry?: TrackerEntry; removed?: string }

let notes: Array<Note & { slug: string }> = [];
let version = 0;
const listeners = new Set<() => void>();

function changed() {
  version += 1;
  for (const listen of listeners) listen();
}

/** "/health/mood" or "mood" -> "mood". */
const slugOf = (pathOrSlug: string) => pathOrSlug.replace(/^\/health\//, "").split(/[/?]/)[0];

export function noteSaved(pathOrSlug: string, entry: TrackerEntry, now = Date.now()): void {
  if (!entry?.id || !entry.date) return;
  notes = [...notes.filter((n) => n.entry?.id !== entry.id), { slug: slugOf(pathOrSlug), at: now, entry }];
  changed();
}

export function noteRemoved(pathOrSlug: string, id: string, now = Date.now()): void {
  notes = [...notes.filter((n) => n.entry?.id !== id), { slug: slugOf(pathOrSlug), at: now, removed: id }];
  changed();
}

/** Signing out forgets everything. */
export function forgetLocalLogs(): void {
  if (!notes.length) return;
  notes = [];
  changed();
}

const newestFirst = (a: TrackerEntry, b: TrackerEntry) => (parseWhen(b.date).getTime() || 0) - (parseWhen(a.date).getTime() || 0);

/** The server's entries for one tracker with this device's fresh notes applied. Pure apart from the clock. */
export function withLocal(slug: string, entries: TrackerEntry[], now = Date.now()): TrackerEntry[] {
  const mine = notes.filter((n) => n.slug === slug && now - n.at < KEEP_MS);
  if (!mine.length) return entries;
  const gone = new Set(mine.flatMap((n) => (n.removed ? [n.removed] : [])));
  const have = new Set(entries.map((e) => e.id));
  const extra = mine.flatMap((n) => (n.entry && !have.has(n.entry.id) && !gone.has(n.entry.id) ? [n.entry] : []));
  return [...entries.filter((e) => !gone.has(e.id)), ...extra].sort(newestFirst);
}

export function trackerWithLocal(slug: string, tracker: TrackerResponse, now = Date.now()): TrackerResponse {
  const entries = withLocal(slug, tracker.entries ?? [], now);
  return entries === tracker.entries ? tracker : { ...tracker, entries };
}

/** Re-renders the caller whenever a note is added or forgotten; the number only changes. */
export function useLocalLogs(): number {
  return useSyncExternalStore(
    (listen) => { listeners.add(listen); return () => listeners.delete(listen); },
    () => version,
    () => 0,
  );
}
