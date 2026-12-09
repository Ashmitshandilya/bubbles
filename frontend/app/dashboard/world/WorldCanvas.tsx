"use client";

// The canvas of the home world and the loop that drives it. Loaded after the page's first paint, so Today's text and list never wait for WebGL.
// It watches its own frame times and steps down (full, lite, about 30 fps, then gives the page back to the list). A lost graphics context does
// the same. The canvas is aria-hidden; the list in the page says everything the world shows.
import { useEffect, useRef } from "react";
import { FrameMonitor, canPromote, readStoredTier, shouldDrawWorld, writeStoredTier } from "../../landing/perf/tier";
import { stepDown, type Level } from "./worldMode";
import type { ChainSpec } from "../../../components/scan/world/chainState";
import type { WorldArea } from "./areas";
import type { WorldScene } from "./WorldScene";

type Props = {
  areas: WorldArea[];
  chains: ChainSpec[];
  /** false draws a calm core of light in place of the body (the setup says no body model) */
  withBody: boolean;
  tier: "lite" | "full";
  mobile: boolean;
  /** the place the camera is flying to, if any */
  focus: string | null;
  /** Pause motion or reduced motion: nothing drifts, the camera jumps */
  still: boolean;
  day: boolean;
  /** one element per place; the scene writes each one's position and size every frame */
  labels: React.RefObject<Map<string, HTMLElement>>;
  onChainMiddles: (list: { a: string; b: string; x: number; y: number }[]) => void;
  /** the world cannot run (or ran too slowly): show the list */
  onGiveUp: () => void;
  onReady: () => void;
};

const sessionStore = () => {
  try {
    return window.sessionStorage;
  } catch {
    return null;
  }
};

export default function WorldCanvas(props: Props) {
  const host = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const scene = useRef<WorldScene | null>(null);
  // what the running loop reads; kept in a ref so a new focus or new data never restarts the scene
  const live = useRef(props);
  live.current = props;

  // the scene itself: built once per mount
  useEffect(() => {
    const el = canvas.current;
    if (!el) return;
    let dead = false;
    const cleanup: (() => void)[] = [];
    void (async () => {
      try {
        const { WorldScene } = await import("./WorldScene");
        if (dead) return;
        const p = live.current;
        const s = new WorldScene(el, p.tier, p.mobile);
        scene.current = s;
        s.setDay(p.day);
        s.setPlaces(p.areas, p.chains);
        const lost = (e: Event) => {
          e.preventDefault();
          live.current.onGiveUp();
        };
        el.addEventListener("webglcontextlost", lost);
        cleanup.push(() => el.removeEventListener("webglcontextlost", lost));
        const ro = new ResizeObserver(() => {
          s.resize();
          s.setPlaces(live.current.areas, live.current.chains);
        });
        if (host.current) ro.observe(host.current);
        cleanup.push(() => ro.disconnect());

        let level: Level = p.tier;
        const monitor = new FrameMonitor({ mobile: p.mobile, promotable: canPromote({ mobile: p.mobile, deviceMemory: (navigator as Navigator & { deviceMemory?: number }).deviceMemory, hardwareConcurrency: navigator.hardwareConcurrency }) });
        let lastInput = performance.now();
        const touch = () => (lastInput = performance.now());
        window.addEventListener("pointermove", touch, { passive: true });
        window.addEventListener("keydown", touch);
        window.addEventListener("touchstart", touch, { passive: true });
        cleanup.push(() => {
          window.removeEventListener("pointermove", touch);
          window.removeEventListener("keydown", touch);
          window.removeEventListener("touchstart", touch);
        });
        const stored = readStoredTier(sessionStore());
        if (stored === "lite" && level === "full") level = "lite";

        let raf = 0;
        let last = performance.now();
        let frame = 0;
        let middleClock = 0;
        const tick = (now: number) => {
          const raw = now - last;
          last = now;
          const dt = Math.min(0.05, raw / 1000);
          monitor.push(raw);
          if (monitor.shouldDemote()) {
            level = stepDown(level);
            monitor.reset();
            if (level === "list") {
              writeStoredTier(sessionStore(), "static");
              live.current.onGiveUp();
              return;
            }
            if (level === "lite") {
              s.setTier("lite");
              writeStoredTier(sessionStore(), "lite");
            }
          }
          frame += 1;
          const q = live.current;
          const draw = shouldDrawWorld({ tier: level === "full" || level === "lite" ? level : "static", idleMs: now - lastInput, paused: q.still, frame });
          s.focus(q.focus);
          s.frame(dt, draw, !q.still, q.labels.current ?? new Map());
          middleClock += dt;
          if (middleClock > 0.12) {
            middleClock = 0;
            q.onChainMiddles(s.chainMiddles());
          }
          raf = requestAnimationFrame(tick);
        };
        raf = requestAnimationFrame(tick);
        cleanup.push(() => cancelAnimationFrame(raf));
        await s.showBody(p.withBody);
        if (!dead) live.current.onReady();
      } catch {
        // WebGL could not start or the model could not load: the list and the bubbles' labels are complete without it
        if (!dead) live.current.onGiveUp();
      }
    })();
    return () => {
      dead = true;
      cleanup.forEach((fn) => fn());
      scene.current?.dispose();
      scene.current = null;
    };
  }, []);

  // new data: rebuild the bubbles and chains in place (the camera and the body stay)
  const key = props.areas.map((a) => `${a.id}:${a.state}:${a.amount.toFixed(2)}`).join("|") + props.chains.map((c) => `${c.a}-${c.b}-${c.form}-${c.forged}`).join("|");
  useEffect(() => {
    scene.current?.setPlaces(live.current.areas, live.current.chains);
  }, [key]);
  useEffect(() => {
    scene.current?.setDay(props.day);
  }, [props.day]);

  return (
    <div ref={host} className="sc-wcanvas" aria-hidden="true">
      <canvas ref={canvas} />
    </div>
  );
}
