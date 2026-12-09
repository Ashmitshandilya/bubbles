"use client";

// The wind-down: four short steps. Dim the screen, breathe slowly for three minutes, a body scan as plain text, then "Lights out".
// Nothing is saved on its own: the routine is saved as one session when "Lights out" is pressed, and tonight's bedtime goes into the sleep log only
// when that button is pressed too.

import { useCallback, useRef, useState } from "react";
import { ScanButton } from "../../components/scan/Controls";
import { ChapterIndex } from "../../components/scan/Layout";
import { useWellnessSend } from "../../components/wellness/useWellness";
import { TECHNIQUES } from "../lib/calm-breath";
import { clockText, lightsOutBody, newSessionId, sessionBody, type Bedtime } from "../lib/calm-session";
import { BreathRun, MIN_SAVED_SECONDS } from "./BreathRun";
import { MoodTap, SaveNote } from "./Pieces";
import { useSessionLog } from "./save";

const STEPS = ["Dim", "Breathe", "Body scan", "Lights out"] as const;
const BREATH_MINUTES = 3;
const BODY_SCAN = [
  "Let your forehead and jaw soften.",
  "Drop your shoulders away from your ears.",
  "Let your arms and hands feel heavy.",
  "Notice your chest and belly rising and falling.",
  "Let your hips and legs get heavy.",
  "Let your feet relax. There is nothing left to do.",
] as const;

export function WindDown({ bedtime, onSaved, onDim }: { bedtime: Bedtime | null; onSaved: () => void; onDim: (on: boolean) => void }) {
  const [step, setStep] = useState(0);
  const [dimmed, setDimmed] = useState(false);
  const [line, setLine] = useState(0);
  const [before, setBefore] = useState<number | null>(null);
  const [after, setAfter] = useState<number | null>(null);
  const [time, setTime] = useState(() => clockText(new Date()));
  const [bed, setBed] = useState<{ status: "idle" | "saving" | "saved" | "error"; message?: string }>({ status: "idle" });
  const [over, setOver] = useState(false);
  const began = useRef(0);
  const id = useRef(newSessionId());
  const { saved, save } = useSessionLog(onSaved);
  const send = useWellnessSend();

  const seconds = () => Math.max(MIN_SAVED_SECONDS, (Date.now() - began.current) / 1000);
  const keep = useCallback((mood: number | null) => save(sessionBody(id.current, "winddown", seconds(), before, mood)), [save, before]);

  function toggleDim() {
    onDim(!dimmed);
    setDimmed(!dimmed);
  }

  async function addBedtime() {
    setBed({ status: "saving" });
    const result = await send("/wellness/sleep/log", "POST", lightsOutBody(time, new Date()));
    setBed(result.ok ? { status: "saved" } : { status: "error", message: result.message });
  }

  function next() {
    if (step === 0) began.current = Date.now();
    setStep((s) => Math.min(STEPS.length - 1, s + 1));
  }

  function lightsOut() {
    setOver(true);
    onDim(true);
    setDimmed(true);
    void keep(after);
  }

  if (over) {
    return (
      <div className="cm-block">
        <p className="cm-big" role="status">Good night.</p>
        <SaveNote saved={saved} retry={() => void keep(after)} />
        {bed.status === "saved" && <p className="cm-note">Tonight&apos;s bedtime is in your sleep log.</p>}
        <div className="cm-row">
          <ScanButton variant="quiet" onClick={() => { onDim(false); setDimmed(false); setOver(false); setStep(0); setLine(0); setBed({ status: "idle" }); id.current = newSessionId(); }}>Start over</ScanButton>
        </div>
      </div>
    );
  }

  return (
    <div className="cm-block">
      <ChapterIndex index={step + 1} total={STEPS.length} label={STEPS[step]} />

      {step === 0 && (
        <>
          <p className="cm-big">Let us slow the evening down. It takes about five minutes.</p>
          <p className="cm-line">Put your phone on quiet, and turn the brightness down if you can.</p>
          <div className="cm-row">
            <ScanButton variant="secondary" aria-pressed={dimmed} onClick={toggleDim}>{dimmed ? "Brighten this screen" : "Dim this screen"}</ScanButton>
          </div>
          <MoodTap legend="How do you feel right now? (optional)" value={before} onChange={setBefore} />
          <div className="cm-row"><ScanButton onClick={next}>Begin</ScanButton></div>
        </>
      )}

      {step === 1 && (
        <>
          <BreathRun technique={TECHNIQUES[0]} minutes={BREATH_MINUTES} onFinish={next} onStop={next} />
          <p className="cm-note" style={{ textAlign: "center" }}>Stop moves you on to the next step.</p>
        </>
      )}

      {step === 2 && (
        <>
          <p className="cm-big" role="status" aria-live="polite" data-private>{BODY_SCAN[line]}</p>
          <p className="cm-sub">{line + 1} of {BODY_SCAN.length}. Take your time.</p>
          <div className="cm-row">
            {line < BODY_SCAN.length - 1 ? <ScanButton onClick={() => setLine(line + 1)}>Next</ScanButton> : <ScanButton onClick={next}>Done</ScanButton>}
            {line > 0 && <ScanButton variant="quiet" onClick={() => setLine(line - 1)}>Back</ScanButton>}
            <ScanButton variant="quiet" onClick={next}>Skip</ScanButton>
          </div>
        </>
      )}

      {step === 3 && (
        <>
          <p className="cm-big">Ready for bed?</p>
          <div className="cm-block" style={{ paddingTop: 0 }}>
            <p className="cm-line">{bedtime ? `Your ${bedtime.basis === "your chosen bedtime" ? "chosen" : "usual"} bedtime is ${bedtime.bedtime}. ` : ""}Add tonight&apos;s bedtime to your sleep log if you like. It is only saved when you press the button.</p>
            <div className="cm-row">
              <label className="cm-field">Bedtime
                <input type="time" value={time} onChange={(e) => setTime(e.target.value)} />
              </label>
              <ScanButton variant="secondary" disabled={!time || bed.status === "saving" || bed.status === "saved"} onClick={() => void addBedtime()}>
                {bed.status === "saved" ? "Added to your sleep log" : "Add to my sleep log"}
              </ScanButton>
            </div>
            {bed.status === "error" && <p className="cm-note" role="alert">{bed.message}</p>}
          </div>
          <MoodTap legend="How do you feel now? (optional)" value={after} onChange={setAfter} />
          <div className="cm-row"><ScanButton onClick={lightsOut}>Lights out</ScanButton></div>
        </>
      )}
    </div>
  );
}
