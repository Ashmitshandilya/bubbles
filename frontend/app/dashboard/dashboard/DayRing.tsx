"use client";

// Today's ring (Life OS remake): a ring of five arcs, one for each everyday log, filled when it is in today. The share in the middle, the
// day so far in words beside it, and one button for the log to do next. A gap is grey and named, never red; nothing counts down.
// The arcs only change colour and opacity, so a log redraws nothing but its own stroke.

import type { LogKind } from "../../lib/check-in";
import { Icon } from "./Icon";
import type { Ring } from "./dayring";

const SIZE = 132;
const STROKE = 12;
const R = (SIZE - STROKE) / 2;
const C = 2 * Math.PI * R;
const GAP = 7;   // length of the gap between arcs, along the ring

// Short, so the button stays one line on a 360 px phone in either look.
const ACTION: Record<LogKind, string> = { sleep: "Log sleep", hydration: "Add water", mood: "Log mood", activity: "Log movement", nutrition: "Log a meal" };

export function DayRing({ ring, onLog }: { ring: Ring; onLog: (kind: LogKind) => void }) {
  const n = ring.parts.length;
  const arc = C / n - GAP;
  const loading = ring.percent === null && ring.parts.some((p) => p.state === "loading");
  return (
    <section aria-labelledby="day-ring-title" className="app-card day-ring" data-loading={loading || undefined}>
      <h2 id="day-ring-title" className="sr-only">Today so far</h2>
      <div className="day-ring-dial">
        <svg viewBox={`0 0 ${SIZE} ${SIZE}`} width={SIZE} height={SIZE} aria-hidden="true" focusable="false">
          {ring.parts.map((part, i) => (
            <circle key={part.kind} className="day-ring-arc" data-state={part.state} cx={SIZE / 2} cy={SIZE / 2} r={R} fill="none" strokeWidth={STROKE} strokeLinecap="round"
              strokeDasharray={`${arc} ${C - arc}`} strokeDashoffset={-(i * (C / n)) + C / 4 - GAP / 2} />
          ))}
        </svg>
        <p className="day-ring-centre" data-private>
          <span className="day-ring-percent">{ring.percent === null ? "–" : `${ring.percent}%`}</span>
          <span className="day-ring-of">of today</span>
        </p>
      </div>
      <div className="day-ring-side">
        <p className="day-ring-count" data-private>{ring.total ? `${ring.done} of ${ring.total} logged` : "Today"}</p>
        <p className="day-ring-words" role="status" data-private>{ring.words}</p>
        <ul className="day-ring-keys" aria-label="Today's logs">
          {ring.parts.map((part) => (
            <li key={part.kind} data-state={part.state}>
              <span className="day-ring-dot" aria-hidden="true" />
              {part.label}
              <span className="sr-only">{part.state === "done" ? ": logged" : part.state === "open" ? ": not logged yet" : part.state === "unknown" ? ": couldn't be read" : ": reading"}</span>
            </li>
          ))}
        </ul>
        {ring.next && (
          <button type="button" className="day-ring-next bubbles-press" onClick={() => onLog(ring.next!)}>
            <Icon name={ring.next} size={18} />
            {ACTION[ring.next]}
          </button>
        )}
      </div>
    </section>
  );
}
