"use client";

// Your last 30 days as a wheel or as rows: four lanes, one mark a day. A day with nothing is drawn as a dotted gap, never zero.
// Pick a day by touching it or with the slider, then open it to read, edit or remove its logs.

import { useMemo, useState } from "react";
import dynamic from "next/dynamic";
import { ErrorCard, Skeleton, useBubblesQuery } from "../../components/hub/HubKit";
import { trackerWithLocal, useLocalLogs } from "../lib/local-logs";
import { TODAY_PATH, readBundle } from "../dashboard/dashboard/bundle";
import { LANES, MONTH_DAYS, buildMonth, daySentence, laneText, longDay, monthSummary, type Month, type MonthDay } from "./month";

const DaySheet = dynamic(() => import("./DaySheet").then((m) => m.DaySheet), { ssr: false });

const DEGREES = 270 / MONTH_DAYS;   // the wheel runs three quarters round; the lane names stand in the last quarter
const RINGS = [132, 110, 88, 66];   // inner radius of each lane, outside first
const BAND = 18;

const point = (r: number, deg: number) => {
  const a = (deg * Math.PI) / 180;
  return `${(160 + r * Math.sin(a)).toFixed(2)} ${(160 - r * Math.cos(a)).toFixed(2)}`;
};
const sector = (r0: number, r1: number, a0: number, a1: number) =>
  `M${point(r1, a0)}A${r1} ${r1} 0 0 1 ${point(r1, a1)}L${point(r0, a1)}A${r0} ${r0} 0 0 0 ${point(r0, a0)}Z`;
/** A logged mark is never so small that it reads as empty. */
const share = (value: number, top: number) => Math.min(1, Math.max(0.18, value / top));

type ViewProps = { month: Month; picked: number; onPick: (i: number) => void };

function Wheel({ month, picked, onPick, onOpen }: ViewProps & { onOpen: () => void }) {
  const day = month.days[picked];
  // The marks only change with the logs, so sliding through the days redraws nothing but the outline.
  const marks = useMemo(() => month.days.map((d, i) => {
    const a0 = i * DEGREES + 0.7;
    const a1 = (i + 1) * DEGREES - 0.7;
    return LANES.map((lane, ring) => {
      const value = d.values[lane.id];
      const r = RINGS[ring];
      if (value === undefined) return null;
      if (value === null) {
        const [x, y] = point(r + BAND / 2, (a0 + a1) / 2).split(" ");
        return <circle key={`${d.key}-${lane.id}`} cx={x} cy={y} r="1.7" className="month-gap" />;
      }
      return (
        <g key={`${d.key}-${lane.id}`} className={`lane-${lane.id}`}>
          <path d={sector(r, r + BAND, a0, a1)} className="month-track" />
          <path d={sector(r, r + BAND * share(value, month.top[lane.id]), a0, a1)} className="month-fill" />
        </g>
      );
    });
  }), [month]);
  return (
    <svg viewBox="0 0 320 320" className="month-wheel" role="img" aria-label={monthSummary(month)}>
      {LANES.map((lane, ring) => (
        <text key={lane.id} x="150" y={160 - RINGS[ring] - BAND / 2 + 4} textAnchor="end" className="month-name">{lane.label}</text>
      ))}
      <g>{marks}</g>
      <path d={sector(62, 153, picked * DEGREES, (picked + 1) * DEGREES)} className="month-picked" />
      {month.days.map((d, i) => (
        <path key={d.key} d={sector(62, 154, i * DEGREES, (i + 1) * DEGREES)} fill="transparent" className="month-hit" onClick={() => onPick(i)} />
      ))}
      <g className="month-hub" onClick={onOpen}>
        <circle cx="160" cy="160" r="52" />
        <text x="160" y="155" textAnchor="middle" className="month-hub-day">{day.date.toLocaleDateString(undefined, { day: "numeric", month: "short" })}</text>
        <text x="160" y="175" textAnchor="middle" className="month-hub-sub">open</text>
      </g>
    </svg>
  );
}

