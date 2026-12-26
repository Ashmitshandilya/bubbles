"use client";

// Chapter 5: six working demos on a pinned sideways slider. The chapter's vertical scroll becomes the track's horizontal travel
// (Motion's useScroll and useTransform); panels lean and fade away from the middle. The still page is a plain row you can swipe.
import { motion, useMotionTemplate, useMotionValueEvent, useTransform, type MotionValue } from "motion/react";
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { FEATURES } from "../data";
import { clamp, lerp, seg, smooth } from "../scroll";
import { CareDemo, CycleDemo, FitnessDemo, LogDemo, PatternDemo, TalkDemo } from "./Demos";
import { useChapterProgress, useMotionMode } from "./hooks";

type Metrics = { left: number; width: number };

function FeaturePanel({ index, x, view, live, children, onMeasure }: { index: number; x: MotionValue<number>; view: number; live: boolean; children: React.ReactNode; onMeasure: (i: number, m: Metrics) => void }) {
  const el = useRef<HTMLElement>(null);
  const m = useRef<Metrics>({ left: 0, width: 0 });
  useLayoutEffect(() => {
    const read = () => {
      if (!el.current) return;
      m.current = { left: el.current.offsetLeft, width: el.current.offsetWidth };
      onMeasure(index, m.current);
    };
    read();
    const ro = new ResizeObserver(read);
    ro.observe(el.current as Element);
    return () => ro.disconnect();
  }, [index, onMeasure]);
  const d = useTransform(x, (xv) => (m.current.left + m.current.width / 2 + xv - view / 2) / view);
  const transform = useTransform(d, (v) => `perspective(1400px) scale(${1 - Math.min(0.1, Math.abs(v) * 0.12)}) rotateY(${clamp(-v * 10, -12, 12)}deg)`);
  const opacity = useTransform(d, (v) => 1 - Math.min(0.55, Math.abs(v) * 0.7));
  const numX = useTransform(d, (v) => -v * 160);
  const f = FEATURES[index];
  return (
    <motion.article ref={el} className={`ld-panel${live ? " ld-live" : ""}`} aria-label={f.name} style={{ transform, opacity }}>
      <motion.div className="ld-pnum ld-disp" aria-hidden="true" style={{ x: numX }}>
        {String(index + 1).padStart(2, "0")}
      </motion.div>
      <div className="ld-ptext">
        <small className="ld-mono">{f.name}</small>
        <h3 className="ld-disp">{f.title}</h3>
        <p>{f.body}</p>
      </div>
      {children}
    </motion.article>
  );
}

