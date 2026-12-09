"use client";

// The draft studio ("Help me say it"): write what you want to send, see where it may land hard while you type, get a gentler version when you ask, copy it.
// The checks run on the server with no model (soft_start.py); a rewrite goes through the same checks before it is shown. Nothing is sent anywhere. A draft is saved
// only when you tap Save. Used by the sheet in Heart-to-heart and by the page "Before I text them".

import { useEffect, useRef, useState } from "react";
import { Field, Quote } from "../../components/pearl";
import { readCooldown, readSafety, type SafetyAnswer } from "./orbit";
import { copyText, SafetyNotice, useOrbitCall } from "./OrbitKit";
import { readSoftStart, segments, type SoftStart } from "./thread";

const NOTE_LIMIT = 600;   // what an Orbit note can hold

export function DraftStudio() {
  const call = useOrbitCall();
  const [draft, setDraft] = useState("");
  const [soft, setSoft] = useState<SoftStart | null>(null);
  const [rewrite, setRewrite] = useState<{ heated: boolean; text: string | null; pauseMinutes: number } | null>(null);
  const [safety, setSafety] = useState<SafetyAnswer | null>(null);
  const [busy, setBusy] = useState(false);
  const [saved, setSaved] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const [left, setLeft] = useState<number | null>(null);
  const turn = useRef(0);
  const timer = useRef<ReturnType<typeof setInterval> | null>(null);

  useEffect(() => () => { if (timer.current) clearInterval(timer.current); }, []);

  // Live highlights: a short pause after the last key, and only the newest answer is used.
  useEffect(() => {
    setSaved(false);
    if (!draft.trim()) {
      setSoft(null);
      setSafety(null);
      return;
    }
    const mine = ++turn.current;
    const wait = setTimeout(async () => {
      try {
        const { json } = await call("/orbit/soft-start", "POST", { text: draft });
        if (mine !== turn.current) return;
        const s = readSafety(json);
        if (s) {
          setSafety(s);
          setSoft(null);
          return;
        }
        setSafety(null);
        setSoft(readSoftStart(json));
      } catch {
        if (mine === turn.current) setSoft(null);   // the highlights are an extra: the draft stays as it is
      }
    }, 550);
    return () => clearTimeout(wait);
  }, [draft, call]);

  async function gentler() {
    setBusy(true);
    setProblem(null);
    setRewrite(null);
    try {
      const { json } = await call("/orbit/cooldown", "POST", { draft });
      const s = readSafety(json);
      if (s) return setSafety(s);
      const r = readCooldown(json);
      if (!r) return setProblem("That did not work. Please try again.");
      setRewrite({ heated: r.heated, text: r.rewrite, pauseMinutes: r.pauseMinutes });
    } catch {
      setProblem("That did not work. Please try again.");
    } finally {
      setBusy(false);
    }
  }

  function startPause(minutes: number) {
    if (timer.current) clearInterval(timer.current);
    setLeft(minutes * 60);
    timer.current = setInterval(() => setLeft((s) => (s === null || s <= 1 ? (timer.current && clearInterval(timer.current), 0) : s - 1)), 1000);
  }

  async function save() {
    setProblem(null);
    try {
      const { status, json } = await call("/orbit/notes", "POST", { kind: "repair", text: draft.trim() });
      const s = readSafety(json);
      if (s) return setSafety(s);
      if (status !== 200) return setProblem("That did not save. Please try again.");
      setSaved(true);
    } catch {
      setProblem("That did not save. Please try again.");
    }
  }

  const clock = left === null ? "" : `${Math.floor(left / 60)}:${String(left % 60).padStart(2, "0")}`;
  const tips = soft ? [...new Map(soft.flags.map((f) => [f.code, f.tip])).values()] : [];
  const pieces = soft && soft.flags.length > 0 ? segments(draft, soft.flags) : [];

  return (
    <div>
      <Field id="draft" label="What you want to say" value={draft} onChange={setDraft} rows={5} maxLength={1500} placeholder="Write it the way it comes. Nothing is sent." />
      {soft && draft.trim() && (
        <div role="status" aria-live="polite" style={{ marginTop: 12 }}>
          <p className="pearl-label" style={{ margin: 0 }}>{soft.line}</p>
          {pieces.length > 0 && (
            <p data-private style={{ margin: "8px 0 0", whiteSpace: "pre-wrap" }}>
              {pieces.map((p, i) => (p.tip ? <mark key={i} className="pearl-flag" title={p.tip}>{p.text}</mark> : <span key={i}>{p.text}</span>))}
            </p>
          )}
          {tips.map((tip) => (
            <p key={tip} className="pearl-note" style={{ margin: "6px 0 0" }}>{tip}</p>
          ))}
          {soft.tone !== "gentle" && (
            <details style={{ marginTop: 8 }}>
              <summary className="pearl-link">A frame that tends to be easier to hear</summary>
              <p className="pearl-note" style={{ marginTop: 6 }}>{soft.frame}</p>
            </details>
          )}
        </div>
      )}
      {safety && <SafetyNotice safety={safety} />}
      <p style={{ margin: "16px 0 0", display: "flex", flexWrap: "wrap", gap: 10 }}>
        <button type="button" className="pearl-btn primary" disabled={busy || !draft.trim()} onClick={() => void gentler()}>{busy ? "Reading…" : "Say it more gently"}</button>
        <button type="button" className="pearl-btn" disabled={!draft.trim()} onClick={() => copyText(draft)}>Copy</button>
        <button type="button" className="pearl-btn" disabled={!draft.trim() || draft.trim().length > NOTE_LIMIT || saved} onClick={() => void save()}>{saved ? "Saved" : "Save"}</button>
      </p>
      {draft.trim().length > NOTE_LIMIT && <p className="pearl-note">A saved draft can hold {NOTE_LIMIT} characters. Copy works at any length.</p>}
      {saved && <p role="status" className="pearl-note">Saved to your Orbit notes. Only you can see it.</p>}
      {problem && <p role="alert" className="pearl-error">{problem}</p>}
      {rewrite && !rewrite.text && <p role="status" className="pearl-note">This reads calm. Send it when you are ready.</p>}
      {rewrite?.heated && (
        <div className="pearl-rise">
          <p className="pearl-label">This sounds heated. A short pause usually helps.</p>
          <p style={{ margin: 0 }}>
            {left === null ? (
              <button type="button" className="pearl-btn" onClick={() => startPause(rewrite.pauseMinutes || 20)}>Start a {rewrite.pauseMinutes || 20}-minute pause</button>
            ) : left > 0 ? (
              <span role="timer" aria-live="off" style={{ fontFamily: "var(--font-fraunces), serif", fontSize: "2rem" }}>{clock}</span>
            ) : (
              <span role="status">Pause done. Take a slow breath, then read the softer version.</span>
            )}
          </p>
        </div>
      )}
      {rewrite?.text && (
        <>
          <Quote tone="A gentler way to say it">{rewrite.text}</Quote>
          <p style={{ margin: "6px 0 0 18px" }}>
            <button type="button" className="pearl-link" onClick={() => copyText(rewrite.text ?? "")}>Copy this version</button>
          </p>
        </>
      )}
      <p className="pearl-note" style={{ marginTop: 18 }}>Bubbles does not send anything. Names in a draft are never sent to an outside AI.</p>
    </div>
  );
}
