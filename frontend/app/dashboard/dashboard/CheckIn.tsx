"use client";

// Today's lanes: one line each for what a day is made of, showing what is logged or "Not logged", and logging it in place:
// open a lane, tap a value, done. Meals and the cycle need a form, so their lanes open it. The same card stands on Track; on Today
// it is `compact`, three tiles across, so it fits on a phone's first screen above the answer.
// Its look differs between day (soap bubbles) and night (scan rows); see app/looks.css.

import Link from "next/link";
import { useRef, useState } from "react";
import { useApi } from "../../../components/Providers";
import { CHECKS, checkFor, todayValue, type CheckKind, type LogKind } from "../../lib/check-in";
import { savedWords, type Words } from "../../lib/voice";
import { Spoken } from "../../../components/Spoken";
import { todayISO } from "../../../components/tracking/data";
import { Icon } from "./Icon";
import { readTracker } from "./today";
import type { Loadable, TrackerEntry, TrackerResponse } from "./types";
import { useBubblesQuery, type Query } from "../../../components/hub/HubKit";
import { keepAfterAll, notePending, noteRemoved, settleLocal, trackerWithLocal, useLocalLogs } from "../../lib/local-logs";

const ORDER: CheckKind[] = ["sleep", "mood", "hydration", "activity"];

const same = (text: string): Words => ({ day: text, night: text });

const asTracker = (slug: CheckKind, query: Query<unknown>): Loadable<TrackerResponse> => (query.status === "ready" ? { status: "ready", data: trackerWithLocal(slug, readTracker(query.data)) } : query);

/** The same card where today's entries aren't already loaded (Track), so it reads them itself. */
export function OwnCheckIn() {
  const [sleep] = useBubblesQuery<unknown>("/health/sleep?days=30");
  const [mood] = useBubblesQuery<unknown>("/health/mood?days=30");
  const [hydration] = useBubblesQuery<unknown>("/health/hydration?days=30");
  const [activity] = useBubblesQuery<unknown>("/health/activity?days=30");
  useLocalLogs();
  return <CheckIn trackers={{ sleep: asTracker("sleep", sleep), mood: asTracker("mood", mood), hydration: asTracker("hydration", hydration), activity: asTracker("activity", activity) }} />;
}

type Note =
  | { tone: "ok"; words: Words; kind: LogKind; undo?: string }
  | { tone: "error"; words: Words }
  | null;

/** Saving and undoing one quick log: the lanes here and Talk's tray share it. A tap shows on every screen at once (a stand-in entry
 *  in the local store) and nothing waits for the server: the buttons stay live, so +250 twice is 500 ml. The server's answer swaps the
 *  stand-in for the saved entry (and offers Undo); a failure takes it out again and says so. */
export function useCheckSave() {
  const { fetchBubbles } = useApi();
  const [busy, setBusy] = useState(false);   // only while an Undo is on its way
  const [note, setNote] = useState<Note>(null);
  const latest = useRef(0);

  async function save(kind: LogKind, index: number): Promise<boolean> {
    const check = checkFor(kind, new Date());
    const choice = check.choices[index];
    const body = choice.body(todayISO(new Date()));
    const tap = ++latest.current;   // only the newest tap writes the status line
    const standIn = notePending(check.path, body as unknown as Partial<TrackerEntry>);
    setNote({ tone: "ok", kind, words: savedWords(kind, choice.said) });
    try {
      const response = await fetchBubbles(check.path, { method: "POST", body: JSON.stringify(body) });
      if (!response.ok) throw new Error(`save failed with ${response.status}`);
      const payload = (await response.json()) as { status?: string; entry?: TrackerEntry };
      const waiting = payload.status === "queued";
      settleLocal(standIn, waiting ? null : payload.entry ?? null);
      if (tap === latest.current) setNote({ tone: "ok", kind, words: waiting ? same(`Kept on this phone: ${choice.said}. It sends when you're back online.`) : savedWords(kind, choice.said), undo: payload.entry?.id });
      return true;
    } catch {
      settleLocal(standIn, null);
      if (tap === latest.current) setNote({ tone: "error", words: same("That didn't save. Please try again.") });
      return false;
    }
  }

  async function undo(kind: LogKind, id: string) {
    setBusy(true);
    const path = checkFor(kind, new Date()).path;
    // Taken out of every screen at once; put back if the server says no.
    noteRemoved(path, id);
    setNote({ tone: "ok", kind, words: same("Removed.") });
    try {
      const response = await fetchBubbles(`${path}/${id}`, { method: "DELETE" });
      // 404: it is already gone (removed on another screen), which is what Undo wants.
      if (!response.ok && response.status !== 404) throw new Error(`undo failed with ${response.status}`);
    } catch {
      keepAfterAll(id);
      setNote({ tone: "error", words: same("That couldn't be removed. You can delete it on its page.") });
    } finally {
      setBusy(false);
    }
  }

  return { busy, note, setNote, save, undo };
}

type CheckSave = ReturnType<typeof useCheckSave>;

/** The values to tap for one kind. A second night's sleep would add to the first, so a logged night is changed on its page instead. */
export function CheckChoices({ kind, done, check, onSaved }: { kind: LogKind; done: boolean; check: CheckSave; onSaved: () => void }) {
  const blocked = kind === "sleep" && done;
  const shown = checkFor(kind, new Date());
  return (
    <div id="check-in-choices" className="checkin-choices">
      <p className="m-0 text-body-sm font-semibold text-ink">{blocked ? "Last night is already logged." : shown.question}</p>
      <div className="checkin-options" role="group" aria-label={shown.question}>
        {!blocked && shown.choices.map((choice, i) => (
          <button key={choice.label} type="button" className="checkin-option bubbles-press" disabled={check.busy} onClick={() => { void check.save(kind, i); onSaved(); }}>{choice.label}</button>
        ))}
        <Link href={shown.more} className="checkin-more">{blocked ? "Change it" : kind === "nutrition" ? "Add what I ate" : "More detail"}</Link>
      </div>
    </div>
  );
}

