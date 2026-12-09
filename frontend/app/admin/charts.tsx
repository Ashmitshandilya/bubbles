"use client";

// Small, readable charts for the admin console. Plain SVG, no library, no animation: each one scales to its container (readable at 390 px),
// says its unit and time range in a caption, and has the same numbers as a table for a screen reader. Colour is never the only signal.

import { barGeometry, dayLabel } from "./insights";
import { NONE, num, pct } from "./format";

const W = 320;
const H = 96;
const PAD = 6;

export type DayValue = { day: string; value: number; second?: number };

/** One bar per day. `second` (for example failures) is drawn as a darker cap on the same bar. */
export function DailyBars({ rows, unit, title, secondLabel }: { rows: DayValue[]; unit: string; title: string; secondLabel?: string }) {
  if (rows.length === 0) return <p className="m-0 rounded-2xl bg-blush px-4 py-5 text-body-sm text-muted">{NONE} for this time range.</p>;
  const max = Math.max(1, ...rows.map((r) => r.value));
  const slot = (W - PAD * 2) / rows.length;
  const bar = Math.max(2, Math.min(24, slot - 3));
  return (
    <figure className="m-0">
      <figcaption className="mb-2 text-body-sm text-ink-soft">{title}</figcaption>
      <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`${title}: ${rows.map((r) => `${dayLabel(r.day)} ${num(r.value)}`).join(", ")}`} className="block h-auto w-full">
        <line x1={PAD} x2={W - PAD} y1={H - PAD} y2={H - PAD} className="stroke-line-strong" strokeWidth={1} />
        {rows.map((r, i) => {
          const h = (r.value / max) * (H - PAD * 3);
          const x = PAD + i * slot + (slot - bar) / 2;
          const cap = r.second ? Math.min(h, (r.second / max) * (H - PAD * 3)) : 0;
          return (
            <g key={r.day}>
              <rect x={x} y={H - PAD - h} width={bar} height={Math.max(1, h)} rx={2} className="fill-bubbles-sky" />
              {cap > 0 && <rect x={x} y={H - PAD - h} width={bar} height={Math.max(2, cap)} rx={2} className="fill-bubbles-urgent" />}
            </g>
          );
        })}
      </svg>
      <div className="mt-1 flex justify-between text-body-sm tabular-nums text-muted">
        <span>{dayLabel(rows[0].day)}</span>
        <span>most in a day: {num(max)} {unit}</span>
        <span>{dayLabel(rows[rows.length - 1].day)}</span>
      </div>
      {secondLabel && rows.some((r) => r.second) && <p className="m-0 mt-1 text-body-sm text-muted"><span aria-hidden className="mr-1.5 inline-block h-2 w-2 rounded-full bg-bubbles-urgent" />Red part: {secondLabel}</p>}
      <table className="sr-only"><caption>{title}</caption><tbody>{rows.map((r) => <tr key={r.day}><th scope="row">{dayLabel(r.day)}</th><td>{num(r.value)} {unit}{r.second ? `, ${num(r.second)} ${secondLabel ?? ""}` : ""}</td></tr>)}</tbody></table>
    </figure>
  );
}

export type RatePoint = { day: string; rate: number | null; interval: number[] | null };

/** A rate over days with its interval as a band and a dashed limit line. The vertical scale is fixed (0 to the larger of 12% and the data) so it never exaggerates a small wobble. */
export function RateLine({ rows, limit, title }: { rows: RatePoint[]; limit: number; title: string }) {
  const points = rows.filter((r) => r.rate !== null && r.interval);
  if (points.length === 0) return <p className="m-0 rounded-2xl bg-blush px-4 py-5 text-body-sm text-muted">{NONE} for this time range.</p>;
  const top = Math.max(0.12, limit * 2, ...points.map((r) => (r.interval as number[])[1]));
  const x = (i: number) => PAD + (points.length === 1 ? (W - PAD * 2) / 2 : (i / (points.length - 1)) * (W - PAD * 2));
  const y = (v: number) => H - PAD - (v / top) * (H - PAD * 3);
  const line = points.map((r, i) => `${i ? "L" : "M"}${x(i).toFixed(1)} ${y(r.rate as number).toFixed(1)}`).join(" ");
  const band = [...points.map((r, i) => `${x(i).toFixed(1)} ${y((r.interval as number[])[1]).toFixed(1)}`), ...[...points].reverse().map((r, i) => `${x(points.length - 1 - i).toFixed(1)} ${y((r.interval as number[])[0]).toFixed(1)}`)].join(" L");
  return (
    <figure className="m-0">
      <figcaption className="mb-2 text-body-sm text-ink-soft">{title}</figcaption>
      <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`${title}: ${points.map((r) => `${dayLabel(r.day)} ${pct(r.rate)}`).join(", ")}. Limit ${pct(limit)}.`} className="block h-auto w-full">
        <line x1={PAD} x2={W - PAD} y1={H - PAD} y2={H - PAD} className="stroke-line-strong" strokeWidth={1} />
        <line x1={PAD} x2={W - PAD} y1={y(limit)} y2={y(limit)} className="stroke-bubbles-urgent" strokeWidth={1.5} strokeDasharray="5 4" />
        {points.length > 1 && <path d={`M${band}Z`} className="fill-bubbles-sky/20" />}
        <path d={line} fill="none" className="stroke-bubbles-sky-deep" strokeWidth={2} strokeLinejoin="round" />
        {points.map((r, i) => <circle key={r.day} cx={x(i)} cy={y(r.rate as number)} r={3.5} className={(r.rate as number) > limit ? "fill-bubbles-urgent" : "fill-bubbles-sky-deep"} />)}
      </svg>
      <div className="mt-1 flex justify-between text-body-sm tabular-nums text-muted">
        <span>{dayLabel(points[0].day)}</span>
        <span><span aria-hidden className="mr-1 inline-block h-0 w-4 border-t-2 border-dashed border-bubbles-urgent align-middle" />limit {pct(limit)}</span>
        <span>{dayLabel(points[points.length - 1].day)}</span>
      </div>
      <table className="sr-only"><caption>{title}</caption><tbody>{points.map((r) => <tr key={r.day}><th scope="row">{dayLabel(r.day)}</th><td>{pct(r.rate)}</td></tr>)}</tbody></table>
    </figure>
  );
}

/** A rate on a 0 to 100% track with its 95% interval as a whisker. The words beside it carry the same numbers. */
export function IntervalBar({ rate, interval, label }: { rate: number; interval: number[]; label: string }) {
  const g = barGeometry(rate, interval);
  return (
    <span role="img" aria-label={label} className="relative block h-3 w-full min-w-[6rem] rounded-full bg-blush">
      <span className="absolute top-1/2 h-1.5 -translate-y-1/2 rounded-full bg-bubbles-sky/45" style={{ left: `${g.from}%`, width: `${Math.max(1, g.to - g.from)}%` }} />
      <span className="absolute top-0 h-3 w-1 -translate-x-1/2 rounded-full bg-bubbles-sky-deep" style={{ left: `${g.marker}%` }} />
    </span>
  );
}
