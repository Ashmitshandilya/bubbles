"use client";

// Chapter 2: two rows of words that drift on their own and lean with the speed of the scroll (skew). The words are also plain text
// for a screen reader and for the still page.
import { useRef } from "react";
import { MARQUEE_BOTTOM, MARQUEE_TOP } from "../data";
import { stage } from "../engine/stage";
import { clamp, lerp } from "../scroll";
import { useFrame, useMotionMode } from "./hooks";

function Bubble() {
  return (
    <svg viewBox="0 0 20 20" aria-hidden="true">
      <circle cx="10" cy="10" r="8" fill="none" stroke="currentColor" strokeWidth="1.5" />
      <circle cx="14" cy="6" r="2.2" fill="var(--scan-pink)" stroke="none" />
    </svg>
  );
}

function Row({ words, className, rowRef }: { words: string[]; className: string; rowRef: (el: HTMLDivElement | null) => void }) {
  return (
    <div ref={rowRef} className={`ld-mrow ld-disp ${className}`} aria-hidden="true">
      {Array.from({ length: 4 }, (_, rep) => words.map((w) => (
        <span key={`${rep}-${w}`}>
          {w}
          <Bubble />
        </span>
      )))}
    </div>
  );
}

export function Marquee() {
  const motion = useMotionMode();
  const section = useRef<HTMLElement>(null);
  const rows = useRef<(HTMLDivElement | null)[]>([null, null]);
  const pos = useRef([0, 0]);
  const last = useRef(0);
  const vel = useRef(0);

  useFrame((dt) => {
    const el = section.current;
    if (!el) return;
    const r = el.getBoundingClientRect();
    const y = window.scrollY;
    const dy = y - last.current;
    last.current = y;
    vel.current = lerp(vel.current, dy, 0.12);
    if (r.bottom < 0 || r.top > window.innerHeight) return;
    rows.current.forEach((row, i) => {
      if (!row) return;
      const half = row.scrollWidth / 2;
      pos.current[i] = (pos.current[i] + (stage.paused ? 0 : 0.5 + Math.abs(vel.current) * 0.45) * dt * 60) % half;
      const x = i ? -(half - pos.current[i]) : -pos.current[i];
      row.style.transform = `translate3d(${x.toFixed(1)}px,0,0) skewX(${clamp(-vel.current * 0.35, -14, 14).toFixed(2)}deg)`;
    });
  }, motion);

  return (
    <section ref={section} id="marq" data-pose="1.55,0,6.6,.35,1" data-pose-m="0,.4,9.6,.25,1" className="ld-marq" aria-label="Listens, remembers, connects the dots, never diagnoses">
      <Row words={MARQUEE_TOP} className="ld-outline" rowRef={(el) => void (rows.current[0] = el)} />
      <Row words={MARQUEE_BOTTOM} className="ld-faint" rowRef={(el) => void (rows.current[1] = el)} />
    </section>
  );
}
