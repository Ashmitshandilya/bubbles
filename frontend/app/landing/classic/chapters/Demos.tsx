"use client";

// The six working demos in the feature slider. Each is real: type a sentence and it is read, drag across the chart, turn the ring, tap
// what is true today, tick a question. Sample data only, and every one says so where it matters (a gap is a gap, an estimate is an estimate).
import { useId, useRef, useState, type KeyboardEvent, type PointerEvent } from "react";
import { CARE_QUESTIONS, DAY_LABELS, FITNESS_REASONS, MOOD_SERIES, SLEEP_SERIES, TALK_DEMO } from "../data";
import { careCount, cyclePhase, cycleTone, fitness, parseLog, patternAt } from "../logic";
import { clamp } from "../scroll";

export function TalkDemo({ live }: { live: boolean }) {
  return (
    <div className={`ld-pdemo ld-talk${live ? " ld-live" : ""}`}>
      {TALK_DEMO.map((m, i) => (
        <div key={i} className={`ld-bub ${m.who === "me" ? "ld-me" : `ld-bot ld-s${i}`}`}>
          {m.text}
        </div>
      ))}
    </div>
  );
}

export function LogDemo() {
  const [text, setText] = useState("slept 7h, 2 glasses water, felt calm, slight headache");
  const [sent, setSent] = useState(text);
  const [round, setRound] = useState(0);
  const parsed = parseLog(sent);
  return (
    <div className="ld-pdemo">
      <form
        className="ld-field"
        onSubmit={(e) => {
          e.preventDefault();
          setSent(text);
          setRound((n) => n + 1);
        }}
      >
        <input value={text} onChange={(e) => setText(e.target.value)} aria-label="What happened today" />
        <button type="submit">Save</button>
      </form>
      <div className="ld-parsed" aria-live="polite" key={round}>
        {parsed.length ? (
          parsed.map((c, i) => (
            <span key={c.text} className={`ld-chip ${c.ask ? "ld-chip--s" : "ld-chip--c"}`} style={{ animationDelay: `${i * 90}ms` }}>
              {c.text} · {c.ask ? "we'll ask first" : "saved"}
            </span>
          ))
        ) : (
          <span className="ld-fine">Nothing clear to save. Bubbles would ask you about it.</span>
        )}
      </div>
      <p className="ld-fine">Try your own: hours of sleep, glasses of water, a mood, a symptom.</p>
    </div>
  );
}

const CH = { w: 360, h: 190, L: 8, R: 8, T: 12, B: 24 };

