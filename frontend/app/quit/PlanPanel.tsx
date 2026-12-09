"use client";

// One plan: the ring (it only fills), today's tap, the urge helper, a month where a slip is a small mark, milestones that stay reached, and the person's own reasons.

import { motion, useReducedMotion } from "motion/react";
import { useEffect, useRef, useState } from "react";
import { ScanButton, ScanChip } from "../../components/scan/Controls";
import { Milestone } from "../../components/scan/Milestone";
import { useScan } from "../../components/scan/Root";
import { Panel, Readout } from "../../components/scan/Surfaces";
import { DURATION, EASE_SCAN } from "../lib/scan-motion";
import { dayLabel, gapWords, moneyWords, ringWords, unitsWords, type Plan, type QuitState, type Status } from "../lib/quit";
import { Helper } from "./Helper";
import type { useQuitCall } from "./useQuitCall";

type Call = ReturnType<typeof useQuitCall>;
const R = 52;
const CIRC = 2 * Math.PI * R;

/** A ring that only fills: days on track out of the days in the month. A slip takes nothing from it. */
function Ring({ value, words }: { value: number; words: string }) {
  const reduced = useReducedMotion();
  const { paused } = useScan();
  const still = reduced || paused;
  return (
    <figure className="qt-ring" aria-label={words}>
      <svg viewBox="0 0 120 120" width="132" height="132" aria-hidden="true">
        <circle cx="60" cy="60" r={R} fill="none" stroke="var(--scan-line-strong)" strokeWidth="8" />
        <motion.circle cx="60" cy="60" r={R} fill="none" stroke="var(--scan-accent)" strokeWidth="8" strokeLinecap="round" transform="rotate(-90 60 60)"
          strokeDasharray={CIRC} strokeDashoffset={0} initial={still ? false : { pathLength: 0 }} animate={{ pathLength: Math.max(0.001, value) }} transition={{ duration: DURATION.sweep, ease: EASE_SCAN }} />
      </svg>
      <figcaption>{words}</figcaption>
    </figure>
  );
}

const MONTHS_FIRST = (d: string) => new Date(`${d}T00:00:00`).getDay();

