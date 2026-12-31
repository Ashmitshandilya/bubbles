"use client";

// One line a day on Today (planner reel): a single sentence about today, and the line from this same date in earlier years.
// Lines are private from the AI, always: nothing that builds a model's context reads them, so there is no switch. The server checks the words
// first; urgent or crisis wording is answered by the safety message and nothing is kept.

import { useState } from "react";
import { useApi } from "../../../components/Providers";
import { useBubblesQuery } from "../../../components/hub/HubKit";
import { useHashTarget } from "../../lib/hash-target";
import { SafetyCard } from "../../../components/wellness/ui";
import type { SafetyResponse } from "../../lib/wellness-types";

interface Earlier { date: string; years_ago: number; text: string }
interface Line { date: string; line: string | null; before: Earlier[]; max: number; safety?: SafetyResponse | null }

const yearsAgo = (n: number) => (n === 1 ? "A year ago" : `${n} years ago`);

export function DayLine() {
  const [query, reload] = useBubblesQuery<Line>("/me/line");
  const { fetchBubbles } = useApi();
  const [draft, setDraft] = useState<string | null>(null);
  const [shown, setShown] = useState<string | null | undefined>(undefined);
  const [safety, setSafety] = useState<SafetyResponse | null>(null);
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);

  useHashTarget("day-line-title", query.status === "ready");
  if (query.status !== "ready") return null;   // Today never waits on it
  const data = query.data;
  const line = shown === undefined ? data.line : shown;
  const writing = draft !== null || !line;
  const text = draft ?? "";

  async function save(next: string) {
    const before = line;
    setSaving(true);
    setError("");
    setShown(next.trim() || null);   // shows at once; put back below if the server says no
    try {
      const response = await fetchBubbles("/me/line", { method: "PUT", body: JSON.stringify({ text: next }) });
      if (!response.ok) throw new Error(String(response.status));
      const body = (await response.json()) as Line;
      setShown(body.line);
      if (body.safety) {
        setSafety(body.safety);
        return;
      }
      setDraft(null);
      reload();
    } catch {
      setShown(before);
      setError("Your line didn't save. It's still here, so you can try again.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <section aria-labelledby="day-line-title" className="app-card day-line">
      <div className="habits-head">
        <h2 id="day-line-title" className="pearl-eyebrow">One line a day</h2>
        {!writing && <button type="button" className="pearl-link" onClick={() => setDraft(line ?? "")}>Edit</button>}
      </div>
      {safety && <SafetyCard response={safety} onClose={() => setSafety(null)} />}

      {writing ? (
        <form className="day-line-form" onSubmit={(e) => { e.preventDefault(); if (text.trim()) void save(text); }}>
          <label htmlFor="day-line-text" className="sr-only">One line about today</label>
          <input
            id="day-line-text" value={text} maxLength={data.max} onChange={(e) => { setDraft(e.target.value); setError(""); }}
            placeholder="One line about today" aria-describedby="day-line-hint" autoComplete="off" enterKeyHint="done"
          />
          <button type="submit" className="day-line-save bubbles-press" disabled={saving || !text.trim()}>Save</button>
        </form>
      ) : (
        <p className="day-line-text">{line}</p>
      )}
      <p id="day-line-hint" className="habits-note">
        Only you see this. Bubbles&apos; AI never reads it.
        {writing && text.length > data.max - 40 ? ` ${data.max - text.length} characters left.` : ""}
      </p>
      {writing && line && (
        <div className="habits-actions">
          <button type="button" className="pearl-link" onClick={() => setDraft(null)}>Cancel</button>
          <button type="button" className="pearl-link" disabled={saving} onClick={() => void save("")}>Clear today&apos;s line</button>
        </div>
      )}
      {error && <p role="alert" className="habits-line">{error}</p>}

      {data.before.length > 0 && (
        <ul className="day-line-before" aria-label="This day in earlier years">
          {data.before.map((b) => (
            <li key={b.date}><span className="day-line-when">{yearsAgo(b.years_ago)}</span> {b.text}</li>
          ))}
        </ul>
      )}
    </section>
  );
}
