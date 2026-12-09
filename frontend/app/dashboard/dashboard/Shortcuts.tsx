"use client";

// One-tap shortcuts on Today ("repeat yesterday's drinks", "your usual tea"). A shortcut is a draft: nothing is saved until the person taps, and the server
// rebuilds the entries from their own logs at that moment (backend routines.py). Pearl, small: rows on the page, no boxes.

import { useState } from "react";
import { useApi } from "../../../components/Providers";
import { Section } from "../../../components/pearl";
import { loggedLine, type Shortcut } from "./shortcuts";

export function Shortcuts({ items }: { items: Shortcut[] }) {
  const { fetchBubbles } = useApi();
  // A shortcut that was tapped stays on screen with its confirmation even after Today refreshes and the server stops offering it (today now has the entries).
  const [done, setDone] = useState<Record<string, { item: Shortcut; line: string }>>({});
  const [busy, setBusy] = useState<string | null>(null);
  const [problem, setProblem] = useState<Record<string, string>>({});
  const shown = [...items.filter((i) => !done[i.id]), ...Object.values(done).map((d) => d.item)];
  if (shown.length === 0) return null;

  async function tap(item: Shortcut) {
    setBusy(item.id);
    setProblem((p) => ({ ...p, [item.id]: "" }));
    try {
      const response = await fetchBubbles(`/me/shortcuts/${encodeURIComponent(item.id)}`, { method: "POST" });
      if (response.status === 404) throw new Error("That one is no longer available. Today may have changed.");
      if (!response.ok) throw new Error("Couldn't save that. Please try again.");
      const line = loggedLine(await response.json().catch(() => null));
      setDone((d) => ({ ...d, [item.id]: { item, line } }));
    } catch (error) {
      setProblem((p) => ({ ...p, [item.id]: error instanceof Error ? error.message : "Couldn't save that. Please try again." }));
    } finally {
      setBusy(null);
    }
  }

  return (
    <Section label="Saves you a tap">
      {shown.map((item) => (
        <div key={item.id} className="pearl-thread">
          <p className="pearl-thread-text" data-private>{item.label}</p>
          <p className="pearl-note" style={{ marginTop: 4 }} data-private>{done[item.id]?.line ?? item.detail}</p>
          {!done[item.id] && (
            <div className="pearl-chips">
              <button type="button" className="pearl-chip" disabled={busy === item.id} onClick={() => void tap(item)}>Log it</button>
            </div>
          )}
          {problem[item.id] && <p className="pearl-error" role="alert">{problem[item.id]}</p>}
        </div>
      ))}
    </Section>
  );
}