function Rows({ month, picked, onPick }: ViewProps) {
  return (
    <div className="month-rows" role="group" aria-label={monthSummary(month)}>
      {LANES.map((lane) => (
        <div key={lane.id} className={`lane-${lane.id}`}>
          <p className="month-row-name"><strong>{lane.label}</strong> <span>{month.logged[lane.id]} of {MONTH_DAYS} days</span></p>
          <div className="month-row" aria-hidden="true">
            {month.days.map((d, i) => {
              const value = d.values[lane.id];
              return (
                <span key={d.key} className="month-cell" data-picked={i === picked || undefined} data-gap={value === null || undefined} onClick={() => onPick(i)}>
                  {typeof value === "number" && <span style={{ height: `${Math.round(share(value, month.top[lane.id]) * 100)}%` }} />}
                </span>
              );
            })}
          </div>
        </div>
      ))}
    </div>
  );
}

function Readout({ day }: { day: MonthDay }) {
  return (
    <ul className="month-readout">
      {LANES.map((lane) => {
        const value = day.values[lane.id];
        return (
          <li key={lane.id} className={`lane-${lane.id}`} data-gap={typeof value !== "number" || undefined}>
            <span>{lane.label}</span>
            <strong>{typeof value === "number" ? laneText(lane.id, value) : value === null ? "not logged" : "not shown"}</strong>
          </li>
        );
      })}
    </ul>
  );
}

export function MonthView() {
  const [query, reload] = useBubblesQuery<unknown>(TODAY_PATH);
  const [view, setView] = useState<"wheel" | "rows">("wheel");
  const [picked, setPicked] = useState(MONTH_DAYS - 1);
  const [open, setOpen] = useState(false);

  useLocalLogs();   // what was just logged or undone shows here at once, as on Today (30 days of four lanes: cheap to rebuild)
  const sent = query.status === "ready" ? readBundle(query.data).trackers : null;
  const month = sent ? buildMonth(Object.fromEntries(Object.entries(sent).map(([slug, t]) => [slug, t && trackerWithLocal(slug, t)])), new Date()) : null;

  if (query.status === "loading") return <Skeleton className="h-[420px] rounded-3xl" />;
  if (query.status === "error" || !month) return <ErrorCard title="Your month didn't load" message={query.status === "error" ? query.message : ""} onRetry={reload} />;
  const day = month.days[picked];
  const step = (by: number) => setPicked((i) => Math.min(MONTH_DAYS - 1, Math.max(0, i + by)));

  return (
    <section aria-labelledby="month-title" className="app-card month">
      <div className="month-head">
        <h2 id="month-title" className="m-0 font-display text-h3 text-ink">Your last 30 days</h2>
        <div className="month-switch" role="group" aria-label="How to draw it">
          {(["wheel", "rows"] as const).map((v) => (
            <button key={v} type="button" aria-pressed={view === v} onClick={() => setView(v)}>{v === "wheel" ? "Wheel" : "Rows"}</button>
          ))}
        </div>
      </div>

      <div className="month-pic" data-private>
        {view === "wheel"
          ? <Wheel month={month} picked={picked} onPick={setPicked} onOpen={() => setOpen(true)} />
          : <Rows month={month} picked={picked} onPick={setPicked} />}
      </div>

      <div className="month-scrub">
        <button type="button" aria-label="Day before" disabled={picked === 0} onClick={() => step(-1)}>‹</button>
        <input type="range" min={0} max={MONTH_DAYS - 1} value={picked} onChange={(e) => setPicked(Number(e.target.value))}
          aria-label="Day" aria-valuetext={`${longDay(day.date)}. ${daySentence(day)}`} />
        <button type="button" aria-label="Day after" disabled={picked === MONTH_DAYS - 1} onClick={() => step(1)}>›</button>
      </div>

      <div className="month-day" data-private>
        <h3 className="m-0 font-display text-h4 text-ink">{longDay(day.date)}</h3>
        <Readout day={day} />
        <button type="button" className="month-open" onClick={() => setOpen(true)}>Open this day</button>
      </div>
      {open && <DaySheet day={day.key} title={longDay(day.date)} onClose={() => setOpen(false)} />}
    </section>
  );
}
