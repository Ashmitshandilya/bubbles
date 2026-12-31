"use client";

// The guest's first log on the landing page (planner reel): two taps, sleep and mood, before any account. The answer stays in this page's
// memory only (app/lib/guest-log.ts), and the line under the taps says so plainly. "Start with Bubbles" in the same tab carries it into
// the new account, where the app bar saves it.

import { useState } from "react";
import { GUEST_MOOD, GUEST_SLEEP, guestPending, keepGuest, moodEntry, sleepEntry } from "../lib/guest-log";
import "./guest-log.css";

export function GuestLog({ kit }: { kit: "cw" | "ld" }) {
  const [picked, setPicked] = useState(() => guestPending().map((e) => ({ kind: e.kind, said: e.said, value: Number(Object.values(e.body)[0]) })));
  const sleep = picked.find((p) => p.kind === "sleep");
  const mood = picked.find((p) => p.kind === "mood");

  function keep(entry: ReturnType<typeof sleepEntry>, value: number) {
    keepGuest(entry);
    setPicked((list) => [...list.filter((p) => p.kind !== entry.kind), { kind: entry.kind, said: entry.said, value }]);
  }

  const chip = `${kit}-btn ${kit}-btn--line ${kit}-btn--sm guest-chip`;
  return (
    <div className={`guest-log guest-log--${kit}`}>
      <div role="group" aria-labelledby={`${kit}-guest-sleep`}>
        <p id={`${kit}-guest-sleep`} className="guest-q">Try it now. How long did you sleep?</p>
        <div className="guest-row">
          {GUEST_SLEEP.map((h) => (
            <button key={h} type="button" className={chip} aria-pressed={sleep?.value === h} onClick={() => keep(sleepEntry(h), h)}>{h} h</button>
          ))}
        </div>
      </div>
      {sleep && (
        <div role="group" aria-labelledby={`${kit}-guest-mood`}>
          <p id={`${kit}-guest-mood`} className="guest-q">And how do you feel?</p>
          <div className="guest-row">
            {GUEST_MOOD.map(([v, word]) => (
              <button key={v} type="button" className={chip} aria-pressed={mood?.value === v} onClick={() => keep(moodEntry(v), v)}>{word}</button>
            ))}
          </div>
        </div>
      )}
      <p className="guest-note" role="status">
        {picked.length > 0 && `Noted: ${picked.map((p) => p.said).join(", ")}. It's only in this page, not saved on your phone. Start with Bubbles in this tab to keep it.`}
      </p>
    </div>
  );
}
