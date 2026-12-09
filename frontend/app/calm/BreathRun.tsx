"use client";

// One breathing run. It starts when it is mounted (the parent mounts it from the Start tap) and holds the one clock the words and the bubble share.
// With motion allowed the bubble is a single Web Animation on transform, built from the same steps as the words. With reduced motion, Pause motion or
// the system setting, there is no bubble at all: the count is the whole picture (plan Phase Z). A polite live region says each new step, not each second.

import { useEffect, useRef, useState } from "react";
import { ScanButton } from "../../components/scan/Controls";
import { useScan } from "../../components/scan/Root";
import { useReducedMotion } from "../../components/wellness/useWellness";
import { clock, cycleSeconds, keyframes, momentAt, runSeconds, type Technique } from "../lib/calm-breath";

type Phase = "running" | "paused" | "done";
export const MIN_SAVED_SECONDS = 30;

export function BreathRun({ technique, minutes, onFinish, onStop }: { technique: Technique; minutes: number; onFinish: (seconds: number) => void; onStop: (seconds: number) => void }) {
  const { paused: motionPaused } = useScan();
  const still = useReducedMotion() || motionPaused;
  const steps = technique.steps;
  const total = runSeconds(steps, minutes);
  const [phase, setPhase] = useState<Phase>("running");
  const [shown, setShown] = useState(0);
  const elapsed = useRef(0);
  const phaseRef = useRef<Phase>("running");
  const bubble = useRef<HTMLDivElement>(null);
  const animation = useRef<Animation | null>(null);
  const told = useRef(false);

  useEffect(() => {
    phaseRef.current = phase;
  }, [phase]);

  // the clock: whole run measured on performance.now, so a throttled tab still knows how long it has been
  useEffect(() => {
    if (phase !== "running") return;
    let last = performance.now();
    const timer = window.setInterval(() => {
      const now = performance.now();
      elapsed.current = Math.min(total, elapsed.current + (now - last) / 1000);
      last = now;
      setShown(elapsed.current);
      if (elapsed.current >= total) setPhase("done");
    }, 250);
    return () => window.clearInterval(timer);
  }, [phase, total]);

  // the bubble: one animation for the whole run, started at the right point, paused when the run is
  useEffect(() => {
    const el = bubble.current;
    if (!el || still || typeof el.animate !== "function") return;
    const run = el.animate(keyframes(steps), { duration: cycleSeconds(steps) * 1000, iterations: Infinity });
    run.currentTime = elapsed.current * 1000;
    if (phaseRef.current !== "running") run.pause();
    animation.current = run;
    return () => {
      run.cancel();
      animation.current = null;
    };
  }, [still, steps]);

  useEffect(() => {
    const run = animation.current;
    if (!run) return;
    if (phase === "running") {
      run.currentTime = elapsed.current * 1000;
      run.play();
    } else {
      run.pause();
    }
  }, [phase]);

  useEffect(() => {
    if (phase === "done" && !told.current) {
      told.current = true;
      onFinish(total);
    }
  }, [phase, total, onFinish]);

  const moment = momentAt(steps, shown);
  if (!moment) return null;

  return (
    <div className="cm-block" data-private>
      <div className="cm-stage">
        {!still && <div ref={bubble} className="cm-bubble" aria-hidden="true" />}
        <div className="cm-words" aria-hidden="true">
          <p className="cm-cue">{phase === "done" ? "Done" : moment.step.label}</p>
          {phase !== "done" && <p className={`cm-count sc-disp sc-mono${still ? " cm-still-only" : ""}`}>{moment.secondsLeft}</p>}
        </div>
      </div>
      <p className="cm-sub" style={{ textAlign: "center" }}>
        {technique.name} · round {moment.round + 1} · {clock(shown)} of {clock(total)}
      </p>
      <div role="status" aria-live="polite" className="sr-only">{phase === "running" ? moment.step.label : phase === "paused" ? "Paused" : "Finished"}</div>
      <div className="cm-row cm-row--center">
        {phase === "running" && <ScanButton onClick={() => setPhase("paused")}>Pause</ScanButton>}
        {phase === "paused" && <ScanButton onClick={() => setPhase("running")}>Resume</ScanButton>}
        {phase !== "done" && <ScanButton variant="secondary" onClick={() => onStop(elapsed.current)}>Stop</ScanButton>}
      </div>
    </div>
  );
}
