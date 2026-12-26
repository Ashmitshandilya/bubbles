// The physics of a steel chain (plan 3.11): a point per link joint, Verlet integration, and Jakobsen constraint relaxation so every
// link keeps its length. The two ends are fixed to clasp points that follow the bubbles. Pure and deterministic: the same fixed step
// gives the same chain, so it is tested in node. When nothing moves for half a second the chain sleeps (no work per frame).

export type Vec3 = { x: number; y: number; z: number };

export type ChainSim = {
  /** number of links; there are n + 1 joints */
  n: number;
  /** rest length of one link pitch */
  seg: number;
  /** joint positions, xyz packed */
  pts: Float64Array;
  prev: Float64Array;
  asleep: boolean;
  /** seconds the chain has been still */
  still: number;
  /** where the two clasps were on the last step, to notice a moving bubble */
  endA: Vec3;
  endB: Vec3;
};

const SLACK = 1.12;
export const STEP = 1 / 120;
const GRAVITY = -4.0;
const DAMPING = 0.982;
const PASSES = 20;
const STILL_SPEED = 0.0004;
const SLEEP_AFTER = 0.5;
const WAKE_DISTANCE = 0.0005;

const dist = (a: Vec3, b: Vec3) => Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);

/** A chain of `n` links between two clasp points, with 12% slack hanging in a natural curve. */
export function createChain(a: Vec3, b: Vec3, n: number, slack = SLACK): ChainSim {
  const seg = (dist(a, b) * slack) / n;
  const pts = new Float64Array((n + 1) * 3);
  const sag = Math.sqrt((3 * dist(a, b) * Math.max(0, dist(a, b) * (slack - 1))) / 8);
  for (let i = 0; i <= n; i += 1) {
    const u = i / n;
    pts[i * 3] = a.x + (b.x - a.x) * u;
    pts[i * 3 + 1] = a.y + (b.y - a.y) * u - 4 * sag * u * (1 - u);
    pts[i * 3 + 2] = a.z + (b.z - a.z) * u;
  }
  return { n, seg, pts, prev: pts.slice(), asleep: false, still: 0, endA: { ...a }, endB: { ...b } };
}

/** One fixed step. `t` only shapes the faint air drift. */
export function stepChain(c: ChainSim, a: Vec3, b: Vec3, dt: number, t: number, drift = true) {
  if (c.asleep) {
    if (dist(a, c.endA) < WAKE_DISTANCE && dist(b, c.endB) < WAKE_DISTANCE) return;
    c.asleep = false;
    c.still = 0;
  }
  const { pts, prev, n } = c;
  let fastest = 0;
  for (let i = 1; i < n; i += 1) {
    for (let k = 0; k < 3; k += 1) {
      const j = i * 3 + k;
      const p = pts[j];
      const v = (p - prev[j]) * DAMPING;
      prev[j] = p;
      pts[j] = p + v + (k === 1 ? GRAVITY * dt * dt : 0);
    }
    if (drift) pts[i * 3 + 2] += Math.sin(t * 0.6 + i * 0.3) * 0.12 * dt * dt;
  }
  pts.set([a.x, a.y, a.z], 0);
  pts.set([b.x, b.y, b.z], n * 3);
  for (let pass = 0; pass < PASSES; pass += 1) {
    for (let i = 0; i < n; i += 1) {
      const i0 = i * 3;
      const i1 = i0 + 3;
      const dx = pts[i1] - pts[i0];
      const dy = pts[i1 + 1] - pts[i0 + 1];
      const dz = pts[i1 + 2] - pts[i0 + 2];
      const len = Math.hypot(dx, dy, dz) || 1e-9;
      const diff = (len - c.seg) / len;
      const w1 = i === 0 ? 0 : 1;
      const w2 = i + 1 === n ? 0 : 1;
      const s = w1 + w2 || 1;
      pts[i0] += (dx * diff * w1) / s;
      pts[i0 + 1] += (dy * diff * w1) / s;
      pts[i0 + 2] += (dz * diff * w1) / s;
      pts[i1] -= (dx * diff * w2) / s;
      pts[i1 + 1] -= (dy * diff * w2) / s;
      pts[i1 + 2] -= (dz * diff * w2) / s;
    }
  }
  for (let j = 3; j < n * 3; j += 1) fastest = Math.max(fastest, Math.abs(pts[j] - prev[j]));
  c.endA = { ...a };
  c.endB = { ...b };
  c.still = fastest < STILL_SPEED ? c.still + dt : 0;
  if (c.still >= SLEEP_AFTER) c.asleep = true;
}

/** Runs the chain on a fixed clock for a frame's worth of time. The remainder is returned to carry to the next frame. */
export function advanceChain(c: ChainSim, a: Vec3, b: Vec3, frameDt: number, t: number, carry: number): number {
  let left = carry + Math.min(frameDt, 1 / 20);
  let clock = t;
  while (left >= STEP) {
    stepChain(c, a, b, STEP, clock);
    left -= STEP;
    clock += STEP;
  }
  return left;
}

/** Solve a chain into its resting curve at once (reduced motion, and the first frame). */
export function settleChain(c: ChainSim, a: Vec3, b: Vec3, steps = 240) {
  for (let i = 0; i < steps; i += 1) stepChain(c, a, b, STEP, 0, false);
}

/** The worst link length error as a fraction of the link length. */
export function worstLinkError(c: ChainSim): number {
  let worst = 0;
  for (let i = 0; i < c.n; i += 1) {
    const len = Math.hypot(c.pts[i * 3 + 3] - c.pts[i * 3], c.pts[i * 3 + 4] - c.pts[i * 3 + 1], c.pts[i * 3 + 5] - c.pts[i * 3 + 2]);
    worst = Math.max(worst, Math.abs(len - c.seg) / c.seg);
  }
  return worst;
}

/** How many links a chain between two bubble edges needs (never fewer than five). */
export function linkCount(gap: number, pitch: number): number {
  return Math.max(5, Math.round((gap * SLACK) / pitch));
}
