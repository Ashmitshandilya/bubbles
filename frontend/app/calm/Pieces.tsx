"use client";

// Small shared pieces of /calm: the five-tap mood row, the save note and the empty drawing.

import { ScanButton, ScanChip } from "../../components/scan/Controls";
import { MOODS } from "../lib/calm-session";
import type { Saved } from "./save";

/** "How do you feel?" as five taps, optional. Tapping the chosen one again clears it. */
export function MoodTap({ legend, value, onChange }: { legend: string; value: number | null; onChange: (value: number | null) => void }) {
  return (
    <div role="group" aria-label={legend} className="grid gap-2">
      <p className="cm-legend" aria-hidden="true">{legend}</p>
      <div className="cm-mood">
        {MOODS.map((m) => (
          <ScanChip key={m.value} pressed={value === m.value} dot onClick={() => onChange(value === m.value ? null : m.value)}>
            {m.label}
          </ScanChip>
        ))}
      </div>
    </div>
  );
}

/** What happened to the save. A support note (the lowest tap) is the same words the mood log uses and is shown plainly, never cheerfully. */
export function SaveNote({ saved, retry }: { saved: Saved; retry?: () => void }) {
  return (
    <div aria-live="polite" className="grid gap-2">
      {saved.status === "saving" && <p className="cm-note">Saving…</p>}
      {saved.status === "saved" && <p className="cm-note">Saved to your calm log.</p>}
      {saved.status === "saved" && saved.support && <p className="cm-support" role="note">{saved.support}</p>}
      {saved.status === "error" && (
        <div className="cm-row">
          <p className="cm-note" role="alert">{saved.message}</p>
          {retry && <ScanButton variant="secondary" onClick={retry}>Try again</ScanButton>}
        </div>
      )}
    </div>
  );
}

/** Three dashed bubbles and one line, the kit's empty state. */
export function Empty({ children }: { children: string }) {
  return (
    <div className="sc-empty">
      <svg width="72" height="40" viewBox="0 0 72 40" fill="none" aria-hidden="true">
        <circle cx="16" cy="24" r="10" stroke="var(--scan-gap)" strokeDasharray="3 3" />
        <circle cx="40" cy="16" r="8" stroke="var(--scan-gap)" strokeDasharray="3 3" />
        <circle cx="58" cy="26" r="6" stroke="var(--scan-gap)" strokeDasharray="3 3" />
      </svg>
      <p>{children}</p>
    </div>
  );
}
