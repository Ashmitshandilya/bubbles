// Lab results over time, one line per test, with the range printed on each report as a faint band behind the point it came with.
// Pure. Nothing here calls a result normal, high or low: the band is the lab's own printed range, and a point outside it is drawn the
// same as any other point (no red, no green).

import { findRange, indexCatalog, normUnit, nameKey, readNumber, toUsual, type Catalog, type CatalogTest, type Index } from "./labParse";

export type LabEntry = { id?: string; date?: string; test_name?: unknown; value?: unknown; unit?: unknown; reference_range?: unknown };

export type LabPoint = { date: string; value: number; low: number | null; high: number | null; printed: string; id: string };
export type LabSeries = {
  key: string;
  name: string;
  group: string;
  unit: string;
  points: LabPoint[];
  /** Results in a unit that cannot be turned into this series' unit exactly; they are listed, not drawn. */
  other: number;
};

const num = (v: unknown): number | null => {
  if (typeof v === "number") return Number.isFinite(v) ? v : null;
  const text = String(v ?? "").trim();
  const read = /^[<>≤≥]/.test(text) ? null : readNumber(text);
  return read ? Number(read.value) : null;
};

/** value in `from` -> value in `to`, exactly, through the test's usual unit. null when either unit has no exact conversion. */
export function convertValue(test: CatalogTest, from: string, to: string, value: number): number | null {
  if (from === to) return value;
  const usual = toUsual(test, from, value);
  if (usual === null) return null;
  if (to === test.unit) return usual;
  const pair = test.convert[to];
  return pair ? (usual - pair[1]) / pair[0] : null;
}

function spell(unit: unknown, idx: Index): string {
  const raw = String(unit ?? "").trim();
  return raw ? (idx.units.get(normUnit(raw)) ?? raw) : "";
}

/** The printed range of a stored result as numbers: "13-17" is both ends, "<5.7" only the top, ">40" only the bottom. */
export function storedRange(text: unknown): { low: number | null; high: number | null; printed: string } {
  const range = findRange(String(text ?? ""));
  return range ? { low: range.low, high: range.high, printed: range.printed } : { low: null, high: null, printed: "" };
}

/** All results as one series per test, oldest first. A test is told by its catalog name when Bubbles knows it, else by its own name. */
export function seriesOf(entries: readonly LabEntry[], catalog: Catalog): LabSeries[] {
  const idx = indexCatalog(catalog);
  const groups = new Map<string, { test: CatalogTest | null; name: string; rows: { entry: LabEntry; value: number; unit: string }[] }>();
  for (const entry of entries) {
    const name = String(entry.test_name ?? "").trim();
    const value = num(entry.value);
    if (!name || value === null || !entry.date) continue;
    const test = idx.byKey.get(nameKey(name)) ?? null;
    const key = test ? test.id : `x:${nameKey(name) || name.toLowerCase()}`;
    const group = groups.get(key) ?? { test, name: test?.name ?? name, rows: [] };
    group.rows.push({ entry, value, unit: spell(entry.unit, idx) });
    groups.set(key, group);
  }
  const out: LabSeries[] = [];
  for (const [key, g] of groups) {
    const rows = [...g.rows].sort((a, b) => String(a.entry.date).localeCompare(String(b.entry.date)));
    const unit = rows[rows.length - 1].unit;
    const points: LabPoint[] = [];
    let other = 0;
    for (const r of rows) {
      const shown = r.unit === unit ? r.value : g.test ? convertValue(g.test, r.unit, unit, r.value) : null;
      if (shown === null) {
        other++;
        continue;
      }
      const range = storedRange(r.entry.reference_range);
      const bend = (n: number | null) => (n === null ? null : r.unit === unit ? n : g.test ? convertValue(g.test, r.unit, unit, n) : null);
      const [low, high] = [bend(range.low), bend(range.high)];
      points.push({ date: String(r.entry.date).slice(0, 10), value: shown, low, high, printed: range.printed, id: String(r.entry.id ?? `${key}-${r.entry.date}`) });
    }
    if (points.length) out.push({ key, name: g.name, group: g.test?.group ?? "Other tests", unit, points, other });
  }
  const order = new Map(catalog.tests.map((t, i) => [t.group, i] as const));
  return out.sort((a, b) => (order.get(a.group) ?? 999) - (order.get(b.group) ?? 999) || a.name.localeCompare(b.name));
}

