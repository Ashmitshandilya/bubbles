"use client";

// Chapter 6: the playground. Soap-film bubbles, each one a signal from a sample week, joined by steel chains. Drag and throw them, or pop one
// to hear what Bubbles would say. The bubbles are drawn by the page's 3D scene into this section; the words on them are real text.
// Without the 3D scene (still page) the same signals are a drawing and a list, and each one says what Bubbles would say.
import { useEffect, useRef, useState } from "react";
import { Constellation, type ConstellationLink, type ConstellationNode } from "../../../../components/scan/Data";
import { PLAY_CHAINS, PLAY_SIGNALS } from "../data";
import { useMotionMode } from "./hooks";

const STILL_NODES: ConstellationNode[] = [
  { id: "sleep", label: "Sleep", x: 14, y: 42, signal: "sleep" },
  { id: "mood", label: "Mood", x: 44, y: 24, signal: "mood" },
  { id: "steps", label: "Steps", x: 70, y: 56, signal: "move" },
  { id: "water", label: "Water", x: 88, y: 28, signal: "water", gap: true },
];
const STILL_LINKS: ConstellationLink[] = [
  { from: "sleep", to: "mood", earned: true, held: PLAY_CHAINS[0].held, guesses: PLAY_CHAINS[0].guesses },
  { from: "mood", to: "steps", earned: false, held: PLAY_CHAINS[1].held, guesses: PLAY_CHAINS[1].guesses },
];

export function Play() {
  const hit = useRef<HTMLDivElement>(null);
  const motion = useMotionMode();
  const [pops, setPops] = useState(0);
  const [said, setSaid] = useState<{ name: string; line: string } | null>(null);

  useEffect(() => {
    const el = hit.current;
    if (!el) return;
    const on = (e: Event) => {
      const d = (e as CustomEvent<{ index: number; total: number }>).detail;
      setPops(d.total);
      setSaid({ name: PLAY_SIGNALS[d.index][1], line: PLAY_SIGNALS[d.index][2] });
    };
    el.addEventListener("ld:pop", on);
    return () => el.removeEventListener("ld:pop", on);
  }, []);

  const popFromList = (i: number) => {
    if (motion) hit.current?.dispatchEvent(new CustomEvent("ld:popindex", { detail: i }));
    else setSaid({ name: PLAY_SIGNALS[i][1], line: PLAY_SIGNALS[i][2] });
  };

  return (
    <section id="play" data-ch="play" data-pose="0,0,7,0,1" data-pose-m="0,0,9,0,1" className="ld-ch ld-play ld-gut" aria-labelledby="ld-h-play">
      <div id="ld-play-hit" ref={hit} className="ld-play-hit" data-cursor-label="Drag · pop">
        {PLAY_SIGNALS.map(([value, name]) => (
          <div key={name} data-ld-label className="ld-blab" aria-hidden="true">
            <b>{value}</b>
            <span>{name}</span>
          </div>
        ))}
      </div>
      <div className="ld-ptop">
        <div>
          <p className="ld-kick ld-mono">Your days, as bubbles</p>
          <h2 id="ld-h-play" className="ld-disp">Go on, play with them.</h2>
          <p className="ld-sub">Every bubble is a signal from a sample week. A steel chain joins two that held up together. Throw them around, or pop one to hear what Bubbles would say.</p>
        </div>
        <p className="ld-score ld-mono">
          <b>{pops}</b>popped
        </p>
      </div>
      <div className="ld-still-only ld-play-still">
        <Constellation nodes={STILL_NODES} links={STILL_LINKS} />
      </div>
      <div className="ld-said" aria-live="polite">
        <small>Bubbles would say</small>
        <span>{said ? `${said.name}: ${said.line}` : "Pop a bubble."}</span>
      </div>
      <ul className="ld-signals" aria-label="Signals from a sample week">
        {PLAY_SIGNALS.map(([value, name, line], i) => (
          <li key={name}>
            <button type="button" onClick={() => popFromList(i)}>
              <b>{name}</b> {value}
              <span className="ld-still-only">. {line}</span>
              <span className="ld-sr"> Pop to hear what Bubbles would say.</span>
            </button>
          </li>
        ))}
      </ul>
      <p className="ld-sample">Sample data</p>
    </section>
  );
}
