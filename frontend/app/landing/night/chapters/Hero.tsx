"use client";

// Chapter 1: the headline is real HTML text, readable before any script. With motion on, the letters widen near a fine pointer
// (Anybody has a width axis), the words drift up as you scroll away, and an x-ray lens follows the pointer over the body.
import { useMotionValueEvent, useScroll } from "motion/react";
import { useEffect, useRef } from "react";
import { BodyScan } from "../../../../components/scan/Data";
import { AuthCta } from "../../AuthCta";
import { GuestLog } from "../../GuestLog";
import { stage } from "../engine/stage";
import { LEDE } from "../data";
import { clamp } from "../scroll";
import { useFrame, useMotionMode } from "./hooks";

const WORDS = ["Your", "body", "keeps", "receipts"];
const POSTER_ORGANS = [
  { id: "brain", label: "Brain", x: 100, y: 30, state: "data" as const },
  { id: "heart", label: "Heart", x: 112, y: 96, state: "data" as const },
  { id: "gut", label: "Gut", x: 100, y: 140, state: "data" as const },
];

export function Hero() {
  const section = useRef<HTMLElement>(null);
  const h1 = useRef<HTMLHeadingElement>(null);
  const motion = useMotionMode();
  const { scrollYProgress } = useScroll({ target: section, offset: ["start start", "end start"] });
  useMotionValueEvent(scrollYProgress, "change", (q) => h1.current?.style.setProperty("--q", clamp(q).toFixed(3)));

  const letters = useRef<{ el: HTMLElement; cx: number; cy: number; w: number; g: number }[]>([]);
  const measure = () => {
    const root = h1.current;
    if (!root) return;
    letters.current = Array.from(root.querySelectorAll<HTMLElement>("[data-l]")).map((el) => {
      const r = el.getBoundingClientRect();
      return { el, cx: r.left + r.width / 2, cy: r.top + r.height / 2 + window.scrollY, w: 62, g: 900 };
    });
  };
  useEffect(() => {
    if (!motion) return;
    const t = window.setTimeout(measure, 1400);
    window.addEventListener("resize", measure);
    void document.fonts?.ready.then(measure);
    return () => (window.clearTimeout(t), window.removeEventListener("resize", measure));
  }, [motion]);

  // the lens: under a fine pointer on the right half of the hero, drifting by itself on a touch screen
  const lens = useRef({ x: 0, y: 0 });
  const hit = useRef({ x: -1, y: -1, s: -1, over: false });
  useFrame((dt, now) => {
    const hero = stage.active === "hero";
    const p = stage.pointer;
    if (p.fine && hero && !stage.paused) {
      for (const l of window.scrollY < window.innerHeight ? letters.current : []) {
        const d = Math.hypot(p.x - l.cx, p.y + window.scrollY - l.cy);
        const f = clamp(1 - d / 260);
        l.w += (62 + f * 48 - l.w) * 0.15;
        l.g += (900 - f * 200 - l.g) * 0.15;
        l.el.style.fontVariationSettings = `'wdth' ${l.w.toFixed(1)}, 'wght' ${l.g.toFixed(0)}`;
      }
    }
    const k = Math.min(1, dt * 16);
    let want = 0;
    if (hero && stage.ready) {
      if (p.fine) {
        const h = hit.current;
        if (h.x !== p.x || h.y !== p.y || h.s !== window.scrollY) {
          h.x = p.x;
          h.y = p.y;
          h.s = window.scrollY;
          h.over = Boolean((document.elementFromPoint(p.x, p.y) as HTMLElement | null)?.closest("a, button, input, label, header"));
        }
        want = p.x > window.innerWidth * 0.5 && !h.over && window.innerWidth >= 760 ? 120 : 0;
        lens.current.x += (p.x - lens.current.x) * k;
        lens.current.y += (p.y - lens.current.y) * k;
      } else if (!stage.paused) {
        want = 95;
        lens.current.x = window.innerWidth * 0.5 + Math.sin(now / 1000 * 0.6) * window.innerWidth * 0.12;
        lens.current.y = window.innerHeight * 0.68 + Math.sin(now / 1000 * 0.9) * window.innerHeight * 0.12;
      }
    }
    stage.lens = { x: lens.current.x, y: lens.current.y, r: want };
  }, motion);

  return (
    <section ref={section} id="hero" data-ch="hero" data-beat="hero" data-pose="1.55,0,6.4,1,1" data-pose-m="0,3.7,12,.7,1" className="ld-ch ld-hero" aria-labelledby="ld-h-hero">
      <div className="ld-poster" aria-hidden="true">
        <BodyScan organs={POSTER_ORGANS} />
      </div>
      <div className="ld-hud ld-mono" aria-hidden="true">
        Subject <b>you</b>
        <br />
        Layers <b>skin · bone · 12 organs</b>
        <br />
        Mode <b>listening</b>
      </div>
      <h1 id="ld-h-hero" ref={h1} className="ld-disp ld-neon ld-h1">
        <span className="ld-sr">Your body keeps receipts.</span>
        <span aria-hidden="true">
          {WORDS.map((w, wi) => (
            <span key={w + wi} className="ld-w" style={{ ["--wi" as string]: wi }}>
              <span className={wi === WORDS.length - 1 ? "ld-flick" : undefined}>
                {[...w].map((ch, i) => (
                  <span key={i} className="ld-l" data-l style={{ ["--i" as string]: WORDS.slice(0, wi).join("").length + i }}>
                    {ch}
                  </span>
                ))}
                {wi === WORDS.length - 1 && <i className="ld-bdot" />}
              </span>
            </span>
          ))}
        </span>
      </h1>
      <p className="ld-lead">{LEDE}</p>
      <AuthCta variant="hero" kit="ld" how="#scan" />
      <GuestLog kit="ld" />
      <p className="ld-lens-hint ld-mono" aria-hidden="true">
        <i />
        Move over the body to look inside
      </p>
      <p className="ld-cue ld-mono" aria-hidden="true">
        Scroll<i />
      </p>
    </section>
  );
}
