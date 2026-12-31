"use client";

// This week's plan: up to three things for the week, ticked when done. It starts empty each Monday; last week's simply stays where it was,
// nothing carried over or marked as missed. On Today it sits with the week; on Your year it sits beside the goals.

import Link from "next/link";
import { useState } from "react";
import { useApi } from "../../components/Providers";
import { useBubblesQuery } from "../../components/hub/HubKit";
import { SafetyCard } from "../../components/wellness/ui";
import type { SafetyResponse } from "../lib/wellness-types";
import { useHashTarget } from "../lib/hash-target";
import "./year.css";

interface Item { id?: string; text: string; done: boolean }
interface Week { week: string; starts: string; items: Item[]; words: string; max: number; item_max: number; safety?: SafetyResponse | null }

export function WeekPlan({ onToday = false }: { onToday?: boolean }) {
  const [query, reload] = useBubblesQuery<Week>("/me/week");
  const { fetchBubbles } = useApi();
  const [draft, setDraft] = useState<string[] | null>(null);
  const [ticked, setTicked] = useState<Record<string, boolean>>({});
  const [saving, setSaving] = useState(false);
  const [problem, setProblem] = useState("");
  const [safety, setSafety] = useState<SafetyResponse | null>(null);

  useHashTarget("week-plan-title", query.status === "ready");
  if (query.status !== "ready") return null;   // the page never waits on it
  const data = query.data;
  const items = data.items.map((i) => ({ ...i, done: i.id && i.id in ticked ? ticked[i.id] : i.done }));

  async function put(list: Item[]): Promise<boolean> {
    const response = await fetchBubbles("/me/week", { method: "PUT", body: JSON.stringify({ items: list }) });
    if (!response.ok) throw new Error(String(response.status));
    const body = (await response.json()) as Week;
    if (body.safety) {
      setSafety(body.safety);
      return false;
    }
    reload();
    return true;
  }

  async function tick(item: Item) {
    if (!item.id) return;
    const next = !item.done;
    setTicked((t) => ({ ...t, [item.id as string]: next }));
    setProblem("");
    try {
      await put(items.map((i) => (i.id === item.id ? { ...i, done: next } : i)));
    } catch {
      setTicked((t) => ({ ...t, [item.id as string]: !next }));
      setProblem(`"${item.text}" wasn't ticked. Please try again.`);
    }
  }

  async function save(texts: string[]) {
    setSaving(true);
    setProblem("");
    try {
      const list = texts.map((text, i) => ({ id: items[i]?.id, text, done: text.trim() === items[i]?.text ? items[i].done : false }));
      if (await put(list.filter((i) => i.text.trim()))) {
        setDraft(null);
        setTicked({});
      }
    } catch {
      setProblem("This week's plan didn't save. What you wrote is still here.");
    } finally {
      setSaving(false);
    }
  }

  const editing = draft;
  return (
    <section aria-labelledby="week-plan-title" className="app-card week-plan">
      <div className="habits-head">
        <h2 id="week-plan-title" className="pearl-eyebrow">This week</h2>
        {!editing && <button type="button" className="pearl-link" onClick={() => setDraft(Array.from({ length: data.max }, (_, i) => items[i]?.text ?? ""))}>{items.length ? "Edit" : "Plan the week"}</button>}
      </div>
      {safety && <SafetyCard response={safety} onClose={() => setSafety(null)} />}

      {editing ? (
        <form className="week-plan-form" onSubmit={(e) => { e.preventDefault(); void save(editing); }}>
          {editing.map((text, i) => (
            <input key={i} value={text} maxLength={data.item_max} aria-label={`Thing ${i + 1} for this week`}
              placeholder={i === 0 ? "One thing for this week" : "Another (optional)"}
              onChange={(e) => setDraft((d) => (d ?? []).map((t, j) => (j === i ? e.target.value : t)))} />
          ))}
          <div className="habits-actions">
            <button type="submit" className="day-ring-next bubbles-press" disabled={saving}>{saving ? "Saving…" : "Save the week"}</button>
            <button type="button" className="pearl-link" onClick={() => { setDraft(null); setProblem(""); }}>Cancel</button>
          </div>
        </form>
      ) : items.length ? (
        <>
          <ul className="habits-list" data-private>
            {items.map((item) => (
              <li key={item.id ?? item.text} className="habits-row" data-due>
                <button type="button" role="checkbox" aria-checked={item.done} className="habits-check bubbles-press" onClick={() => void tick(item)}
                  aria-label={item.text}>
                  <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false"><path d="m5 12.5 4.5 4.5L19 7.5" /></svg>
                </button>
                <span className="habits-name">{item.text}</span>
              </li>
            ))}
          </ul>
          <p className="habits-note">{items.filter((i) => i.done).length} of {items.length} done this week.</p>
        </>
      ) : (
        <p className="habits-note">Up to three things you want done this week. It starts fresh each Monday.</p>
      )}
      {problem && <p role="alert" className="habits-line">{problem}</p>}
      {onToday && <Link href="/year" className="pearl-link week-plan-year">Your year</Link>}
    </section>
  );
}
