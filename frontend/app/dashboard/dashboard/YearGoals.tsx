"use client";

// Year goals on Today (Life OS remake): up to four counts for the year ("move on 150 days"), each with a bar and its words from the server
// ("37 of 150 days"). A day without a log is simply not counted: no streak, no reset, nothing red. From 15 December it plans next year.

import { useState } from "react";
import { useApi } from "../../../components/Providers";
import { useBubblesQuery } from "../../../components/hub/HubKit";
import { useHashTarget } from "../../lib/hash-target";

interface Goal { kind: string; label: string; target: number; done: number; percent: number; words: string }
interface Goals { year: number; starts_later?: boolean; goals: Goal[]; offered: { kind: string; label: string }[]; unavailable?: boolean }

const SUGGESTED: Record<string, number> = { move: 150, sleep: 300, water: 200, mood: 200 };

export function YearGoals() {
  const [query, reload] = useBubblesQuery<Goals>("/me/goals");
  const { fetchBubbles } = useApi();
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);

  useHashTarget("year-goals-title", query.status === "ready");
  if (query.status !== "ready") return null;   // Today never waits on it
  const { year, goals, offered, starts_later: later } = query.data;

  function edit() {
    setDraft(Object.fromEntries(goals.map((g) => [g.kind, String(g.target)])));
    setProblem(null);
    setEditing(true);
  }

  async function save() {
    const picked = offered.flatMap((o) => {
      const n = Number(draft[o.kind]);
      return draft[o.kind] && Number.isInteger(n) && n >= 1 && n <= 366 ? [{ kind: o.kind, target: n }] : [];
    });
    setSaving(true);
    setProblem(null);
    try {
      const response = await fetchBubbles("/me/goals", { method: "PUT", body: JSON.stringify({ goals: picked }) });
      if (!response.ok) throw new Error(String(response.status));
      setEditing(false);
      reload();
    } catch {
      setProblem("Your goals didn't save. Please try again.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <section aria-labelledby="year-goals-title" className="app-card year-goals">
      <div className="year-goals-head">
        <h2 id="year-goals-title" className="pearl-eyebrow">Goals for {year}</h2>
        {!editing && <button type="button" className="pearl-link" onClick={edit}>{goals.length ? "Change" : "Set goals"}</button>}
      </div>
      {later && !editing && goals.length > 0 && <p className="year-goals-note">They start counting on 1 January.</p>}
      {!editing && !goals.length && <p className="year-goals-note">Pick a few counts for the year, like days you move. Each logged day adds one, and a day off is just not counted.</p>}
      {!editing && goals.length > 0 && (
        <ul className="year-goals-list" data-private>
          {goals.map((g) => (
            <li key={g.kind}>
              <div className="year-goals-line"><span>{g.label}</span><span className="year-goals-words">{g.words}</span></div>
              <div className="year-goals-bar" role="progressbar" aria-label={g.label} aria-valuemin={0} aria-valuemax={g.target} aria-valuenow={Math.min(g.done, g.target)} aria-valuetext={g.words}>
                <span style={{ transform: `scaleX(${g.percent / 100})` }} />
              </div>
            </li>
          ))}
        </ul>
      )}
      {editing && (
        <form className="year-goals-form" onSubmit={(e) => { e.preventDefault(); void save(); }}>
          {offered.map((o) => (
            <label key={o.kind} className="year-goals-field">
              <span>{o.label}</span>
              <input type="number" inputMode="numeric" min={1} max={366} placeholder={`e.g. ${SUGGESTED[o.kind] ?? 100}`} value={draft[o.kind] ?? ""}
                onChange={(e) => setDraft((d) => ({ ...d, [o.kind]: e.target.value.replace(/\D/g, "").slice(0, 3) }))} />
            </label>
          ))}
          <p className="year-goals-note">Leave a box empty for no goal of that kind.</p>
          {problem && <p role="alert" className="year-goals-problem">{problem}</p>}
          <div className="year-goals-actions">
            <button type="submit" className="day-ring-next bubbles-press" disabled={saving}>{saving ? "Saving…" : "Save goals"}</button>
            <button type="button" className="pearl-link" onClick={() => setEditing(false)}>Cancel</button>
          </div>
        </form>
      )}
      {query.data.unavailable && <p className="year-goals-note">Your progress couldn&apos;t be counted just now.</p>}
    </section>
  );
}
