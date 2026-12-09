// The 2D chain (plan 3.11): link positions laid along a hanging curve between two bubble edges, evenly spaced by arc length, alternating a full
// ring with an edge-on bar like a real chain. The kit's Constellation draws these as SVG with a steel gradient. Pure and tested.

export type Pt = { x: number; y: number };
export type Link2D = { x: number; y: number; /** degrees, along the chain */ angle: number; kind: "ring" | "bar" };

/** Sag of a hanging rope of length L between two points d apart (parabola, good for the slack used here). */
export function sagFor(d: number, slack: number): number {
  return Math.sqrt((3 * d * Math.max(0, d * (slack - 1))) / 8);
}

/** `n` link centres along the curve from a to b, evenly spaced by arc length. */
export function catenaryLinks(a: Pt, b: Pt, n: number, slack = 1.12): Link2D[] {
  const d = Math.hypot(b.x - a.x, b.y - a.y);
  const sag = sagFor(d, slack);
  const at = (u: number): Pt => ({ x: a.x + (b.x - a.x) * u, y: a.y + (b.y - a.y) * u + 4 * sag * u * (1 - u) });
  // arc-length table, then resample so links sit at equal distances along the curve
  const M = 64;
  const table: number[] = [0];
  let prev = at(0);
  for (let i = 1; i <= M; i += 1) {
    const p = at(i / M);
    table.push(table[i - 1] + Math.hypot(p.x - prev.x, p.y - prev.y));
    prev = p;
  }
  const total = table[M] || 1;
  const along = (s: number) => {
    let i = 1;
    while (i < M && table[i] < s) i += 1;
    const span = table[i] - table[i - 1] || 1;
    return at((i - 1 + (s - table[i - 1]) / span) / M);
  };
  const out: Link2D[] = [];
  for (let i = 0; i < n; i += 1) {
    const s = ((i + 0.5) / n) * total;
    const p = along(s);
    const ahead = along(Math.min(total, s + total / (n * 4)));
    const behind = along(Math.max(0, s - total / (n * 4)));
    out.push({ x: p.x, y: p.y, angle: (Math.atan2(ahead.y - behind.y, ahead.x - behind.x) * 180) / Math.PI, kind: i % 2 === 0 ? "ring" : "bar" });
  }
  return out;
}

/** How many links fit between two edges for a given link pitch (never fewer than five). */
export function linkCount2D(a: Pt, b: Pt, pitch: number, slack = 1.12): number {
  return Math.max(5, Math.round((Math.hypot(b.x - a.x, b.y - a.y) * slack) / pitch));
}
