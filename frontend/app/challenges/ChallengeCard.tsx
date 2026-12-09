"use client";

// One challenge: the week as a grid (a row per person, a cell per day). Only your own row is tickable. "done" and "not yet" are the only
// words shared; a day nobody ticked is a quiet dash, never a red mark.

import { useState } from "react";
import { ScanButton } from "../../components/scan/Controls";
import { useApi } from "../../components/Providers";
import { cellLabel, doneCount, tickableDays, type Challenge, type ChallengeMarkState } from "../lib/challenges";

const NEXT: Record<string, ChallengeMarkState | "clear"> = { none: "done", done: "not_yet", not_yet: "clear" };

export function ChallengeCard({ challenge: c, today, onChanged }: { challenge: Challenge; today: string; onChanged: () => Promise<void> }) {
  const { fetchBubbles } = useApi();
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const [code, setCode] = useState<{ value: string; until: string } | null>(null);
  const [leaving, setLeaving] = useState(false);
  const tickable = tickableDays(c.days, today);
  const you = c.members.find((m) => m.isYou);

  async function post(path: string, body?: unknown): Promise<Response> {
    setBusy(true);
    setProblem(null);
    try {
      const res = await fetchBubbles(path, { method: "POST", body: body === undefined ? undefined : JSON.stringify(body) });
      if (!res.ok) throw new Error(path);
      return res;
    } catch {
      setProblem("That did not save. Nothing changed. Please try again.");
      throw new Error("failed");
    } finally {
      setBusy(false);
    }
  }

  async function tick(day: string) {
    const current = you?.marks[day];
    const next = NEXT[current ?? "none"];
    try {
      await post(`/challenges/${c.id}/mark`, { date: day, state: next });
      await onChanged();
    } catch {
      /* the message is already on screen */
    }
  }

  async function fill() {
    try {
      const res = await post(`/challenges/${c.id}/fill`, { date: today });
      const body = (await res.json()) as { met?: boolean };
      if (body.met) await onChanged();
      else setProblem("Your log does not show this goal for today yet. You can still tick it by hand.");
    } catch {
      /* the message is already on screen */
    }
  }

  async function makeCode() {
    try {
      const res = await post(`/challenges/${c.id}/invite`);
      const body = (await res.json()) as { code?: string; expires_at?: string };
      if (body.code && body.expires_at) setCode({ value: body.code, until: body.expires_at });
      await onChanged();
    } catch {
      /* the message is already on screen */
    }
  }

  async function leave() {
    try {
      await post(`/challenges/${c.id}/leave`);
      await onChanged();
    } catch {
      /* the message is already on screen */
    }
  }

  return (
    <article className="ch-card" aria-label={c.name}>
      <h3 className="ch-h">{c.name}</h3>
      <p className="ch-sub">{c.goalLabel}. Runs to {c.endsOn}.</p>
      <div className="ch-grid" role="table" aria-label={`${c.name}, one row each`}>
        <div role="row" className="ch-row ch-head">
          <span role="columnheader">Who</span>
          {c.days.map((d) => <span role="columnheader" key={d} className={d === today ? "ch-today" : undefined}>{d.slice(8)}</span>)}
        </div>
        {c.members.map((m) => (
          <div role="row" className="ch-row" key={m.name + (m.isYou ? "-you" : "")}>
            <span role="rowheader" className="ch-name">{m.name}{m.isYou ? " (you)" : ""}</span>
            {c.days.map((d) => {
              const state = m.marks[d];
              const glyph = state === "done" ? "Done" : state === "not_yet" ? "Not yet" : "";
              if (m.isYou && tickable.includes(d)) {
                return (
                  <span role="cell" key={d}>
                    <button type="button" className={`ch-cell ch-cell--${state ?? "none"}`} disabled={busy} onClick={() => void tick(d)} aria-label={`${cellLabel(state, d)}. Tap to change.`}>
                      <span aria-hidden="true">{state === "done" ? "●" : state === "not_yet" ? "○" : "·"}</span>
                    </button>
                  </span>
                );
              }
              return (
                <span role="cell" key={d} className={`ch-cell ch-cell--${state ?? "none"}`} aria-label={cellLabel(state, d)} title={glyph || undefined}>
                  <span aria-hidden="true">{state === "done" ? "●" : state === "not_yet" ? "○" : "·"}</span>
                </span>
              );
            })}
          </div>
        ))}
      </div>
      <p className="ch-sub">Done today: {doneCount(c, today)} of {c.members.length}.</p>
      <p className="ch-kind">{c.kindLine}</p>
      <div className="ch-actions">
        {you && tickable.includes(today) && <ScanButton variant="secondary" disabled={busy} onClick={() => void fill()}>Fill today from my log</ScanButton>}
        {c.role === "host" && c.members.length < 5 && <ScanButton variant="secondary" disabled={busy} onClick={() => void makeCode()}>Make an invite code</ScanButton>}
        {!leaving ? (
          <ScanButton variant="quiet" disabled={busy} onClick={() => setLeaving(true)}>{c.role === "host" ? "End the challenge" : "Leave"}</ScanButton>
        ) : (
          <>
            <ScanButton variant="secondary" disabled={busy} onClick={() => void leave()}>{c.role === "host" ? "Yes, end it for everyone" : "Yes, leave and remove my marks"}</ScanButton>
            <ScanButton variant="quiet" disabled={busy} onClick={() => setLeaving(false)}>Keep going</ScanButton>
          </>
        )}
      </div>
      {code && (
        <p className="ch-codeline" role="status">
          Code <strong>{code.value}</strong>, good for 48 hours (until {new Date(code.until).toLocaleString("en-IN")}). It works once.
        </p>
      )}
      {problem && <p role="alert" className="ch-error">{problem}</p>}
    </article>
  );
}
