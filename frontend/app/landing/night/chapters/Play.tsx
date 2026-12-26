"use client";

// Chapter 6: the playground. Each light is a signal from a sample week; a thread of light joins two that held up together. Drag and
// throw them, or tap one to hear what Bubbles would say. It is one small 2D canvas that draws only while it is on screen. Without
// motion the same signals are a drawing and a list, and each one says what Bubbles would say.
import { useEffect, useRef, useState } from "react";
import { PLAY_SIGNALS } from "../data";
import { startField, type Field } from "../engine/field-draw";
import { useMotionMode } from "./hooks";

export function Play() {
  const section = useRef<HTMLElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const top = useRef<HTMLDivElement>(null);
  const box = useRef<HTMLDivElement>(null);
  const field = useRef<Field | null>(null);
  const motion = useMotionMode();
  const [pops, setPops] = useState(0);
  const [said, setSaid] = useState<{ name: string; line: string } | null>(null);
  const say = (i: number) => setSaid({ name: PLAY_SIGNALS[i][1], line: PLAY_SIGNALS[i][2] });

  useEffect(() => {
    if (!motion || !canvas.current || !section.current || !top.current || !box.current) return;
    field.current = startField(canvas.current, section.current, top.current, box.current, (i) => {
      setPops((n) => n + 1);
      say(i);
    });
    return () => {
      field.current?.stop();
      field.current = null;
    };
  }, [motion]);

  return (
    <section ref={section} id="play" data-ch="play" data-beat="play" data-pose="0,0,7,0,1" data-pose-m="0,0,9,0,1" className="ld-ch ld-play ld-gut" aria-labelledby="ld-h-play">
      <canvas ref={canvas} className="ld-field-canvas" aria-hidden="true" data-cursor-label="Drag · tap" />
      <div ref={top} className="ld-ptop">
        <div>
          <p className="ld-kick ld-mono">Your days, in lights</p>
          <h2 id="ld-h-play" className="ld-disp">Go on, play with them.</h2>
          <p className="ld-sub">Every light is a signal from a sample week. A thread joins two that held up together. Throw them around, or tap one to hear what Bubbles would say.</p>
        </div>
        <p className="ld-score ld-mono">
          <b>{pops}</b>tapped
        </p>
      </div>
      <div ref={box} className="ld-said" aria-live="polite">
        <small>Bubbles would say</small>
        <span>{said ? `${said.name}: ${said.line}` : "Tap a light."}</span>
      </div>
      <ul className="ld-signals" aria-label="Signals from a sample week">
        {PLAY_SIGNALS.map(([value, name, line], i) => (
          <li key={name}>
            <button type="button" onClick={() => (field.current ? field.current.pop(i) : say(i))}>
              <b>{name}</b> {value}
              <span className="ld-still-only">. {line}</span>
              <span className="ld-sr"> Hear what Bubbles would say.</span>
            </button>
          </li>
        ))}
      </ul>
      <p className="ld-sample">Sample data</p>
    </section>
  );
}
