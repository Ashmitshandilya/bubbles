"use client";

// Make or change one plan. Typed words are checked on the server before they are stored: a concern gets the safety answer and nothing is saved.
// For alcohol, the three short questions come first, and the doctor line shows before any quit date.

import { useEffect, useState, type ReactNode } from "react";
import { ScanButton, ScanChip } from "../../components/scan/Controls";
import { ScanSheet } from "../../components/scan/Surfaces";
import { auditReady, blankForm, planBody, type AuditQuestion, type HabitOption, type Plan, type PlanForm, type QuitState, type Safety } from "../lib/quit";
import { useAuditCall, type useQuitCall } from "./useQuitCall";

type Call = ReturnType<typeof useQuitCall>;
const LINES = (m: string | undefined) => (m ?? "").split(/\r?\n/).map((l) => l.trim()).filter(Boolean).map((l) => l.replace(/^#+\s*/, "").replace(/^- /, "").replace(/\*\*/g, ""));

function Field({ label, hint, children }: { label: string; hint?: string; children: ReactNode }) {
  return (
    <label className="qt-field">
      <span>{label}</span>
      {children}
      {hint && <small>{hint}</small>}
    </label>
  );
}

export function PlanSheet({ open, habit, plan, suggested, questions, call, onClose, onState }: { open: boolean; habit: HabitOption | null; plan?: Plan; suggested: boolean; questions: AuditQuestion[]; call: Call; onClose: () => void; onState: (s: QuitState) => void }) {
  const [form, setForm] = useState<PlanForm | null>(null);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const [safety, setSafety] = useState<Safety | null>(null);
  const [doctor, setDoctor] = useState<{ doctorFirst: boolean; lines: string[] } | null>(null);
  const audit = useAuditCall();

  useEffect(() => {
    if (open && habit) {
      setForm(blankForm(habit, plan));
      setProblem(null);
      setSafety(null);
      setDoctor(null);
    }
  }, [open, habit, plan]);

  // ask the server what the three answers mean the moment they are all given: the doctor line shows before any quit date
  useEffect(() => {
    if (!form || habit?.id !== "alcohol" || !auditReady(form)) return;
    let live = true;
    void audit(form.answers, form.daily).then((a) => {
      if (live) setDoctor(a);
    });
    return () => {
      live = false;
    };
  }, [form, habit, audit]);

  if (!habit || !form) return <ScanSheet open={false} onClose={onClose} title="Plan">{null}</ScanSheet>;
  const set = (patch: Partial<PlanForm>) => setForm({ ...form, ...patch });
  const max = 5;

  async function save() {
    if (!habit || !form) return;
    setBusy(true);
    setProblem(null);
    setSafety(null);
    const res = await call(`/quit/plans/${habit.id}`, "PUT", planBody(habit.id, form));
    setBusy(false);
    if (res.kind === "state") {
      onState(res.state);
      onClose();
    } else if (res.kind === "safety") setSafety(res.safety);
    else setProblem(res.message);
  }

  return (
    <ScanSheet open={open} onClose={onClose} title={`${habit.label} plan`}>
      <form className="qt-form" data-private onSubmit={(e) => { e.preventDefault(); void save(); }}>
        {suggested && !plan && <p className="qt-sub">You told Bubbles you use tobacco, so it is first here. Nothing starts until you save.</p>}
        <fieldset className="qt-field">
          <legend>What do you want?</legend>
          <div className="qt-chips">{habit.goals.map((g) => <ScanChip key={g.id} pressed={form.goal === g.id} onClick={() => set({ goal: g.id })}>{g.label}</ScanChip>)}</div>
        </fieldset>
        {habit.id === "tobacco" && (
          <fieldset className="qt-field">
            <legend>Which kind?</legend>
            <div className="qt-chips">{habit.forms.map((f) => <ScanChip key={f.id} pressed={form.forms.includes(f.id)} onClick={() => set({ forms: form.forms.includes(f.id) ? form.forms.filter((x) => x !== f.id) : [...form.forms, f.id] })}>{f.label}</ScanChip>)}</div>
          </fieldset>
        )}
        {habit.id === "porn" && <Field label="In your own words" hint="For example: I want to watch less."><input className="qt-input" maxLength={140} value={form.goalText} onChange={(e) => set({ goalText: e.target.value })} /></Field>}
        {habit.id === "alcohol" && <AlcoholQuestions form={form} set={set} questions={questions} doctor={doctor} />}
        {habit.id === "alcohol" && form.goal === "cut_down" && <Field label="Units a week you are aiming for"><input className="qt-input" inputMode="decimal" value={form.unitsWeek} onChange={(e) => set({ unitsWeek: e.target.value })} /></Field>}
        {habit.id !== "porn" && <Field label="What you usually spend in a day, in rupees (optional)" hint="Used only to show money not spent, on days you check in on track."><input className="qt-input" inputMode="decimal" value={form.dailySpend} onChange={(e) => set({ dailySpend: e.target.value })} /></Field>}
        <fieldset className="qt-field">
          <legend>Your reasons</legend>
          {form.reasons.map((r, i) => (
            <input key={i} className="qt-input" maxLength={140} aria-label={`Reason ${i + 1}`} value={r} placeholder="Why this matters to you" onChange={(e) => set({ reasons: form.reasons.map((x, j) => (j === i ? e.target.value : x)) })} />
          ))}
          {form.reasons.length < max && <ScanButton variant="quiet" className="qt-mini" onClick={() => set({ reasons: [...form.reasons, ""] })}>Add a reason</ScanButton>}
        </fieldset>
        <fieldset className="qt-field">
          <legend>If, then (optional)</legend>
          {form.ifThen.map((p, i) => (
            <div key={i} className="qt-pair">
              <input className="qt-input" maxLength={140} aria-label={`If ${i + 1}`} placeholder="If I finish lunch" value={p.when} onChange={(e) => set({ ifThen: form.ifThen.map((x, j) => (j === i ? { ...x, when: e.target.value } : x)) })} />
              <input className="qt-input" maxLength={140} aria-label={`Then ${i + 1}`} placeholder="then I walk for five minutes" value={p.then} onChange={(e) => set({ ifThen: form.ifThen.map((x, j) => (j === i ? { ...x, then: e.target.value } : x)) })} />
            </div>
          ))}
          {form.ifThen.length < 3 && <ScanButton variant="quiet" className="qt-mini" onClick={() => set({ ifThen: [...form.ifThen, { when: "", then: "" }] })}>Add an if-then</ScanButton>}
        </fieldset>
        {problem && <p role="alert" className="qt-error">{problem}</p>}
        {safety && (
          <div role="alert" className="qt-alert">
            <h3>This was not saved</h3>
            {LINES(safety.message).map((l, i) => <p key={i}>{l}</p>)}
          </div>
        )}
        <ScanButton type="submit" disabled={busy}>{busy ? "Saving" : plan ? "Save the plan" : "Start this plan"}</ScanButton>
      </form>
    </ScanSheet>
  );
}

function AlcoholQuestions({ form, set, questions, doctor }: { form: PlanForm; set: (p: Partial<PlanForm>) => void; questions: AuditQuestion[]; doctor: { doctorFirst: boolean; lines: string[] } | null }) {
  return (
    <fieldset className="qt-field">
      <legend>Three short questions about alcohol</legend>
      {questions.map((q, i) => (
        <Field key={q.id} label={q.text}>
          <select className="qt-input" value={form.answers[i] ?? ""} onChange={(e) => set({ answers: form.answers.map((a, j) => (j === i ? (e.target.value === "" ? null : Number(e.target.value)) : a)) })}>
            <option value="">Choose one</option>
            {q.options.map((o, v) => <option key={o} value={v}>{o}</option>)}
          </select>
        </Field>
      ))}
      <label className="qt-check"><input type="checkbox" checked={form.daily} onChange={(e) => set({ daily: e.target.checked })} /><span>I drink every day</span></label>
      {doctor?.doctorFirst && <div role="note" className="qt-alert" data-level="soon">{doctor.lines.map((l) => <p key={l}>{l}</p>)}</div>}
    </fieldset>
  );
}
