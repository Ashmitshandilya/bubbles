"use client";

// Chapter 3: scattered readings fly in out of the dark and settle into the day they belong to. With motion on, the stage is pinned
// and every chip is driven by the chapter's scroll progress (Motion's useScroll and useTransform); the still page shows the settled week.
import { motion, useMotionValueEvent, useTransform, type MotionValue } from "motion/react";
import { useLayoutEffect, useRef, useState } from "react";
import { WEEK_CHIPS, WEEK_DAYS } from "../data";
import { seeded, seg, smooth } from "../scroll";
import { useChapterProgress, useMotionMode } from "./hooks";

type Offset = [number, number, number];

function Chip({ text, kind, order, total, progress, stage, mode }: { text: string; kind?: "s" | "c"; order: number; total: number; progress: MotionValue<number>; stage: React.RefObject<HTMLElement | null>; mode: boolean }) {
  const el = useRef<HTMLSpanElement>(null);
  const [off, setOff] = useState<Offset>([0, 0, -900]);
  useLayoutEffect(() => {
    const place = () => {
      const st = stage.current;
      const chip = el.current;
      if (!st || !chip) return;
      const box = st.getBoundingClientRect();
      let x = 0;
      let y = 0;
      let e: HTMLElement | null = chip;
      while (e && e !== st) {
        x += e.offsetLeft;
        y += e.offsetTop;
        e = e.offsetParent as HTMLElement | null;
      }
      const rnd = seeded(7 + order * 13);
      setOff([box.width * (0.04 + rnd() * 0.82) - x, box.height * (0.42 + rnd() * 0.48) - y, -700 - rnd() * 900]);
    };
    place();
    window.addEventListener("resize", place);
    return () => window.removeEventListener("resize", place);
  }, [order, stage, mode]);
  const st = order / total;
  const arrive = useTransform(progress, (p) => smooth(seg(p, 0.02 + st * 0.18, 0.22 + st * 0.18)));
  const settle = useTransform(progress, (p) => smooth(seg(p, 0.5 + st * 0.14, 0.7 + st * 0.14)));
  const x = useTransform(settle, (q) => off[0] * (1 - q));
  const y = useTransform(settle, (q) => off[1] * (1 - q));
  const z = useTransform(arrive, (q) => off[2] * (1 - q));
  return (
    <motion.span ref={el} className={`ld-chip${kind ? ` ld-chip--${kind}` : ""}`} style={mode ? { x, y, z, opacity: arrive } : undefined}>
      {text}
    </motion.span>
  );
}

export function Noise() {
  const section = useRef<HTMLElement>(null);
  const stageEl = useRef<HTMLDivElement>(null);
  const progress = useChapterProgress(section);
  const mode = useMotionMode();
  const [second, setSecond] = useState(false);
  const [settled, setSettled] = useState(false);
  useMotionValueEvent(progress, "change", (p) => {
    setSecond(p > 0.46);
    setSettled(p > 0.82);
  });
  let n = 0;
  return (
    <section ref={section} id="noise" data-ch="noise" data-beat="story" data-pose="1.8,0,7,.16,1" data-pose-m="0,0,10,.12,1" className="ld-ch ld-tall ld-noise" aria-labelledby="ld-h-noise">
      <div ref={stageEl} className="ld-stage ld-gut">
        <div className={`ld-nhead${second ? " ld-two" : ""}`}>
          <div className="ld-na">
            <p className="ld-kick ld-mono">The problem</p>
            <h2 id="ld-h-noise" className="ld-disp">Most apps stop at the number.</h2>
            <p className="ld-sub">Six hours of sleep, a headache, 1.4 litres of water. On their own, each one is noise.</p>
          </div>
          <div className="ld-nb">
            <p className="ld-kick ld-mono">What Bubbles does</p>
            <h2 className="ld-disp">It keeps them with the day they belong to.</h2>
            <p className="ld-sub">A week of small things, lined up. Now a pattern has somewhere to show itself.</p>
          </div>
        </div>
        <div className={`ld-week${settled || !mode ? " ld-settled" : ""}`}>
          {WEEK_DAYS.map((d, i) => (
            <div key={d} className="ld-day">
              <b className="ld-mono">{d} Dec</b>
              {WEEK_CHIPS.filter((c) => c[1] === i).map((c) => (
                <Chip key={c[0]} text={c[0]} kind={c[2]} order={n++} total={WEEK_CHIPS.length} progress={progress} stage={stageEl} mode={mode} />
              ))}
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}
