// Small pure helpers for scroll-driven motion. Nothing here touches the DOM.

export const clamp = (v: number, a = 0, b = 1) => Math.min(b, Math.max(a, v));
/** Where `p` sits between `a` and `b`, 0 to 1. */
export const seg = (p: number, a: number, b: number) => clamp((p - a) / (b - a));
export const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
/** Smoothstep. */
export const smooth = (t: number) => t * t * (3 - 2 * t);

/** A small deterministic random generator, so scattered things land in the same place every visit. */
export function seeded(n: number): () => number {
  let s = n * 9301 + 49297;
  return () => (s = (s * 16807) % 2147483647) / 2147483647;
}

/** Exponential approach that is the same at any frame rate. */
export const damp = (current: number, target: number, rate: number, dt: number) => current + (target - current) * (1 - Math.exp(-rate * dt));

export type Pose = { bx: number; cy: number; z: number; alpha: number; auto: boolean };

/** `data-body="1.55,0,6.4,1,1"` (x of the body, camera height, camera distance, alpha, auto-turn). A phone may carry its own (`data-body-m`). */
export function parsePose(desktop: string | undefined, phone: string | undefined, narrow: boolean): Pose {
  const raw = ((narrow && phone) || desktop || "0,0,7,0,1").split(",").map(Number);
  const [bx = 0, cy = 0, z = 7, alpha = 0, auto = 1] = raw.map((n) => (Number.isFinite(n) ? n : 0));
  return { bx, cy, z, alpha, auto: auto === 1 };
}
