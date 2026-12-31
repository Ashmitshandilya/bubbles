"use client";

// Habits on Today (planner reel): the person's own short checklist, ticked in a tap. No streak and nothing resets: seven dots show the last
// week (filled = done, ring = due and not done, faint = not due), and the server's words say "Done on 4 of the last 6 days it was due".
// A tick shows at once and is put back with a line if the server says no. Names are checked for crisis wording on the server and such a
// name is answered, never kept.

import { useState } from "react";
import { useApi } from "../../../components/Providers";
import { useBubblesQuery } from "../../../components/hub/HubKit";
import { useHashTarget } from "../../lib/hash-target";

interface Day { date: string; due: boolean; done: boolean }
interface Habit { id: string; name: string; days: number[]; due_today: boolean; done_today: boolean; week: Day[]; words: string }
interface Habits { habits: Habit[]; safety?: { message: string } | null }
interface Draft { id?: string; name: string; days: number[] }

const DAY_LETTERS = ["M", "T", "W", "T", "F", "S", "S"];
const DAY_NAMES = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];
const STARTERS = ["Move 30 minutes", "Read before bed", "Phone down by 10", "Plan tomorrow"];
const EVERY_DAY = [0, 1, 2, 3, 4, 5, 6];

export function HabitsToday() {
  const [query, reload] = useBubblesQuery<Habits>("/me/habits");
  const { fetchBubbles } = useApi();
  const [ticked, setTicked] = useState<Record<string, boolean>>({});
  const [editing, setEditing] = useState<Draft[] | null>(null);
  const [line, setLine] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  useHashTarget("habits-title", query.status === "ready");
  if (query.status !== "ready") return null;   // Today never waits on it
  const habits = query.data.habits;

  async function tick(h: Habit) {
    const next = !(ticked[h.id] ?? h.done_today);
    setTicked((t) => ({ ...t, [h.id]: next }));
    setLine(null);
    try {
      const response = await fetchBubbles(`/me/habits/${encodeURIComponent(h.id)}/day`, { method: "POST", body: JSON.stringify({ done: next }) });
      if (!response.ok) throw new Error(String(response.status));
      reload();
    } catch {
      setTicked((t) => ({ ...t, [h.id]: !next }));
      setLine(`${h.name} wasn't ticked. Please try again.`);
    }
  }

  async function save(list: Draft[]) {
    setSaving(true);
    setLine(null);
    try {
      const response = await fetchBubbles("/me/habits", { method: "PUT", body: JSON.stringify({ habits: list.filter((d) => d.name.trim()) }) });
      if (!response.ok) throw new Error(String(response.status));
      const body = (await response.json()) as Habits;
      if (body.safety?.message) setLine(body.safety.message);
      setEditing(null);
      setTicked({});
      reload();
    } catch {
      setLine("Your habits didn't save. Please try again.");
    } finally {
      setSaving(false);
    }
  }

  const today = habits.filter((h) => h.due_today);
  return (
    <section aria-labelledby="habits-title" className="app-card habits">
      <div className="habits-head">
        <h2 id="habits-title" className="pearl-eyebrow">Habits</h2>
        {!editing && <button type="button" className="pearl-link" onClick={() => setEditing(habits.map((h) => ({ id: h.id, name: h.name, days: h.days })))}>{habits.length ? "Edit" : "Add habits"}</button>}
      </div>

      {!editing && !habits.length && (
        <div className="habits-empty">
          <p className="habits-note">A few small things you want to do most days. Tap one to start, or write your own.</p>
          <ul className="habits-starters">
            {STARTERS.map((s) => <li key={s}><button type="button" className="habits-starter bubbles-press" disabled={saving} onClick={() => void save([{ name: s, days: EVERY_DAY }])}>{s}</button></li>)}
          </ul>
        </div>
      )}

      {!editing && habits.length > 0 && (
        <>
          {!today.length && <p className="habits-note">Nothing is due today.</p>}
          <ul className="habits-list" data-private>
            {habits.map((h) => {
              const done = ticked[h.id] ?? h.done_today;
              return (
                <li key={h.id} className="habits-row" data-due={h.due_today || undefined}>
                  <button type="button" role="checkbox" aria-checked={done} className="habits-check bubbles-press" onClick={() => void tick(h)} aria-label={`${h.name}${h.due_today ? "" : ", not due today"}`}>
                    <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false"><path d="m5 12 5 5 9-10" /></svg>
                  </button>
                  <span className="habits-name">
                    {h.name}
                    <span className="habits-words">{h.words}</span>
                  </span>
                  <span className="habits-week" aria-hidden="true">
                    {h.week.map((d) => <span key={d.date} className="habits-dot" data-state={d.done ? "done" : d.due ? "open" : "off"} />)}
                  </span>
                </li>
              );
            })}
          </ul>
        </>
      )}

      {editing && (
        <form className="habits-form" onSubmit={(e) => { e.preventDefault(); void save(editing); }}>
          {editing.map((d, i) => (
            <fieldset key={d.id ?? `new-${i}`} className="habits-edit">
              <legend className="sr-only">Habit {i + 1}</legend>
              <div className="habits-edit-line">
                <input value={d.name} maxLength={40} placeholder="Name it, like Stretch 10 minutes" aria-label={`Habit ${i + 1} name`}
                  onChange={(e) => setEditing((list) => list && list.map((x, j) => (j === i ? { ...x, name: e.target.value } : x)))} />
                <button type="button" className="pearl-link" onClick={() => setEditing((list) => list && list.filter((_, j) => j !== i))}>Remove</button>
              </div>
              <div className="habits-days" role="group" aria-label={`Days for habit ${i + 1}`}>
                {DAY_LETTERS.map((letter, day) => {
                  const on = d.days.includes(day);
                  return (
                    <button key={day} type="button" aria-pressed={on} aria-label={DAY_NAMES[day]} className="habits-day"
                      onClick={() => setEditing((list) => list && list.map((x, j) => (j !== i ? x : { ...x, days: on ? (x.days.length > 1 ? x.days.filter((n) => n !== day) : x.days) : [...x.days, day].sort() })))}>
                      {letter}
                    </button>
                  );
                })}
              </div>
            </fieldset>
          ))}
          {editing.length < 8 && <button type="button" className="pearl-link habits-add" onClick={() => setEditing((list) => list && [...list, { name: "", days: EVERY_DAY }])}>Add a habit</button>}
          <div className="habits-actions">
            <button type="submit" className="day-ring-next bubbles-press" disabled={saving}>{saving ? "Saving…" : "Save habits"}</button>
            <button type="button" className="pearl-link" onClick={() => setEditing(null)}>Cancel</button>
          </div>
        </form>
      )}
      {line && <p role="status" className="habits-line">{line}</p>}
    </section>
  );
}