export type TrendBox = { width: number; height: number; padX: number; padY: number };
export type TrendGeometry = {
  xs: number[];
  ys: number[];
  path: string;
  /** One soft band behind each point that carries a printed range with both ends, reaching halfway to its neighbours. */
  bands: { x: number; width: number; y: number; height: number }[];
};

const r1 = (n: number) => Math.round(n * 10) / 10;
const day = (s: string) => Date.parse(`${s}T00:00:00Z`) / 86_400_000;

export function trendGeometry(points: readonly LabPoint[], box: TrendBox): TrendGeometry {
  const values = points.flatMap((p) => [p.value, ...(p.low !== null && p.high !== null ? [p.low, p.high] : [])]);
  let [lo, hi] = [Math.min(...values), Math.max(...values)];
  if (lo === hi) [lo, hi] = [lo - 1, hi + 1];
  const air = (hi - lo) * 0.1;
  [lo, hi] = [lo - air, hi + air];
  const w = box.width - box.padX * 2;
  const h = box.height - box.padY * 2;
  const [first, last] = [day(points[0].date), day(points[points.length - 1].date)];
  const x = (d: string) => r1(box.padX + (last === first ? w / 2 : ((day(d) - first) / (last - first)) * w));
  const y = (v: number) => r1(box.padY + h - ((v - lo) / (hi - lo)) * h);
  const xs = points.map((p) => x(p.date));
  const ys = points.map((p) => y(p.value));
  const bands = points.flatMap((p, i) => {
    if (p.low === null || p.high === null) return [];
    const left = i === 0 ? box.padX : r1((xs[i - 1] + xs[i]) / 2);
    const right = i === points.length - 1 ? box.width - box.padX : r1((xs[i] + xs[i + 1]) / 2);
    return [{ x: left, width: Math.max(2, r1(right - left)), y: y(p.high), height: Math.max(1, r1(y(p.low) - y(p.high))) }];
  });
  return { xs, ys, path: points.length > 1 ? points.map((_, i) => `${i === 0 ? "M" : "L"}${xs[i]} ${ys[i]}`).join(" ") : "", bands };
}

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
export const shortDate = (iso: string) => `${Number(iso.slice(8, 10))} ${MONTHS[Number(iso.slice(5, 7)) - 1] ?? ""} ${iso.slice(0, 4)}`;

const fmt = (n: number) => (Number.isInteger(n) ? String(n) : String(Number(n.toFixed(3))));
export const withUnit = (value: number, unit: string) => (unit ? `${fmt(value)}${/^[/%°]/.test(unit) ? "" : " "}${unit}` : fmt(value));

/** What one point says, in words: the number, the day, and the range printed on that report when there was one. Never a verdict. */
export function pointText(series: LabSeries, p: LabPoint): string {
  const base = `${shortDate(p.date)}: ${withUnit(p.value, series.unit)}`;
  return p.printed ? `${base}. Range printed on your report: ${p.printed}` : `${base}. No range was printed on this report.`;
}

/** The text twin of a chart, for screen readers: every result, oldest first. */
export function seriesSummary(series: LabSeries): string {
  const n = series.points.length;
  const first = `${series.name}: ${n} ${n === 1 ? "result" : "results"}`;
  const latest = series.points[n - 1];
  return `${first}, latest ${withUnit(latest.value, series.unit)} on ${shortDate(latest.date)}.${series.other ? ` ${series.other} more in another unit, not drawn.` : ""}`;
}
