"use client";

import { useCallback, useState } from "react";
import { ScanButton, ScanChip } from "../../components/scan/Controls";
import { DEFAULT_MINUTES, MINUTES, SAY, TECHNIQUES, sentence, type Technique } from "../lib/calm-breath";
import { newSessionId, sessionBody } from "../lib/calm-session";
import { BreathRun, MIN_SAVED_SECONDS } from "./BreathRun";
import { MoodTap, SaveNote } from "./Pieces";
import { useSessionLog } from "./save";

type Run = { technique: Technique; minutes: number; id: string };

/** Breathing: pick one, press Start. A finished run is saved with the mood taps; nothing is saved without one finished or a stop after half a minute. */
export function Breathe({ onSaved }: { onSaved: () => void }) {
  const [pick, setPick] = useState<Technique>(TECHNIQUES[0]);
  const [minutes, setMinutes] = useState<number>(DEFAULT_MINUTES);
  const [before, setBefore] = useState<number | null>(null);
  const [after, setAfter] = useState<number | null>(null);
  const [run, setRun] = useState<Run | null>(null);
  const [done, setDone] = useState<number | null>(null);
  const [stoppedEarly, setStoppedEarly] = useState(false);
  const { saved, save, reset } = useSessionLog(onSaved);

  const keep = useCallback((seconds: number, mood: number | null) => run && save(sessionBody(run.id, run.technique.id, seconds, before, mood)), [run, save, before]);

  const finish = useCallback((seconds: number) => {
    setDone(seconds);
    void keep(seconds, null);
  }, [keep]);

  function stop(seconds: number) {
    if (seconds < MIN_SAVED_SECONDS) {
      setRun(null);
      return;
    }
    setStoppedEarly(true);
    finish(seconds);
  }

  function start() {
    reset();
    setAfter(null);
    setDone(null);
    setStoppedEarly(false);
    setRun({ technique: pick, minutes, id: newSessionId() });
  }

  if (run && done === null) return <BreathRun key={run.id} technique={run.technique} minutes={run.minutes} onFinish={finish} onStop={stop} />;

  return (
    <div className="cm-block">
      {run && done !== null ? (
        <>
          <p className="cm-big" role="status">{stoppedEarly ? "That is fine. Take a moment before you carry on." : "Nicely done. Take a moment before you carry on."}</p>
          <MoodTap legend="How do you feel now? (optional)" value={after} onChange={(v) => { setAfter(v); void keep(done, v); }} />
          <SaveNote saved={saved} retry={() => void keep(done, after)} />
          <div className="cm-row">
            <ScanButton onClick={start}>Go again</ScanButton>
            <ScanButton variant="quiet" onClick={() => { setRun(null); setDone(null); reset(); }}>Done</ScanButton>
          </div>
        </>
      ) : (
        <>
          <div role="group" aria-label="Breathing pattern" className="cm-row">
            {TECHNIQUES.map((t) => (
              <ScanChip key={t.id} pressed={pick.id === t.id} dot onClick={() => setPick(t)}>{t.name}</ScanChip>
            ))}
          </div>
          <p className="cm-line">{pick.how}</p>
          <div role="group" aria-label="How long" className="cm-row">
            {MINUTES.map((m) => (
              <ScanChip key={m} pressed={minutes === m} dot onClick={() => setMinutes(m)}>{m} min</ScanChip>
            ))}
          </div>
          <MoodTap legend="How do you feel right now? (optional)" value={before} onChange={setBefore} />
          <div className="cm-row">
            <ScanButton onClick={start}>Start</ScanButton>
          </div>
          <p className="cm-hint">In words: {sentence(pick.steps)}.</p>
          <p className="cm-note">{SAY}</p>
        </>
      )}
    </div>
  );
}
