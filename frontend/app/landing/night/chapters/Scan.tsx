"use client";

// Chapter 4: the scan. The camera pulls back, a band sweeps down the body, each organ gets a callout that says what it reads, and then
// three close-ups (brain, heart, cycle). Callouts follow the real organ positions every frame. The still page is a list and three
// statements; the list is also the accessible twin of the callouts in every mode.
import { useMotionValueEvent } from "motion/react";
import { useEffect, useRef, useState } from "react";
import { CALLS, CLOSE_UPS, PINK_ORGANS } from "../data";
import { stage } from "../engine/stage";
import { spreadCallouts } from "../logic";
import { lerp, seg, smooth } from "../scroll";
import { useChapterProgress, useFrame, useMotionMode } from "./hooks";

const FOCUS = CLOSE_UPS.map((c) => c.key);
const LAYERS = ["Brain", "Heart", "Cycle"];

export function Scan() {
  const section = useRef<HTMLElement>(null);
  const progress = useChapterProgress(section);
  const mode = useMotionMode();
  const pct = useRef<HTMLElement>(null);
  const layer = useRef<HTMLSpanElement>(null);
  const intro = useRef<HTMLDivElement>(null);
  const statements = useRef<(HTMLDivElement | null)[]>([]);
  const lines = useRef<(SVGLineElement | null)[]>([]);
  const labels = useRef<(HTMLDivElement | null)[]>([]);
  const dots = useRef<(HTMLElement | null)[]>([]);
  const sizes = useRef<{ w: number; h: number }[]>([]);
  const p = useRef(0);
  /** callouts are on screen, so one more pass is needed to hide them */
  const shown = useRef(true);
  const [, force] = useState(0);

  useEffect(() => {
    const m = () => {
      sizes.current = labels.current.map((l) => ({ w: l?.offsetWidth ?? 0, h: l?.offsetHeight ?? 0 }));
      force((n) => n + 1);
    };
    m();
    void document.fonts?.ready.then(m);
    window.addEventListener("resize", m);
    return () => window.removeEventListener("resize", m);
  }, []);

  // camera, sweep and close-ups from the chapter's scroll progress
  useMotionValueEvent(progress, "change", (v) => {
    p.current = v;
    if (!mode || stage.active !== "scan") return;
    const narrow = stage.narrow;
    const sweep = seg(v, 0.06, 0.44);
    stage.scan = sweep > 0 && sweep < 1 ? lerp(1.34, -1.34, sweep) : -9;
    if (pct.current) pct.current.textContent = String(Math.round(sweep * 100)).padStart(2, "0") + "%";
    intro.current?.classList.toggle("ld-off", v > 0.08);
    const full = { bx: 0, cy: narrow ? 0.2 : 0, z: narrow ? 9.4 : 6.3 };
    let target = full;
    let show = -1;
    stage.focus = null;
    if (v > 0.5 && stage.api?.loaded()) {
      const cp = seg(v, 0.5, 1) * 2.999;
      const i = Math.floor(cp);
      const t = cp - i;
      const to = (k: string) => {
        const c = stage.api?.organ(k);
        return c ? { bx: -c.x + (narrow ? 0 : 0.42), cy: c.y - (narrow ? 0.22 : 0), z: c.z + (narrow ? 2.7 : 2.05) } : full;
      };
      const from = i === 0 ? full : to(FOCUS[i - 1]);
      const dest = to(FOCUS[i]);
      const tr = smooth(seg(t, 0, 0.42));
      target = { bx: lerp(from.bx, dest.bx, tr), cy: lerp(from.cy, dest.cy, tr), z: lerp(from.z, dest.z, tr) };
      show = tr > 0.5 ? i : i > 0 && tr < 0.22 ? i - 1 : -1;
      stage.focus = tr > 0.4 ? FOCUS[i] : null;
    }
    stage.pose = { ...target, alpha: 1, auto: false };
    statements.current.forEach((el, i) => el?.classList.toggle("ld-on", i === show));
    if (layer.current) layer.current.textContent = v < 0.5 ? "Skin, bone and 12 organs" : show >= 0 ? LAYERS[show] : "Moving";
  });

  // callouts: one per organ, on the side of the body it belongs to, never overlapping
  useFrame(() => {
    const api = stage.api;
    const active = stage.active === "scan" && api?.loaded();
    const narrow = stage.narrow;
    const W = window.innerWidth;
    if (!active && !shown.current) return;
    shown.current = Boolean(active);
    const pp = p.current;
    const items = CALLS.map(([organ, , , side], i) => {
      const at = active ? api?.project(organ) : null;
      return { i, organ, side, at, ly: at ? at.y - (narrow ? 6 : 10) : 0, on: Boolean(at) && pp < 0.48 && pp > 0.06 && stage.scan < (at?.wy ?? 0) };
    });
    spreadCallouts(items, narrow ? 34 : 46);
    for (const it of items) {
      const label = labels.current[it.i];
      const dot = dots.current[it.i];
      const line = lines.current[it.i];
      if (!label || !dot || !line) continue;
      if (!it.at) {
        label.classList.remove("ld-on");
        dot.classList.remove("ld-on");
        line.style.opacity = "0";
        continue;
      }
      const off = narrow ? 70 : 150;
      const lx = Math.min(W - 16, Math.max(16, it.at.x + it.side * off));
      const { w, h } = sizes.current[it.i] ?? { w: 0, h: 0 };
      dot.style.transform = `translate(${it.at.x}px,${it.at.y}px)`;
      label.style.transform = `translate(${it.side < 0 ? lx - w : lx}px,${it.ly - h / 2}px)`;
      label.classList.toggle("ld-on", it.on);
      dot.classList.toggle("ld-on", it.on);
      line.setAttribute("x1", String(it.at.x));
      line.setAttribute("y1", String(it.at.y));
      line.setAttribute("x2", String(it.side < 0 ? lx + 4 : lx - 4));
      line.setAttribute("y2", String(it.ly));
      line.style.opacity = it.on ? "0.7" : "0";
    }
  }, mode);

  return (
    <section ref={section} id="scan" data-ch="scan" data-beat="body" data-pose="0,0,6.3,1,0" data-pose-m="0,.2,9.4,1,0" className="ld-ch ld-tall ld-scan" aria-labelledby="ld-h-scan">
      <div className="ld-stage ld-gut">
        <div className="ld-shud ld-mono" aria-hidden="true">
          Reading your week
          <b ref={pct}>00%</b>
          <span ref={layer}>Skin, bone and 12 organs</span>
        </div>
        <div className="ld-calls" aria-hidden="true">
          <svg>
            {CALLS.map(([organ], i) => (
              <line key={organ} ref={(el) => void (lines.current[i] = el)} style={{ stroke: PINK_ORGANS.includes(organ) ? "var(--scan-pink)" : "var(--scan-accent)" }} />
            ))}
          </svg>
          {CALLS.map(([organ, name, what], i) => (
            <span key={organ}>
              <i ref={(el) => void (dots.current[i] = el)} className={`ld-cdot${PINK_ORGANS.includes(organ) ? " ld-pk" : ""}`} />
              <div ref={(el) => void (labels.current[i] = el)} className={`ld-co${PINK_ORGANS.includes(organ) ? " ld-pk" : ""}`}>
                <small>{name}</small>
                <span>{what}</span>
              </div>
            </span>
          ))}
        </div>
        <div ref={intro} className="ld-sintro">
          <p className="ld-kick ld-mono">How it reads you</p>
          <h2 id="ld-h-scan" className="ld-disp">Then it reads them together.</h2>
          <p className="ld-sub">Each thing you log belongs somewhere. Bubbles reads the whole picture, one layer at a time.</p>
        </div>
        <ul className="ld-slist" aria-label="What Bubbles reads">
          {CALLS.map(([organ, name, what]) => (
            <li key={organ}>
              <small className="ld-mono">{name}</small>
              {what}
            </li>
          ))}
        </ul>
        {CLOSE_UPS.map((c, i) => (
          <div key={c.key} ref={(el) => void (statements.current[i] = el)} className="ld-stm">
            <h3 className={`ld-disp${i < 2 ? " ld-neon" : ""}`}>
              {i === 2 ? (
                <>
                  Your cycle, next to <span className="ld-pk">your energy.</span>
                </>
              ) : (
                c.title
              )}
            </h3>
            <p className="ld-sub">{c.body}</p>
            <p className="ld-tie ld-mono">
              <i />
              {c.tie}
            </p>
          </div>
        ))}
      </div>
    </section>
  );
}