export function PlanPanel({ plan, state, call, onState, openUrge, openSlip, onEdit }: { plan: Plan; state: QuitState; call: Call; onState: (s: QuitState) => void; openUrge: boolean; openSlip: boolean; onEdit: () => void }) {
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const [helper, setHelper] = useState(openUrge);
  const [slip, setSlip] = useState<{ reply: string; next: string; ask: string } | null>(null);
  const [units, setUnits] = useState("");
  const asked = useRef(false);
  const p = plan.progress;
  const habit = state.options.habits.find((h) => h.id === plan.habit);

  useEffect(() => {
    if (openSlip && !asked.current) {
      asked.current = true;
      setSlip({ reply: "", next: "", ask: "What came just before it?" });   // from a Talk link: only the one-tap note, the kind words were already said in Talk
    }
  }, [openSlip]);

  async function tap(status: Status) {
    setBusy(true);
    setProblem(null);
    const count = plan.habit === "alcohol" && units.trim() !== "" ? Number(units) : undefined;
    const res = await call("/quit/checkin", "POST", { habit: plan.habit, status, ...(count !== undefined && Number.isFinite(count) ? { count } : {}) });
    setBusy(false);
    if (res.kind === "state") {
      onState(res.state);
      setSlip(res.slip);
    } else if (res.kind === "problem") setProblem(res.message);
  }

  async function note(trigger: string) {
    const res = await call("/quit/slip-note", "POST", { habit: plan.habit, trigger });
    if (res.kind === "state") onState(res.state);
    setSlip(null);
  }

  async function remove() {
    const res = await call(`/quit/plans/${plan.habit}`, "DELETE");
    if (res.kind === "state") onState(res.state);
  }

  const newest = p.milestones[p.milestones.length - 1];
  const celebrate = Boolean(newest && newest.date === state.today);
  const first = plan.calendar[0]?.date;
  const lead = first ? MONTHS_FIRST(first) : 0;
  const money = moneyWords(p.moneySaved);

  return (
    <div className="qt" data-private>
      {plan.notes.map((n) => <p key={n} className="qt-note" role="note">{n}</p>)}
      <Panel label="This month" sweep={p.monthOnTrack}>
        <div className="qt-top">
          <Ring value={p.ring} words={ringWords(p)} />
          <div className="qt-readouts">
            <Readout label="Longest run" value={p.longestRun} unit={p.longestRun === 1 ? "day" : "days"} note="Days in a row you checked in on track" />
            {money && <Readout label="Money not spent" value={p.moneySaved} unit="rupees" digits={0} note="From your own price, on days you checked in on track" />}
            {plan.habit === "alcohol" && <Readout label="This week" value={p.unitsWeek} unit="units" digits={1} gapText="No units logged" note={unitsWords(p)} />}
          </div>
        </div>
        {gapWords(p) && <p className="qt-gapline">{gapWords(p)}</p>}
        {plan.timeline && <p className="qt-sub">{plan.timeline}</p>}
        {plan.riskWindow && <p className="qt-sub">{plan.riskWindow}</p>}
      </Panel>

      <Panel label="Today">
        <h2 className="qt-h">Today</h2>
        <div className="qt-chips" role="group" aria-label="How is today going">
          {state.options.statuses.map((s) => (
            <ScanChip key={s.id} pressed={p.today === s.id} dot disabled={busy} onClick={() => void tap(s.id as Status)}>{s.label}</ScanChip>
          ))}
        </div>
        {plan.habit === "alcohol" && (
          <label className="qt-field" style={{ marginTop: "0.75rem" }}>
            <span>Units today (optional)</span>
            <input className="qt-input" inputMode="decimal" value={units} onChange={(e) => setUnits(e.target.value)} placeholder="One small 30 ml peg is about one unit" />
          </label>
        )}
        {problem && <p role="alert" className="qt-error">{problem}</p>}
        {slip && (
          <div role="status" className="qt-kindbox">
            {slip.reply && <p className="qt-do">{slip.reply}</p>}
            {slip.next && <p className="qt-sub">{slip.next}</p>}
            <p className="qt-sub">{slip.ask}</p>
            <div className="qt-chips">
              {state.options.triggers.map((t) => <ScanChip key={t.id} onClick={() => void note(t.id)}>{t.label}</ScanChip>)}
              <ScanButton variant="quiet" className="qt-mini" onClick={() => setSlip(null)}>Skip</ScanButton>
            </div>
          </div>
        )}
        <div className="qt-actions">
          <ScanButton onClick={() => setHelper(true)}>I have an urge right now</ScanButton>
        </div>
      </Panel>

      <Panel label="The month">
        <h2 className="qt-h">The month</h2>
        <ol className="qt-cal" aria-label="Your check-ins this month">
          {Array.from({ length: lead }, (_, i) => <li key={`b${i}`} aria-hidden="true" className="qt-blank" />)}
          {plan.calendar.map((d) => (
            <li key={d.date} className="qt-day" data-state={d.state ?? "gap"} aria-label={dayLabel(d)}>
              <span>{Number(d.date.slice(8))}</span>
              <i aria-hidden="true" />
            </li>
          ))}
        </ol>
        <p className="qt-sub">A filled dot is a day on track. A small ring is a slip. A dashed one is a day you did not check in.</p>
      </Panel>

      {p.milestones.length > 0 && (
        <Panel label="Reached">
          <h2 className="qt-h">Reached</h2>
          <Milestone kind="quit-milestone" celebrate={celebrate}>
            <ul className="qt-list">
              {p.milestones.map((m) => (
                <li key={m.days} className="qt-row"><div className="qt-row-main"><b>{m.word}</b>{m.fact && <p className="qt-sub">{m.fact}</p>}</div><span className="qt-when">{m.date}</span></li>
              ))}
            </ul>
          </Milestone>
          <p className="qt-sub">Reached stays reached, whatever happens next.</p>
        </Panel>
      )}

      <Panel label="Your plan">
        <h2 className="qt-h">Your plan</h2>
        <p className="qt-sub">{habit?.goals.find((g) => g.id === plan.goal)?.label ?? plan.goal}{plan.goalText ? `: ${plan.goalText}` : ""}</p>
        {plan.reasons.length > 0 && <><h3 className="qt-h3">Your reasons</h3><ul className="qt-bul">{plan.reasons.map((r) => <li key={r}>{r}</li>)}</ul></>}
        {plan.ifThen.length > 0 && <><h3 className="qt-h3">If, then</h3><ul className="qt-bul">{plan.ifThen.map((x) => <li key={x.when}>If {x.when}, then {x.then}.</li>)}</ul></>}
        <div className="qt-actions">
          <ScanButton variant="secondary" onClick={onEdit}>Change the plan</ScanButton>
          <ScanButton variant="quiet" onClick={() => void remove()}>Remove this plan</ScanButton>
        </div>
      </Panel>

      <Helper open={helper} onClose={() => setHelper(false)} plan={plan} state={state} call={call} onState={onState} />
    </div>
  );
}
