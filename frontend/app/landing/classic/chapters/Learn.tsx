"use client";

// Chapter 8: the learning loop. Bubbles guesses from a person's own history, scores itself against what they log, and only speaks a link that
// has held up (65% of 6 or more). The ring is the score; below it a steel chain forges one link per guess that held, and once the link is
// earned the last link slides in and one glint runs along it. All sample data.
import { useMotionValueEvent } from "motion/react";
import { useEffect, useRef, useState } from "react";
import { Constellation } from "../../../../components/scan/Data";
import { GUESSES } from "../data";
import { learnState } from "../logic";
import { seg } from "../scroll";
import { useChapterProgress, useMotionMode } from "./hooks";

const R = 140;
const DOT_R = 168;
const at = (i: number, r: number) => {
  const a = (i / GUESSES.length) * Math.PI * 2 - Math.PI / 2;
  return [200 + Math.cos(a) * r, 200 + Math.sin(a) * r] as const;
};

export function Learn() {
  const section = useRef<HTMLElement>(null);
  const loop = useRef<HTMLDivElement>(null);
  const progress = useChapterProgress(section);
  const mode = useMotionMode();
  const [k, setK] = useState(0);
  useMotionValueEvent(progress, "change", (p) => setK(Math.floor(seg(p, 0.08, 0.82) * 10.999)));
  const shown = mode ? k : GUESSES.length;
  const s = learnState(shown);

  // the 3D chain follows the ring (the panel listens for this event)
  const ready = useRef(false);
  useEffect(() => {
    const el = loop.current;
    if (!el) return;
    const send = () => el.dispatchEvent(new CustomEvent("ld:progress", { detail: { held: s.held, earned: s.earned } }));
    if (!ready.current) {
      ready.current = true;
      el.addEventListener("ld:ready", send);
    }
    send();
  }, [s.held, s.earned]);
  const [ax, ay] = at(GUESSES.length * 0.65, 140);
  const [bx, by] = at(GUESSES.length * 0.65, 196);
  const [tx, ty] = at(GUESSES.length * 0.65, 212);

  return (
    <section ref={section} id="learn" data-ch="learn" data-pose="0,0,8,0,1" data-pose-m="0,0,10,0,1" className="ld-ch ld-tall ld-learn" aria-labelledby="ld-h-learn">
      <div className="ld-stage ld-gut">
        <div>
          <p className="ld-kick ld-mono">The learning loop</p>
          <h2 id="ld-h-learn" className="ld-disp">It earns the right to say it.</h2>
          <p className="ld-sub">Bubbles quietly guesses from your own history, then checks itself against what you log. Only a link that has held up, right at least 65% of the time over 6 or more guesses, ever gets mentioned.</p>
          <p className={`ld-gate${s.earned ? " ld-ok" : ""}`}>
            <i aria-hidden="true" />
            <span aria-live="polite">{s.text}</span>
          </p>
        </div>
        <div className="ld-loopcol">
          <div className="ld-lring">
            <svg viewBox="0 0 400 400" aria-hidden="true">
              <circle cx="200" cy="200" r={DOT_R} fill="none" stroke="var(--scan-line)" />
              {GUESSES.map((g, i) => {
                const [x, y] = at(i, DOT_R);
                const done = i < shown;
                const hit = g === 1;
                return <circle key={i} cx={x} cy={y} r="15" fill={done && hit ? "var(--scan-accent)" : "var(--scan-bg)"} stroke={done ? (hit ? "var(--scan-accent)" : "var(--scan-gap)") : "var(--scan-line-strong)"} strokeWidth="1.5" />;
              })}
              <line x1={ax} y1={ay} x2={bx} y2={by} stroke="var(--scan-pink)" strokeWidth="2" />
              <text x={tx} y={ty + 4} textAnchor="end" className="ld-mono" fill="var(--scan-pink)" fontSize="12">65%</text>
              <circle cx="200" cy="200" r={R} fill="none" stroke="var(--scan-accent)" strokeWidth="3" strokeLinecap="round" transform="rotate(-90 200 200)" strokeDasharray={`${(s.rate * 2 * Math.PI * R).toFixed(1)} 880`} className="ld-arc" />
            </svg>
            <div className="ld-mid">
              <b className="ld-mono">{Math.round(s.rate * 100)}%</b>
              <span>{s.count}</span>
            </div>
          </div>
          <div id="ld-loop-stage" ref={loop} className="ld-loopstage" role="img" aria-label={`Sleep and Mood joined by a chain with ${s.held} steel links, one for every guess that held. ${s.earned ? "The link is earned: the chain is whole." : "Still being tested."}`} />
          <div className="ld-still-only ld-loop-still">
            <Constellation
              nodes={[{ id: "sleep", label: "Sleep", x: 22, y: 45, signal: "sleep" }, { id: "mood", label: "Mood", x: 78, y: 45, signal: "mood" }]}
              links={[{ from: "sleep", to: "mood", earned: true, held: 8, guesses: 10 }]}
            />
          </div>
          <p className="ld-sample">Sample data</p>
        </div>
      </div>
    </section>
  );
}