export function CheckStatus({ check }: { check: CheckSave }) {
  const { note } = check;
  return (
    <p role="status" className="checkin-note empty:hidden" data-tone={note?.tone}>
      {note && (
        <>
          <Spoken words={note.words} />
          {note.tone === "ok" && note.undo && <button type="button" className="pearl-link" disabled={check.busy} onClick={() => check.undo(note.kind, note.undo!)}>Undo</button>}
        </>
      )}
    </p>
  );
}

/** A lane that is not one of the four tracker lanes: meals log here in a tap (light, usual or big), the cycle opens its page. `value` null = nothing to show yet. */
export interface LinkLane { kind: "nutrition" | "cycle"; label: string; href: string; action: string; value: string | null; state: "loading" | "error" | "ready" }

/** `open` and `onOpen` let Today's ring open a lane; without them the card keeps its own. */
export function CheckIn({ trackers, links = [], title = "Log today in a tap", compact = false, today = false, open: shownOpen, onOpen }: { trackers: Record<CheckKind, Loadable<TrackerResponse>>; links?: LinkLane[]; title?: string; compact?: boolean; today?: boolean; open?: LogKind | null; onOpen?: (kind: LogKind | null) => void }) {
  const check = useCheckSave();
  const { note, setNote, save } = check;
  const [ownOpen, setOwnOpen] = useState<LogKind | null>(null);
  const open = shownOpen === undefined ? ownOpen : shownOpen;
  const setOpen = (kind: LogKind | null) => (onOpen ? onOpen(kind) : setOwnOpen(kind));
  const now = new Date();

  const value = (kind: CheckKind) => {
    const tracker = trackers[kind];
    if (tracker.status === "loading") return { text: "…", logged: false };
    if (tracker.status === "error") return { text: "Not loaded", logged: false };
    const text = todayValue(kind, tracker.data.entries, now);
    return { text: text ?? "Not logged", logged: text !== null };
  };
  const choices = (kind: LogKind) => <CheckChoices kind={kind} done={kind !== "nutrition" && value(kind).logged} check={check} onSaved={() => setOpen(null)} />;
  return (
    <section aria-labelledby="check-in-title" className="app-card checkin" data-compact={compact || undefined} data-today={today || undefined}>
      <h2 id="check-in-title" className="pearl-eyebrow checkin-title">{title}</h2>
      <ul className="lanes">
        {ORDER.map((kind) => {
          const shown = value(kind);
          const expanded = open === kind;
          return (
            <li key={kind}>
              <div className="lane-line">
                <button type="button" className="checkin-tile bubbles-press" data-kind={kind} data-logged={shown.logged} data-fresh={note?.tone === "ok" && note.kind === kind}
                  aria-expanded={expanded} aria-controls={expanded ? "check-in-choices" : undefined} onClick={() => { setOpen(expanded ? null : kind); setNote(null); }}>
                  <span className="checkin-icon"><Icon name={kind} size={20} /></span>
                  <span className="checkin-name">{CHECKS[kind].label}</span>
                  <span className="checkin-value" data-private>{shown.text}</span>
                </button>
                {kind === "hydration" && (
                  <button type="button" className="lane-quick bubbles-press" onClick={() => save(kind, CHECKS.hydration.choices.findIndex((c) => c.label === "250 ml"))} aria-label="Add 250 ml of water">{compact ? "+250" : "+250 ml"}</button>
                )}
              </div>
              {/* compact tiles stand side by side, so the values to tap open under the whole row of them */}
              {expanded && !compact && choices(kind)}
            </li>
          );
        })}
        {links.map((lane) => {
          const shownValue = lane.state === "loading" ? "…" : lane.state === "error" ? "Not loaded" : lane.value ?? "Not logged";
          if (lane.kind === "nutrition") {
            const expanded = open === "nutrition";
            return (
              <li key={lane.kind}>
                <div className="lane-line">
                  <button type="button" className="checkin-tile bubbles-press" data-kind={lane.kind} data-logged={lane.value !== null} data-fresh={note?.tone === "ok" && note.kind === "nutrition"}
                    aria-expanded={expanded} aria-controls={expanded ? "check-in-choices" : undefined} onClick={() => { setOpen(expanded ? null : "nutrition"); setNote(null); }}>
                    <span className="checkin-icon"><Icon name={lane.kind} size={20} /></span>
                    <span className="checkin-name">{lane.label}</span>
                    <span className="checkin-value" data-private>{shownValue}</span>
                  </button>
                </div>
                {expanded && !compact && choices("nutrition")}
              </li>
            );
          }
          return (
            <li key={lane.kind}>
              <Link href={lane.href} className="checkin-tile bubbles-press" data-kind={lane.kind} data-logged={lane.value !== null}>
                <span className="checkin-icon"><Icon name={lane.kind} size={20} /></span>
                <span className="checkin-name">{lane.label}</span>
                <span className="checkin-value" data-private>{shownValue}</span>
                <span className="lane-action">{lane.action}</span>
              </Link>
            </li>
          );
        })}
      </ul>
      {compact && open && choices(open)}
      <CheckStatus check={check} />
    </section>
  );
}