export function PatternDemo() {
  const [at, setAt] = useState<number | null>(null);
  const svg = useRef<SVGSVGElement>(null);
  const n = SLEEP_SERIES.length;
  const X = (i: number) => CH.L + (i * (CH.w - CH.L - CH.R)) / (n - 1);
  const ys = (v: number) => CH.T + (1 - (v - 5) / 3) * (CH.h - CH.T - CH.B);
  const ym = (v: number) => CH.T + (1 - (v - 4) / 5) * (CH.h - CH.T - CH.B);
  const path = (arr: (number | null)[], Y: (v: number) => number) => {
    let d = "";
    let pen = false;
    arr.forEach((v, i) => {
      if (v == null) {
        pen = false;
        return;
      }
      d += `${pen ? "L" : "M"}${X(i).toFixed(1)} ${Y(v).toFixed(1)}`;
      pen = true;
    });
    return d;
  };
  const move = (e: PointerEvent<SVGSVGElement>) => {
    const r = svg.current?.getBoundingClientRect();
    if (!r?.width) return;
    setAt(clamp(Math.round(((((e.clientX - r.left) / r.width) * CH.w) - CH.L) / ((CH.w - CH.L - CH.R) / (n - 1))), 0, n - 1));
  };
  const key = (e: KeyboardEvent) => {
    if (e.key !== "ArrowLeft" && e.key !== "ArrowRight") return;
    e.preventDefault();
    setAt((i) => clamp((i ?? n - 1) + (e.key === "ArrowRight" ? 1 : -1), 0, n - 1));
  };
  const i = at ?? n - 1;
  const v = patternAt(i);
  return (
    <div className="ld-pdemo">
      <div className="ld-ro">
        <b className="ld-mono">{v.sleep === null ? "No log" : `${v.sleep.toFixed(1)} h · ${v.mood}/10`}</b>
        <span>{v.sleep === null ? `${DAY_LABELS[i]} · a gap, not a zero` : `${DAY_LABELS[i]}${at === null ? " · drag across to look back" : ""}`}</span>
      </div>
      <svg
        ref={svg}
        viewBox={`0 0 ${CH.w} ${CH.h}`}
        className="ld-fig"
        role="group"
        aria-label="Sleep and mood over 14 days. Use the arrow keys to look at each day."
        tabIndex={0}
        data-cursor-label="Drag"
        onPointerMove={move}
        onPointerDown={move}
        onPointerLeave={() => setAt(null)}
        onKeyDown={key}
      >
        {[0, 1, 2].map((k) => (
          <line key={k} x1={CH.L} x2={CH.w - CH.R} y1={CH.T + (k * (CH.h - CH.T - CH.B)) / 2} y2={CH.T + (k * (CH.h - CH.T - CH.B)) / 2} stroke="var(--scan-line)" />
        ))}
        {SLEEP_SERIES.map((s, k) => s === null && <line key={k} x1={X(k)} x2={X(k)} y1={CH.T} y2={CH.h - CH.B} stroke="var(--scan-gap)" strokeDasharray="2 4" />)}
        <path d={path(SLEEP_SERIES, ys)} fill="none" stroke="var(--scan-accent)" strokeWidth="2.4" className="ld-glowline" />
        <path d={path(MOOD_SERIES, ym)} fill="none" stroke="var(--scan-pink)" strokeWidth="2" strokeDasharray="5 3" />
        <text x={CH.L} y={CH.h - 6}>25 Nov</text>
        <text x={CH.w - CH.R} y={CH.h - 6} textAnchor="end">Today</text>
        {at !== null && <line x1={X(at)} x2={X(at)} y1={CH.T} y2={CH.h - CH.B} stroke="var(--scan-ink)" opacity="0.5" />}
        {at !== null && v.sleep !== null && <circle cx={X(at)} cy={ys(v.sleep)} r="5" fill="var(--scan-bg)" stroke="var(--scan-accent)" strokeWidth="2" />}
        {at !== null && v.mood !== null && <circle cx={X(at)} cy={ym(v.mood)} r="5" fill="var(--scan-bg)" stroke="var(--scan-pink)" strokeWidth="2" />}
      </svg>
      <p className="ld-fine">
        <span className="ld-cy">Sleep</span> and <span className="ld-pk">mood (dashed)</span>. A dashed vertical line is a day with no log, a gap and not a zero.
      </p>
    </div>
  );
}

