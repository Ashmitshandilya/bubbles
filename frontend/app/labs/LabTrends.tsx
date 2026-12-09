"use client";

// Each test's own results over time, with the range printed on each report as a faint band behind its point. A Night Scan line: no colour
// says good or bad, and the words never judge a result. A test with one result is a single dot. Shown on Labs and in Care.

import { useId, useRef, useState, type KeyboardEvent, type PointerEvent } from "react";
import { useBubblesQuery } from "../../components/hub/HubKit";
import "../../components/scan/scan.css";
import { type Catalog } from "./labParse";
import { pointText, seriesOf, seriesSummary, trendGeometry, withUnit, shortDate, type LabEntry, type LabSeries } from "./labTrend";
import "./reader.css";

const BOX = { width: 320, height: 120, padX: 12, padY: 12 };
const FIRST = 4;

function Trend({ series }: { series: LabSeries }) {
  const svg = useRef<SVGSVGElement>(null);
  const [active, setActive] = useState<number | null>(null);
  const geo = trendGeometry(series.points, BOX);
  const last = series.points.length - 1;
  const at = (e: PointerEvent<SVGSVGElement>) => {
    const rect = svg.current?.getBoundingClientRect();
    if (!rect || rect.width === 0) return;
    const px = ((e.clientX - rect.left) / rect.width) * BOX.width;
    setActive(geo.xs.reduce((best, x, i) => (Math.abs(x - px) < Math.abs(geo.xs[best] - px) ? i : best), 0));
  };
  const key = (e: KeyboardEvent) => {
    if (e.key !== "ArrowLeft" && e.key !== "ArrowRight") return;
    e.preventDefault();
    setActive((i) => Math.min(last, Math.max(0, (i ?? last) + (e.key === "ArrowRight" ? 1 : -1))));
  };
  const shown = series.points[active ?? last];
  const hasBand = geo.bands.length > 0;
  return (
    <figure className="lr-trend">
      <figcaption className="lr-trend-title">
        <span>{series.name}</span>
        <span className="lr-trend-unit">{series.unit || "no unit"}</span>
      </figcaption>
      <svg ref={svg} viewBox={`0 0 ${BOX.width} ${BOX.height}`} role="group" aria-label={seriesSummary(series)} tabIndex={0} onPointerMove={at} onPointerDown={at} onPointerLeave={() => setActive(null)} onKeyDown={key} onBlur={() => setActive(null)}>
        {geo.bands.map((b, i) => (
          <rect key={i} x={b.x} width={b.width} y={b.y} height={b.height} fill="var(--scan-accent)" opacity="0.16" />
        ))}
        <line x1={BOX.padX} x2={BOX.width - BOX.padX} y1={BOX.height - BOX.padY} y2={BOX.height - BOX.padY} stroke="var(--scan-line)" />
        {geo.path && <path d={geo.path} fill="none" stroke="var(--scan-accent)" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />}
        {series.points.map((p, i) => (
          <circle key={p.id} cx={geo.xs[i]} cy={geo.ys[i]} r={i === (active ?? last) ? 5 : 3.5} fill={i === (active ?? last) ? "var(--scan-bg)" : "var(--scan-accent)"} stroke="var(--scan-accent)" strokeWidth="2" />
        ))}
      </svg>
      <p className="lr-trend-read" aria-live="polite" data-private>
        <b>{shortDate(shown.date)}</b>: {withUnit(shown.value, series.unit)}
        {shown.printed ? `. Range printed on your report: ${shown.printed}` : ". No range was printed on this report."}
      </p>
      {hasBand && (
        <p className="lr-legend">
          <i aria-hidden="true" /> The shaded band is the range printed on your report each time.
        </p>
      )}
      {series.other > 0 && <p className="lr-legend">{series.other} {series.other === 1 ? "result is" : "results are"} in another unit and not drawn.</p>}
      <details>
        <summary className="lr-legend" style={{ cursor: "pointer", minHeight: 44, display: "flex", alignItems: "center" }}>See the numbers</summary>
        <ul className="lr-list" data-private>
          {[...series.points].reverse().map((p) => (
            <li key={p.id} className="lr-range" style={{ padding: "0.2rem 0" }}>{pointText(series, p)}</li>
          ))}
        </ul>
      </details>
    </figure>
  );
}

/** `entries` are the person's lab results (GET /health/labs); null while they load or failed. */
export function LabTrends({ entries }: { entries: readonly LabEntry[] | null }) {
  const [catalog] = useBubblesQuery<Catalog>("/labs/catalog");
  const [all, setAll] = useState(false);
  const id = useId();
  if (!entries || entries.length === 0 || catalog.status !== "ready") return null;
  const series = seriesOf(entries, catalog.data);
  if (series.length === 0) return null;
  const shown = all ? series : series.slice(0, FIRST);
  return (
    <div data-theme="scan-auto" className="sc-root lr-trends">
      <section aria-labelledby={id}>
        <h2 id={id}>Your results over time</h2>
        <p className="lr-note" style={{ marginTop: "0.25rem", marginBottom: "0.5rem" }}>One line for each test, from your own results. Bubbles shows the numbers and the range your lab printed; it does not say what they mean.</p>
        {shown.map((s) => (
          <Trend key={s.key} series={s} />
        ))}
        {series.length > FIRST && (
          <button type="button" className="sc-btn sc-btn--secondary" aria-expanded={all} onClick={() => setAll((v) => !v)}>
            {all ? "Show fewer tests" : `Show all ${series.length} tests`}
          </button>
        )}
      </section>
    </div>
  );
}

type EntriesResponse = { entries?: LabEntry[] };

/** The Labs page's own copy of the list (the tracker above it only asks for the last 30 days; a trend needs the whole record). */
export function LabTrendsLoader() {
  const [labs] = useBubblesQuery<EntriesResponse>("/health/labs?days=730");
  return <LabTrends entries={labs.status === "ready" ? (labs.data.entries ?? []) : null} />;
}
