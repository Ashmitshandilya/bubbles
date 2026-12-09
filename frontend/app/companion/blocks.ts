/**
 * Rich reply blocks (Phase 5): small things under a reply that the SERVER builds from the database (backend/rich_blocks.py).
 * This reads them defensively: an unknown type, a link that leaves the app or a malformed chart is dropped, never drawn.
 * Old messages have none. No React here.
 */
type ChartPoint = { date: string; value: number | null };
type ChartBlock = { type: "chart"; series: string; label: string; unit: string; days: number; logged: number; points: ChartPoint[] };
type SaveBlock = { type: "save"; eventId: string; label: string };
type LinkBlock = { type: "link"; label: string; href: string };
type SureBlock = { type: "sure"; level: "low" | "some" | "good"; text: string };
export type ReplyBlock = ChartBlock | SaveBlock | LinkBlock | SureBlock;

const rec = (v: unknown): Record<string, unknown> => (v !== null && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : {});
const text = (v: unknown, max = 120): string | null => (typeof v === "string" && v.trim() ? v.trim().slice(0, max) : null);
/** Only a path inside the app: one slash, then letters, digits, dashes and slashes. */
export const isAppPath = (v: string) => /^\/[a-z0-9][a-z0-9/_-]*$/i.test(v);

function chart(b: Record<string, unknown>): ChartBlock | null {
  const label = text(b.label, 40);
  const unit = text(b.unit, 12) ?? "";
  if (!label || !Array.isArray(b.points)) return null;
  const points: ChartPoint[] = [];
  for (const p of b.points.slice(0, 14)) {
    const r = rec(p);
    const date = text(r.date, 10);
    if (!date || !/^\d{4}-\d{2}-\d{2}$/.test(date)) return null;
    points.push({ date, value: typeof r.value === "number" && Number.isFinite(r.value) ? r.value : null });
  }
  const logged = points.filter((p) => p.value !== null).length;
  if (logged < 3) return null; // fewer than three logged days is a gap, not a chart
  return { type: "chart", series: text(b.series, 20) ?? "", label, unit, days: points.length, logged, points };
}

export function parseBlocks(raw: unknown): ReplyBlock[] {
  if (!Array.isArray(raw)) return [];
  const out: ReplyBlock[] = [];
  for (const item of raw.slice(0, 4)) {
    const b = rec(item);
    if (b.type === "chart") {
      const c = chart(b);
      if (c) out.push(c);
    } else if (b.type === "save") {
      const eventId = text(b.event_id, 64);
      if (eventId) out.push({ type: "save", eventId, label: text(b.label, 80) ?? "this entry" });
    } else if (b.type === "link") {
      const label = text(b.label, 40);
      const href = text(b.href, 60);
      if (label && href && isAppPath(href)) out.push({ type: "link", label, href });
    } else if (b.type === "sure") {
      const line = text(b.text, 160);
      const level = b.level === "low" || b.level === "some" || b.level === "good" ? b.level : null;
      if (line && level) out.push({ type: "sure", level, text: line });
    }
  }
  return out;
}

/** The words a screen reader gets for a chart: the logged days and the range, with gaps said as gaps. */
export function chartSummary(c: ChartBlock): string {
  const values = c.points.flatMap((p) => (p.value === null ? [] : [p.value]));
  const lo = Math.min(...values);
  const hi = Math.max(...values);
  const gaps = c.points.length - values.length;
  return `${c.label}, last ${c.points.length} days: ${values.length} logged, from ${lo} to ${hi} ${c.unit}.${gaps ? ` ${gaps} ${gaps === 1 ? "day" : "days"} not logged.` : ""}`;
}

/** Points for a sparkline in a 100 x 40 box: a missing day breaks the line (segments), it is never drawn as zero. */
export function sparkSegments(c: ChartBlock, width = 100, height = 40, pad = 4): Array<Array<[number, number]>> {
  const values = c.points.flatMap((p) => (p.value === null ? [] : [p.value]));
  const lo = Math.min(...values);
  const hi = Math.max(...values);
  const span = hi - lo || 1;
  const step = c.points.length > 1 ? (width - pad * 2) / (c.points.length - 1) : 0;
  const segments: Array<Array<[number, number]> > = [];
  let current: Array<[number, number]> = [];
  c.points.forEach((p, i) => {
    if (p.value === null) {
      if (current.length) segments.push(current);
      current = [];
      return;
    }
    current.push([Math.round((pad + step * i) * 10) / 10, Math.round((height - pad - ((p.value - lo) / span) * (height - pad * 2)) * 10) / 10]);
  });
  if (current.length) segments.push(current);
  return segments;
}