export function CycleDemo() {
  const [day, setDay] = useState(14);
  const box = useRef<HTMLDivElement>(null);
  const down = useRef(false);
  const set = (e: PointerEvent) => {
    const r = box.current?.getBoundingClientRect();
    if (!r) return;
    let a = Math.atan2(e.clientY - (r.top + r.height / 2), e.clientX - (r.left + r.width / 2)) + Math.PI / 2;
    if (a < 0) a += Math.PI * 2;
    setDay(clamp(Math.floor((a / (Math.PI * 2)) * 28) + 1, 1, 28));
  };
  const key = (e: KeyboardEvent) => {
    if (e.key === "ArrowRight" || e.key === "ArrowUp") setDay((d) => (d % 28) + 1);
    else if (e.key === "ArrowLeft" || e.key === "ArrowDown") setDay((d) => ((d + 26) % 28) + 1);
    else return;
    e.preventDefault();
  };
  const R = 84;
  const pt = (t: number) => [110 + Math.cos(t) * R, 110 + Math.sin(t) * R] as const;
  return (
    <div className="ld-pdemo">
      <div
        ref={box}
        className="ld-ring"
        role="slider"
        tabIndex={0}
        aria-label="Day of the cycle"
        aria-valuemin={1}
        aria-valuemax={28}
        aria-valuenow={day}
        aria-valuetext={`Day ${day}, ${cyclePhase(day)}`}
        data-cursor-label="Turn"
        onPointerDown={(e) => {
          down.current = true;
          e.currentTarget.setPointerCapture(e.pointerId);
          set(e);
        }}
        onPointerMove={(e) => down.current && set(e)}
        onPointerUp={() => (down.current = false)}
        onPointerCancel={() => (down.current = false)}
        onKeyDown={key}
      >
        <svg viewBox="0 0 220 220" aria-hidden="true">
          {Array.from({ length: 28 }, (_, i) => {
            const [x1, y1] = pt((i / 28) * Math.PI * 2 - Math.PI / 2);
            const [x2, y2] = pt(((i + 0.82) / 28) * Math.PI * 2 - Math.PI / 2);
            const tone = cycleTone(i);
            const cur = i === day - 1;
            return (
              <path
                key={i}
                d={`M${x1.toFixed(1)} ${y1.toFixed(1)}A${R} ${R} 0 0 1 ${x2.toFixed(1)} ${y2.toFixed(1)}`}
                fill="none"
                strokeLinecap="round"
                strokeWidth={cur ? 18 : 9}
                opacity={cur ? 1 : 0.75}
                stroke={tone === "period" ? "var(--scan-pink)" : tone === "window" ? "var(--scan-accent)" : "var(--scan-line-strong)"}
              />
            );
          })}
          <text x="110" y="108" textAnchor="middle" className="ld-ringday">{day}</text>
          <text x="110" y="132" textAnchor="middle" className="ld-ringsub">day of 28</text>
        </svg>
      </div>
      <p className="ld-ro ld-center">
        <span>
          Day {day} · {cyclePhase(day)}
        </span>
      </p>
    </div>
  );
}

export function FitnessDemo() {
  const [on, setOn] = useState<(keyof typeof FITNESS_REASONS)[]>([]);
  const toggle = (k: keyof typeof FITNESS_REASONS) => setOn((cur) => (cur.includes(k) ? cur.filter((x) => x !== k) : [...cur, k]));
  const f = fitness(on);
  const labels: Record<keyof typeof FITNESS_REASONS, string> = { sleep: "Slept under 6 h", sore: "Sore legs", big: "Big day yesterday" };
  return (
    <div className="ld-pdemo">
      <div className="ld-toggles">
        {(Object.keys(labels) as (keyof typeof FITNESS_REASONS)[]).map((k) => (
          <button key={k} type="button" aria-pressed={on.includes(k)} onClick={() => toggle(k)}>
            {labels[k]}
          </button>
        ))}
      </div>
      <p className="ld-words ld-disp ld-neon" key={f.words} aria-live="polite">
        {f.words}
      </p>
      <ul className="ld-reasons">
        {f.reasons.map((r) => (
          <li key={r}>{r}</li>
        ))}
      </ul>
    </div>
  );
}

export function CareDemo() {
  const id = useId();
  const [on, setOn] = useState(CARE_QUESTIONS.map((q) => q.on));
  return (
    <div className="ld-pdemo">
      <div className="ld-checks">
        {CARE_QUESTIONS.map((q, i) => (
          <label key={q.text} htmlFor={`${id}-${i}`}>
            <input id={`${id}-${i}`} type="checkbox" checked={on[i]} onChange={() => setOn((cur) => cur.map((v, j) => (j === i ? !v : v)))} />
            {q.text}
          </label>
        ))}
      </div>
      <p className="ld-gaprow">Last blood test: no record. That is a gap, not an all-clear.</p>
      <p className="ld-fine" aria-live="polite">
        {careCount(on.filter(Boolean).length)}
      </p>
    </div>
  );
}
