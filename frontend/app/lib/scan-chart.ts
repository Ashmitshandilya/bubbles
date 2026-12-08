// Geometry and words for ScanChart (plan 3.10). Pure: no DOM, so the rules about gaps and "your usual" are testable.
// A missing day is a break in the line with a dashed bridge, never a zero, a flat stretch or a smoothed guess.

export type ChartPoint = { label: string; value: number | null };
export type Usual = { low: number; high: number };
export type ChartBox = { width: number; height: number; padX: number; padY: number };

export type ChartGeometry = {
  xs: number[];
  /** y in pixels per point, null where the day has no data. */
  ys: (number | null)[];
  /** One path per run of consecutive days with data. A run of one day is a dot (see `dots`). */
  segments: string[];
  /** Dashed paths that cross a gap, from the last day before it to the first day after it. */
  bridges: string[];
  /** Single days with no neighbour on either side. */
  dots: { x: number; y: number }[];
  band: { y: number; height: number } | null;
};

const round = (n: number) => Math.round(n * 10) / 10;

/** The value range the chart shows: the data and the usual band, with a little air. Never starts a flat series at an edge. */
export function domain(points: ChartPoint[], usual: Usual | null): [number, number] {
  const values = points.flatMap((p) => (p.value === null ? [] : [p.value]));
  if (usual) values.push(usual.low, usual.high);
  if (values.length === 0) return [0, 1];
  let min = Math.min(...values);
  let max = Math.max(...values);
  if (min === max) {
    min -= 1;
    max += 1;
  }
  const air = (max - min) * 0.08;
  return [min - air, max + air];
}

export function buildChart(points: ChartPoint[], box: ChartBox, usual: Usual | null): ChartGeometry {
  const [lo, hi] = domain(points, usual);
  const w = box.width - box.padX * 2;
  const h = box.height - box.padY * 2;
  const x = (i: number) => round(box.padX + (points.length <= 1 ? w / 2 : (w * i) / (points.length - 1)));
  const y = (v: number) => round(box.padY + h - ((v - lo) / (hi - lo)) * h);

  const xs = points.map((_, i) => x(i));
  const ys = points.map((p) => (p.value === null ? null : y(p.value)));

  const segments: string[] = [];
  const bridges: string[] = [];
  const dots: { x: number; y: number }[] = [];
  let run: number[] = [];
  let lastIndex = -1;
  const flush = () => {
    if (run.length === 1) dots.push({ x: xs[run[0]], y: ys[run[0]] as number });
    else if (run.length > 1) segments.push(run.map((i, k) => `${k === 0 ? "M" : "L"}${xs[i]} ${ys[i]}`).join(" "));
    run = [];
  };
  points.forEach((p, i) => {
    if (p.value === null) {
      flush();
      return;
    }
    if (run.length === 0 && lastIndex >= 0 && lastIndex < i - 1) bridges.push(`M${xs[lastIndex]} ${ys[lastIndex]} L${xs[i]} ${ys[i]}`);
    run.push(i);
    lastIndex = i;
  });
  flush();

  const band = usual ? { y: y(usual.high), height: Math.max(1, round(y(usual.low) - y(usual.high))) } : null;
  return { xs, ys, segments, bridges, dots, band };
}

/** The point nearest to a pointer x (pixels in the chart's own coordinates). */
export function nearestIndex(px: number, xs: number[]): number {
  let best = 0;
  for (let i = 1; i < xs.length; i++) if (Math.abs(xs[i] - px) < Math.abs(xs[best] - px)) best = i;
  return best;
}

export function formatReading(value: number | null, unit: string): string {
  if (value === null) return "No data";
  const text = Number.isInteger(value) ? String(value) : value.toFixed(1);
  return unit ? `${text} ${unit}` : text;
}

/** A plain word beside a number: where it sits against the person's own usual, never against a population. */
export function againstUsual(value: number | null, usual: Usual | null): string {
  if (value === null) return "no data";
  if (!usual) return "no usual yet";
  if (value < usual.low) return "a bit lower than your usual";
  if (value > usual.high) return "a bit higher than your usual";
  return "within your usual";
}

/** The text twin of a chart, for screen readers and the list view. Names every gap. */
export function summarise(title: string, points: ChartPoint[], unit: string, usual: Usual | null): string {
  const known = points.filter((p) => p.value !== null);
  if (known.length === 0) return `${title}: no data in this period.`;
  const missing = points.length - known.length;
  const last = known[known.length - 1];
  const parts = [`${title}:`];
  if (usual) parts.push(`usual ${formatReading((usual.low + usual.high) / 2, unit)};`);
  parts.push(`latest ${formatReading(last.value, unit)} on ${last.label}`);
  parts.push(`(${againstUsual(last.value, usual)}).`);
  if (missing > 0) parts.push(`${missing} ${missing === 1 ? "day has" : "days have"} no data.`);
  return parts.join(" ");
}