export function Features() {
  const section = useRef<HTMLElement>(null);
  const track = useRef<HTMLDivElement>(null);
  const mode = useMotionMode();
  const progress = useChapterProgress(section);
  const metrics = useRef<Metrics[]>([]);
  const [geom, setGeom] = useState({ view: 1280, dist: 0, len: 2000, px: [0] as number[] });
  const [cur, setCur] = useState(0);
  const [lives, setLives] = useState<boolean[]>(FEATURES.map((_, i) => i === 0));
  const n = FEATURES.length;

  const measure = useCallback((i: number, m: Metrics) => {
    metrics.current[i] = m;
  }, []);

  // how long the chapter is: the track's travel plus room to read each panel
  useEffect(() => {
    const size = () => {
      const t = track.current;
      if (!t) return;
      const view = window.innerWidth;
      const dist = Math.max(0, t.scrollWidth - view);
      const px = Array.from({ length: n }, (_, i) => {
        const m = metrics.current[i] ?? { left: 0, width: 0 };
        return clamp(view / 2 - (m.left + m.width / 2), -dist, 0);
      });
      const len = dist + window.innerHeight * (view < 760 ? 2.2 : 1.6);
      section.current?.style.setProperty("--ld-len", `${len}px`);
      setGeom({ view, dist, len, px });
    };
    size();
    const ro = new ResizeObserver(size);
    if (track.current) ro.observe(track.current);
    window.addEventListener("resize", size);
    void document.fonts?.ready.then(size);
    return () => (ro.disconnect(), window.removeEventListener("resize", size));
  }, [n, mode]);

  const phase = (v: number) => clamp((v * (geom.len - window.innerHeight) - window.innerHeight * 0.075) / Math.max(1, geom.len - window.innerHeight * 1.15));
  const x = useTransform(progress, (v) => {
    if (!mode) return 0;
    const p = phase(v);
    const fi = p * (n - 1);
    const f = Math.min(n - 2, Math.floor(fi));
    const t = smooth(seg(fi - f, 0.3, 0.7));
    return geom.px[f + 1] !== undefined ? lerp(geom.px[f], geom.px[f + 1], t) : -p * geom.dist;
  });
  const fill = useTransform(progress, (v) => (mode ? phase(v) : 0));
  const transform = useMotionTemplate`translate3d(${x}px, 0, 0)`;
  useMotionValueEvent(x, "change", (xv) => {
    let best = 0;
    let bd = 9;
    const next = FEATURES.map((_, i) => {
      const m = metrics.current[i];
      if (!m) return false;
      const d = Math.abs((m.left + m.width / 2 + xv - geom.view / 2) / geom.view);
      if (d < bd) {
        bd = d;
        best = i;
      }
      return d < 0.3;
    });
    setCur(best);
    setLives((old) => (old.every((v, i) => v === next[i]) ? old : next));
  });

  const go = (dir: number) => {
    const i = clamp(Math.round(cur + dir), 0, n - 1);
    if (!mode) {
      track.current?.children[i]?.scrollIntoView({ behavior: "smooth", inline: "center", block: "nearest" });
      setCur(i);
      return;
    }
    const top = (section.current?.getBoundingClientRect().top ?? 0) + window.scrollY;
    const start = top + window.innerHeight * 0.075;
    const span = geom.len - window.innerHeight * 1.15;
    window.scrollTo({ top: start + (span * i) / (n - 1), behavior: "smooth" });
  };

  const demos = [<TalkDemo key="t" live={lives[0]} />, <LogDemo key="l" />, <PatternDemo key="p" />, <CycleDemo key="c" />, <FitnessDemo key="f" />, <CareDemo key="a" />];
  return (
    <section ref={section} id="features" data-ch="features" data-beat="features" data-pose="0,0,7,0,1" data-pose-m="0,0,9,0,1" className="ld-ch ld-tall ld-feat" aria-labelledby="ld-h-features">
      <div className="ld-stage ld-hstage">
        <div className="ld-hhead ld-gut">
          <div>
            <p className="ld-kick ld-mono">Inside the app</p>
            <h2 id="ld-h-features" className="ld-disp">Six things it does for you.</h2>
          </div>
          <div className="ld-hnav">
            <button type="button" className="ld-ib" aria-label="Previous feature" onClick={() => go(-1)} disabled={cur === 0}>
              <svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true"><path d="M15 5l-7 7 7 7" /></svg>
            </button>
            <button type="button" className="ld-ib" aria-label="Next feature" onClick={() => go(1)} disabled={cur === n - 1}>
              <svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true"><path d="M9 5l7 7-7 7" /></svg>
            </button>
          </div>
        </div>
        <motion.div ref={track} className="ld-htrack" style={mode ? { transform } : undefined}>
          {demos.map((demo, i) => (
            <FeaturePanel key={FEATURES[i].key} index={i} x={x} view={geom.view} live={lives[i]} onMeasure={measure}>
              {demo}
            </FeaturePanel>
          ))}
        </motion.div>
        <div className="ld-hbar ld-gut">
          <b>
            <motion.i style={{ scaleX: fill }} />
          </b>
          <span className="ld-mono">
            {String(cur + 1).padStart(2, "0")} / 06 · {FEATURES[cur].name}
          </span>
        </div>
      </div>
    </section>
  );
}
