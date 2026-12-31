"use client";

// Today's medicines and supplements (Life OS remake): each dose due today with one Taken button, so ticking off a vitamin or a tablet is
// one tap from Today. It shows the moment it is tapped and is put back, with a line, if the server says no. Bubbles only records what the
// person tells it: no streaks, no "missed" alarm and no advice; a dose not ticked is simply not recorded, and the full list (Snooze,
// Skip, what to do about a missed dose) stays on the Medicines page.

import Link from "next/link";
import { useState } from "react";
import { useWellnessQuery } from "../../../components/wellness/useWellness";
import { useWellnessSend } from "../../../components/wellness/send";
import { STATUS_WORDS, byDoseUrgency } from "../../lib/wellness-meds";
import type { DueItem, MedsToday as Meds } from "../../lib/wellness-types";

const SHOWN = 5;
const keyOf = (item: DueItem) => `${item.schedule_id}-${item.time}`;

export function MedsToday() {
  const [query, reload] = useWellnessQuery<Meds>("/wellness/meds/today");
  const send = useWellnessSend();
  const [ticked, setTicked] = useState<Record<string, boolean>>({});
  const [line, setLine] = useState<string | null>(null);

  // Not shown while it loads or when it can't be read (no consent, offline): Today never waits on it or shows an error for it.
  if (query.status !== "ready") return null;
  const items = [...query.data.items].filter((i) => !i.placebo).sort(byDoseUrgency);
  if (!items.length && !query.data.as_needed.length) {
    return (
      <section aria-labelledby="meds-today-title" className="app-card meds-today">
        <h2 id="meds-today-title" className="pearl-eyebrow">Medicines and supplements</h2>
        <p className="meds-today-empty">Add what you take, vitamins too, and tick each dose off here. <Link href="/medications" className="pearl-link">Add one</Link></p>
      </section>
    );
  }

  async function take(item: DueItem) {
    const key = keyOf(item);
    setTicked((t) => ({ ...t, [key]: true }));
    setLine(null);
    const result = await send("/wellness/meds/dose", "POST", { schedule_id: item.schedule_id, time: item.time, status: "taken" });
    if (result.ok) reload();
    else {
      setTicked((t) => ({ ...t, [key]: false }));
      setLine(`${item.name} wasn't marked: ${result.message}`);
    }
  }

  const shown = items.slice(0, SHOWN);
  const taken = items.filter((i) => ticked[keyOf(i)] ?? i.status === "taken").length;
  return (
    <section aria-labelledby="meds-today-title" className="app-card meds-today">
      <div className="meds-today-head">
        <h2 id="meds-today-title" className="pearl-eyebrow">Medicines and supplements</h2>
        {items.length > 0 && <p className="meds-today-count" data-private>{taken} of {items.length} taken today</p>}
      </div>
      <ul className="meds-today-list" data-private>
        {shown.map((item) => {
          const done = ticked[keyOf(item)] ?? item.status === "taken";
          const settled = done || item.status === "skipped";
          return (
            <li key={keyOf(item)} className="meds-today-row" data-done={done || undefined}>
              <span className="meds-today-dot" aria-hidden="true" />
              <span className="meds-today-name">
                {item.name}
                <span className="meds-today-meta">{[item.dose_label, item.time, done ? "Taken" : STATUS_WORDS[item.status]].filter(Boolean).join(" · ")}</span>
              </span>
              {!settled && <button type="button" className="meds-today-take bubbles-press" onClick={() => void take(item)} aria-label={`Mark ${item.name} at ${item.time} as taken`}>Taken</button>}
            </li>
          );
        })}
      </ul>
      {line && <p role="alert" className="meds-today-line">{line}</p>}
      <Link href="/medications" className="pearl-link meds-today-more">{items.length > SHOWN ? `All ${items.length} doses` : "Open Medicines"}</Link>
    </section>
  );
}
