// The playground's small physics: lights that drift, bounce off the walls, can be thrown, and are tied in pairs by a soft thread.
// Pure functions over plain data, so they are tested without a canvas.

export type Orb = { x: number; y: number; vx: number; vy: number; r: number };
export type Bounds = { left: number; top: number; right: number; bottom: number };

/** Friction per second, the speed a resting light wanders at, and how hard a thread pulls. */
const DRAG = 0.9;
const WANDER = 14;
const PULL = 1.6;

/** Move every light on by `dt` seconds. `held` is the one under the finger: the finger places it, so physics leaves it alone. */
export function step(orbs: Orb[], links: readonly (readonly [number, number])[], bounds: Bounds, dt: number, t: number, held = -1) {
  for (const [a, b] of links) {
    const p = orbs[a];
    const q = orbs[b];
    const dx = q.x - p.x;
    const dy = q.y - p.y;
    const d = Math.hypot(dx, dy) || 1;
    const rest = (p.r + q.r) * 2.4;
    const f = ((d - rest) / d) * PULL * dt;
    if (a !== held) {
      p.vx += dx * f;
      p.vy += dy * f;
    }
    if (b !== held) {
      q.vx -= dx * f;
      q.vy -= dy * f;
    }
  }
  const keep = Math.pow(DRAG, dt * 4);
  orbs.forEach((o, i) => {
    if (i === held) return;
    o.vx = o.vx * keep + Math.sin(t * 0.5 + i * 2.1) * WANDER * dt;
    o.vy = o.vy * keep + Math.cos(t * 0.4 + i * 1.3) * WANDER * dt;
    o.x += o.vx * dt;
    o.y += o.vy * dt;
    if (o.x < bounds.left + o.r) {
      o.x = bounds.left + o.r;
      o.vx = Math.abs(o.vx) * 0.8;
    } else if (o.x > bounds.right - o.r) {
      o.x = bounds.right - o.r;
      o.vx = -Math.abs(o.vx) * 0.8;
    }
    if (o.y < bounds.top + o.r) {
      o.y = bounds.top + o.r;
      o.vy = Math.abs(o.vy) * 0.8;
    } else if (o.y > bounds.bottom - o.r) {
      o.y = bounds.bottom - o.r;
      o.vy = -Math.abs(o.vy) * 0.8;
    }
  });
  // two lights never sit on top of each other
  for (let i = 0; i < orbs.length; i += 1) {
    for (let j = i + 1; j < orbs.length; j += 1) {
      const p = orbs[i];
      const q = orbs[j];
      const dx = q.x - p.x;
      const dy = q.y - p.y;
      const d = Math.hypot(dx, dy) || 1;
      const over = p.r + q.r + 6 - d;
      if (over <= 0) continue;
      const push = (over / d) * 0.5;
      if (i !== held) {
        p.x -= dx * push;
        p.y -= dy * push;
      }
      if (j !== held) {
        q.x += dx * push;
        q.y += dy * push;
      }
    }
  }
}

/** The light under a point, the one drawn last first, or -1. */
export function hit(orbs: readonly Orb[], x: number, y: number): number {
  for (let i = orbs.length - 1; i >= 0; i -= 1) if (Math.hypot(orbs[i].x - x, orbs[i].y - y) <= orbs[i].r) return i;
  return -1;
}
