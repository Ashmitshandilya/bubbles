"use client";

// Today's one-tap log: open a tile, tap a value, done. It was a trip to another page and a form before.
// Its look differs between day (soap bubbles) and night (scan keys); see app/looks.css.

import Link from "next/link";
import { useState } from "react";
import { useApi } from "../../../components/Providers";
import { CHECKS, todayValue, type CheckKind } from "../../lib/check-in";
import { savedWords, type Words } from "../../lib/voice";
import { Spoken } from "../../../components/Spoken";
import { todayISO } from "../../../components/tracking/data";
import { Icon } from "./TodaySections";
import { readTracker } from "./today";
import type { Loadable, TrackerResponse } from "./types";
import { useBubblesQuery, type Query } from "../../../components/hub/HubKit";

const ORDER: CheckKind[] = ["sleep", "mood", "hydration", "activity"];

const same = (text: string): Words => ({ day: text, night: text });

const asTracker = (query: Query<unknown>): Loadable<TrackerResponse> => (query.status === "ready" ? { status: "ready", data: readTracker(query.data) } : query);

/** The same card where today's entries aren't already loaded (Track), so it reads them itself. */
export function OwnCheckIn() {
  const [sleep] = useBubblesQuery<unknown>("/health/sleep?days=30");
  const [mood] = useBubblesQuery<unknown>("/health/mood?days=30");
  const [hydration] = useBubblesQuery<unknown>("/health/hydration?days=30");
  const [activity] = useBubblesQuery<unknown>("/health/activity?days=30");
  return <CheckIn trackers={{ sleep: asTracker(sleep), mood: asTracker(mood), hydration: asTracker(hydration), activity: asTracker(activity) }} />;
}

type Note =
  | { tone: "ok"; words: Words; kind: CheckKind; undo?: string }
  | { tone: "error"; words: Words }
  | null;

export function CheckIn({ trackers }: { trackers: Record<CheckKind, Loadable<TrackerResponse>> }) {
  const { fetchBubbles } = useApi();
  const [open, setOpen] = useState<CheckKind | null>(null);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<Note>(null);
  const now = new Date();

  async function save(kind: CheckKind, index: number) {
    const check = CHECKS[kind];
    const choice = check.choices[index];
    setBusy(true);
    setNote(null);
    try {
      const response = await fetchBubbles(check.path, { method: "POST", body: JSON.stringify(choice.body(todayISO(now))) });
      if (!response.ok) throw new Error(`save failed with ${response.status}`);
      const payload = (await response.json()) as { status?: string; entry?: { id?: string } };
      const waiting = payload.status === "queued";
      setOpen(null);
      setNote({ tone: "ok", kind, words: waiting ? same(`Kept on this phone: ${choice.said}. It sends when you're back online.`) : savedWords(kind, choice.said), undo: payload.entry?.id });
    } catch {
      setNote({ tone: "error", words: same("That didn't save. Please try again.") });
    } finally {
      setBusy(false);
    }
  }

  async function undo(kind: CheckKind, id: string) {
    setBusy(true);
    try {
      const response = await fetchBubbles(`${CHECKS[kind].path}/${id}`, { method: "DELETE" });
      if (!response.ok) throw new Error(`undo failed with ${response.status}`);
      setNote({ tone: "ok", kind, words: same("Removed.") });
    } catch {
      setNote({ tone: "error", words: same("That couldn't be removed. You can delete it on its page.") });
    } finally {
      setBusy(false);
    }
  }

  const value = (kind: CheckKind) => {
    const tracker = trackers[kind];
    if (tracker.status === "loading") return { text: "…", logged: false };
    if (tracker.status === "error") return { text: "Not loaded", logged: false };
    const text = todayValue(kind, tracker.data.entries, now);
    return { text: text ?? "Not logged", logged: text !== null };
  };
  const check = open ? CHECKS[open] : null;
  // A second night's sleep would add to the first, so a logged night is changed on its page instead.
  const sleepDone = open === "sleep" && value("sleep").logged;

  return (
    <section aria-labelledby="check-in-title" className="app-card checkin">
      <h2 id="check-in-title" className="pearl-eyebrow checkin-title">Log today in a tap</h2>
      <ul className="checkin-tiles">
        {ORDER.map((kind) => {
          const shown = value(kind);
          return (
            <li key={kind} className="min-w-0">
              <button type="button" className="checkin-tile bubbles-press" data-kind={kind} data-logged={shown.logged} data-fresh={note?.tone === "ok" && note.kind === kind}
                aria-expanded={open === kind} aria-controls="check-in-choices" onClick={() => { setOpen(open === kind ? null : kind); setNote(null); }}>
                <span className="checkin-icon"><Icon name={kind} size={20} /></span>
                <span className="checkin-name">{CHECKS[kind].label}</span>
                <span className="checkin-value" data-private>{shown.text}</span>
              </button>
            </li>
          );
        })}
      </ul>
      {check && open && (
        <div id="check-in-choices" className="checkin-choices">
          <p className="m-0 text-body-sm font-semibold text-ink">{sleepDone ? "Last night is already logged." : check.question}</p>
          <div className="checkin-options" role="group" aria-label={check.question}>
            {!sleepDone && check.choices.map((choice, i) => (
              <button key={choice.label} type="button" className="checkin-option bubbles-press" disabled={busy} onClick={() => save(open, i)}>{choice.label}</button>
            ))}
            <Link href={check.more} className="checkin-more">{sleepDone ? "Change it" : "More detail"}</Link>
          </div>
        </div>
      )}
      <p role="status" className="checkin-note empty:hidden" data-tone={note?.tone}>
        {note && (
          <>
            <Spoken words={note.words} />
            {note.tone === "ok" && note.undo && <button type="button" className="pearl-link" disabled={busy} onClick={() => undo(note.kind, note.undo!)}>Undo</button>}
          </>
        )}
      </p>
    </section>
  );
}
