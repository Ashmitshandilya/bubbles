// The shared state between the page's chapters and the 3D scene: plain mutable data and a frame bus, with no React in the loop.
// Chapters write what they want (a pose for the body, a scan position, a lens), the scene reads it every frame. Nothing here renders.
import type { ChapterId } from "../data";
import type { Pose } from "../scroll";

export type StageApi = {
  /** where an organ is on screen: x, y in CSS pixels, its height in the world, and whether it is in front of the camera */
  project: (organ: string) => { x: number; y: number; wy: number } | null;
  /** where an organ is in the world (metres scaled to the scene) */
  organ: (organ: string) => { x: number; y: number; z: number } | null;
  loaded: () => boolean;
};

export type FrameFn = (dt: number, now: number) => void;

export const stage = {
  active: "hero" as ChapterId,
  pose: { bx: 0, cy: 0, z: 7, alpha: 0, auto: true } as Pose,
  /** the scan band height, or -9 for none */
  scan: -9,
  focus: null as string | null,
  /** the x-ray lens, in CSS pixels, with a radius of 0 when it is off */
  lens: { x: -999, y: -999, r: 0 },
  /** the pointer in CSS pixels, and whether it is a fine one (a mouse) */
  pointer: { x: -999, y: -999, fine: false },
  day: false,
  paused: false,
  narrow: false,
  /** true while the 3D scene is running (the page shows its poster until the body is ready) */
  ready: false,
  api: null as StageApi | null,
};

const hooks = new Set<FrameFn>();
/** Run `fn` every frame. Returns the unsubscribe. */
export function onFrame(fn: FrameFn): () => void {
  hooks.add(fn);
  return () => void hooks.delete(fn);
}

let raf = 0;
let last = 0;
const monitors = new Set<(ms: number) => void>();
export const onFrameTime = (fn: (ms: number) => void) => (monitors.add(fn), () => void monitors.delete(fn));

/** Start the one animation loop of the page. Returns the stop function. Frames longer than 50 ms are clamped. */
export function startLoop(): () => void {
  last = performance.now();
  const tick = (now: number) => {
    const raw = now - last;
    last = now;
    const dt = Math.min(0.05, raw / 1000);
    for (const fn of hooks) fn(dt, now);
    for (const m of monitors) m(raw);
    raf = requestAnimationFrame(tick);
  };
  raf = requestAnimationFrame(tick);
  return () => cancelAnimationFrame(raf);
}
