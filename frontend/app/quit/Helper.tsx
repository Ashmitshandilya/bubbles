"use client";

// The urge helper: watch the urge rise and fall (three minutes), breathe, wait ten minutes, or read your own reasons. Then, if you want, log it in a few taps.
// Nothing here is sent anywhere but the person's own plan. The wave and the pulse are still when motion is reduced or paused.

import { motion, useReducedMotion } from "motion/react";
import { useEffect, useState } from "react";
import { ScanButton, ScanChip } from "../../components/scan/Controls";
import { useScan } from "../../components/scan/Root";
import { ScanSheet } from "../../components/scan/Surfaces";
import { EASE_SETTLE } from "../lib/scan-motion";
import { breath, clock, SURF_SECONDS, surf, type Plan, type QuitState } from "../lib/quit";
import type { useQuitCall } from "./useQuitCall";

type Call = ReturnType<typeof useQuitCall>;
type Tool = "surf" | "breathe" | "wait" | "reasons";
const WAIT_SECONDS = 600;
const TOOLS: { id: Tool; label: string }[] = [{ id: "surf", label: "Watch it" }, { id: "breathe", label: "Breathe" }, { id: "wait", label: "Wait ten minutes" }, { id: "reasons", label: "My reasons" }];

/** Seconds since start, ticking once a second while `running`. */
function useSeconds(running: boolean, reset: unknown): number {
  const [s, setS] = useState(0);
  useEffect(() => setS(0), [reset]);
  useEffect(() => {
    if (!running) return;
    const id = window.setInterval(() => setS((n) => n + 1), 1000);
    return () => window.clearInterval(id);
  }, [running]);
  return s;
}

function Wave({ height, still }: { height: number; still: boolean }) {
  return (
    <div className="qt-wave" aria-hidden="true">
      <motion.span className="qt-wave-fill" style={{ originY: 1 }} animate={{ scaleY: 0.08 + 0.92 * height }} transition={still ? { duration: 0 } : { duration: 1, ease: EASE_SETTLE }} />
    </div>
  );
}

function Timer({ tool, still }: { tool: Tool; still: boolean }) {
  const [running, setRunning] = useState(false);
  const [round, setRound] = useState(0);
  const seconds = useSeconds(running, `${tool}${round}`);
  useEffect(() => setRunning(false), [tool]);
  const total = tool === "wait" ? WAIT_SECONDS : tool === "surf" ? SURF_SECONDS : 60;
  const over = seconds >= total;
  useEffect(() => {
    if (over) setRunning(false);
  }, [over]);
  const s = surf(seconds);
  const b = breath(seconds);
  const words = tool === "surf" ? s.words : tool === "breathe" ? (over ? "That was a minute of slow breathing. Notice how you feel." : b.phase === "in" ? `Breathe in, ${b.left}` : `Breathe out slowly, ${b.left}`) : over ? "Ten minutes. Many urges are gone by now. How does it feel?" : "Do something small for ten minutes: drink water, walk, wash your face. The urge may ease.";
  const height = tool === "surf" ? s.height : tool === "breathe" ? (b.phase === "in" ? 0.9 : 0.25) : Math.min(1, seconds / WAIT_SECONDS);
  return (
    <div className="qt-timer">
      <Wave height={seconds === 0 && !running ? 0.2 : height} still={still} />
      <p className="qt-clock" aria-live="off">{clock(Math.max(0, total - seconds))}</p>
      <p className="qt-sub" role="status">{running || seconds > 0 ? words : tool === "surf" ? "Sit comfortably and watch the urge like a wave. It rises, peaks and falls." : tool === "breathe" ? "Breathe in for four, out for six. One minute." : words}</p>
      <div className="qt-actions">
        {over ? <ScanButton onClick={() => { setRound((n) => n + 1); setRunning(true); }}>Start again</ScanButton>
          : <ScanButton onClick={() => setRunning((r) => !r)}>{running ? "Pause" : seconds > 0 ? "Keep going" : "Start"}</ScanButton>}
      </div>
    </div>
  );
}

export function Helper({ open, onClose, plan, state, call, onState }: { open: boolean; onClose: () => void; plan: Plan; state: QuitState; call: Call; onState: (s: QuitState) => void }) {
  const reduced = useReducedMotion();
  const { paused } = useScan();
  const still = Boolean(reduced || paused);
  const [tool, setTool] = useState<Tool>("surf");
  const [logging, setLogging] = useState(false);
  const [level, setLevel] = useState(5);
  const [trigger, setTrigger] = useState<string | null>(null);
  const [helped, setHelped] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);

  useEffect(() => {
    if (!open) {
      setLogging(false);
      setTrigger(null);
      setHelped(null);
      setLevel(5);
      setProblem(null);
    }
  }, [open]);

  async function save() {
    setBusy(true);
    setProblem(null);
    const res = await call("/quit/urges", "POST", { habit: plan.habit, intensity: level, ...(trigger ? { trigger } : {}), ...(helped ? { helped } : {}) });
    setBusy(false);
    if (res.kind === "state") {
      onState(res.state);
      onClose();
    } else if (res.kind === "problem") setProblem(res.message);
  }

  return (
    <ScanSheet open={open} onClose={onClose} title="Urge helper">
      <div className="qt-form" data-private>
        <p className="qt-sub">An urge rises, peaks and passes, usually within a few minutes. You do not have to act on it.</p>
        <div className="qt-chips" role="group" aria-label="Choose a way to ride it out">
          {TOOLS.map((t) => <ScanChip key={t.id} pressed={tool === t.id} onClick={() => setTool(t.id)}>{t.label}</ScanChip>)}
        </div>
        {tool === "reasons" ? (
          plan.reasons.length > 0 ? <ul className="qt-bul">{plan.reasons.map((r) => <li key={r}>{r}</li>)}</ul> : <p className="qt-gapline">You have not written any reasons yet. You can add them in your plan.</p>
        ) : <Timer key={tool} tool={tool} still={still} />}
        {plan.ifThen.length > 0 && tool !== "reasons" && <p className="qt-sub">Your plan: if {plan.ifThen[0].when}, then {plan.ifThen[0].then}.</p>}
        {!logging ? (
          <div className="qt-actions"><ScanButton variant="secondary" onClick={() => setLogging(true)}>Log this urge</ScanButton><ScanButton variant="quiet" onClick={onClose}>Close</ScanButton></div>
        ) : (
          <div className="qt-logbox">
            <label className="qt-field"><span>How strong, from 1 to 10: {level}</span><input type="range" min={1} max={10} value={level} onChange={(e) => setLevel(Number(e.target.value))} /></label>
            <fieldset className="qt-field"><legend>What set it off</legend><div className="qt-chips">{state.options.triggers.map((t) => <ScanChip key={t.id} pressed={trigger === t.id} onClick={() => setTrigger(trigger === t.id ? null : t.id)}>{t.label}</ScanChip>)}</div></fieldset>
            <fieldset className="qt-field"><legend>What helped</legend><div className="qt-chips">{state.options.helped.map((t) => <ScanChip key={t.id} pressed={helped === t.id} onClick={() => setHelped(helped === t.id ? null : t.id)}>{t.label}</ScanChip>)}</div></fieldset>
            {problem && <p role="alert" className="qt-error">{problem}</p>}
            <div className="qt-actions"><ScanButton disabled={busy} onClick={() => void save()}>{busy ? "Saving" : "Save"}</ScanButton><ScanButton variant="quiet" onClick={onClose}>Not now</ScanButton></div>
          </div>
        )}
      </div>
    </ScanSheet>
  );
}
