"use client";

// Sleep sounds, made in the browser (app/lib/calm-audio.ts). Sound starts only from the Play tap, a timer fades it out, and leaving the page stops it.
// The session is saved when Play is pressed, with the timer's minutes, so a night with the screen locked is still in the log; stopping early saves the
// real length over it.

import { useCallback, useEffect, useRef, useState } from "react";
import { ScanButton, ScanChip } from "../../components/scan/Controls";
import { DEFAULT_TIMER, SOUNDS, TIMERS, VOLUME, createPlayer, type CalmPlayer, type SoundId } from "../lib/calm-audio";
import { clock } from "../lib/calm-breath";
import { newSessionId, sessionBody } from "../lib/calm-session";
import { MoodTap, SaveNote } from "./Pieces";
import { useSessionLog } from "./save";

type Now = { id: SoundId; session: string; endsAtMs: number; startedMs: number };

export function Sounds({ onSaved }: { onSaved: () => void }) {
  const player = useRef<CalmPlayer | null>(null);
  const [pick, setPick] = useState<SoundId>("rain");
  const [timer, setTimer] = useState<number>(DEFAULT_TIMER);
  const [volume, setVolume] = useState<number>(VOLUME.start);
  const [before, setBefore] = useState<number | null>(null);
  const [after, setAfter] = useState<number | null>(null);
  const [now, setNow] = useState<Now | null>(null);
  const [left, setLeft] = useState(0);
  const [ended, setEnded] = useState<{ session: string; id: SoundId; seconds: number } | null>(null);
  const [problem, setProblem] = useState("");
  const { saved, save, reset } = useSessionLog(onSaved);

  const get = () => (player.current ??= createPlayer());   // makes the player object only: no audio system exists until play()

  useEffect(() => () => player.current?.dispose(), []);   // leaving the page stops the sound

  const finish = useCallback((from: Now, seconds: number) => {
    setNow(null);
    setEnded({ session: from.session, id: from.id, seconds });
  }, []);

  // the countdown shown on screen; the sound itself ends on the audio clock whatever this does
  useEffect(() => {
    if (!now) return;
    const tick = () => {
      const remaining = Math.max(0, Math.round((now.endsAtMs - Date.now()) / 1000));
      setLeft(remaining);
      if (remaining <= 0) finish(now, (now.endsAtMs - now.startedMs) / 1000);
    };
    tick();
    const interval = window.setInterval(tick, 1000);
    return () => window.clearInterval(interval);
  }, [now, finish]);

  function play() {
    reset();
    setProblem("");
    setAfter(null);
    setEnded(null);
    const playing = get().play(pick, timer, volume);
    if (!playing) {
      setProblem("This browser cannot play sound here. Nothing was started.");
      return;
    }
    const startedMs = Date.now();
    const started: Now = { id: pick, session: newSessionId(), startedMs, endsAtMs: startedMs + timer * 60_000 };
    setNow(started);
    void save(sessionBody(started.session, pick, timer * 60, before, null));
  }

  function stop() {
    if (!now) return;
    get().stop(3);
    const seconds = (Date.now() - now.startedMs) / 1000;
    void save(sessionBody(now.session, now.id, seconds, before, null));
    finish(now, seconds);
  }

  const name = (id: SoundId) => SOUNDS.find((s) => s.id === id)?.name ?? "";

  return (
    <div className="cm-block">
      {now ? (
        <>
          <p className="cm-big" data-private>{name(now.id)}</p>
          <p className="cm-line" role="status">It fades out by itself in {clock(left)}.</p>
          <label className="cm-field">Volume
            <input className="cm-range" type="range" min={VOLUME.min} max={VOLUME.max} step={0.05} value={volume} aria-label="Volume"
              onChange={(e) => { const v = Number(e.target.value); setVolume(v); get().setVolume(v); }} />
          </label>
          <div className="cm-row"><ScanButton variant="secondary" onClick={stop}>Stop</ScanButton></div>
          <SaveNote saved={saved} retry={() => void save(sessionBody(now.session, now.id, timer * 60, before, null))} />
        </>
      ) : ended ? (
        <>
          <p className="cm-big" role="status">{name(ended.id)} has stopped.</p>
          <MoodTap legend="How do you feel now? (optional)" value={after} onChange={(v) => { setAfter(v); void save(sessionBody(ended.session, ended.id, ended.seconds, before, v)); }} />
          <SaveNote saved={saved} retry={() => void save(sessionBody(ended.session, ended.id, ended.seconds, before, after))} />
          <div className="cm-row">
            <ScanButton onClick={play}>Play again</ScanButton>
            <ScanButton variant="quiet" onClick={() => { setEnded(null); reset(); }}>Done</ScanButton>
          </div>
        </>
      ) : (
        <>
          <div role="group" aria-label="Sound" className="cm-row">
            {SOUNDS.map((s) => (
              <ScanChip key={s.id} pressed={pick === s.id} dot onClick={() => setPick(s.id)}>{s.name}</ScanChip>
            ))}
          </div>
          <p className="cm-line">{SOUNDS.find((s) => s.id === pick)?.how}</p>
          <div role="group" aria-label="Fade out after" className="cm-row">
            {TIMERS.map((m) => (
              <ScanChip key={m} pressed={timer === m} dot onClick={() => setTimer(m)}>{m} min</ScanChip>
            ))}
          </div>
          <label className="cm-field">Volume
            <input className="cm-range" type="range" min={VOLUME.min} max={VOLUME.max} step={0.05} value={volume} aria-label="Volume" onChange={(e) => setVolume(Number(e.target.value))} />
          </label>
          <MoodTap legend="How do you feel right now? (optional)" value={before} onChange={setBefore} />
          <div className="cm-row"><ScanButton onClick={play}>Play</ScanButton></div>
          {problem && <p className="cm-note" role="alert">{problem}</p>}
          <p className="cm-note">Sound starts only when you press Play, and fades out when the timer ends. It is made on your device, nothing is downloaded. It stops if you leave this page, so keep it open while you fall asleep.</p>
        </>
      )}
    </div>
  );
}
