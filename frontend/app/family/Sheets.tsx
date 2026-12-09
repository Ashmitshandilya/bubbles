"use client";

// Every form of the screen, each in a ScanSheet. A form sends one request and shows what came back: the safety answer (the text was NOT saved),
// a plain problem, or nothing (saved, the sheet closes). Free text is checked on the server before it is stored.

import { useEffect, useState, type FormEvent, type ReactNode } from "react";
import { ScanButton, ScanChip } from "../../components/scan/Controls";
import { ScanSheet } from "../../components/scan/Surfaces";
import { blankReading, localToday, readingBody, readingProblem, READING_LABEL, READING_TYPES, safetyLines, type Options, type PersonCard, type PersonView, type ReadingForm, type ReadingType, type Safety } from "../lib/family";
import { useFamilyCall } from "./useFamilyCall";

type Done = (view: PersonView | null) => void;

function Field({ label, hint, children }: { label: string; hint?: string; children: ReactNode }) {
  return (
    <label className="fam-field">
      <span>{label}</span>
      {children}
      {hint && <small>{hint}</small>}
    </label>
  );
}

/** The safety answer, as plain text. Crisis wording is answered here and is not stored. */
function SafetyNote({ safety }: { safety: Safety }) {
  const lines = safetyLines(safety.message ?? safety.action);
  return (
    <div role="alert" className="fam-alert">
      <h3>This was not saved</h3>
      {lines.map((l, i) => (l.kind === "h" ? <p key={i} className="fam-do">{l.text}</p> : l.kind === "li" ? <p key={i} className="fam-why">{l.text}</p> : <p key={i} className="fam-why">{l.text}</p>))}
    </div>
  );
}

/** Shared by every form: send, then show the answer. `onSaved` runs only when the server saved it. */
function useSubmit(onSaved: Done, onClose: () => void) {
  const call = useFamilyCall();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [safety, setSafety] = useState<Safety | null>(null);
  const reset = () => {
    setError(null);
    setSafety(null);
  };
  async function submit(path: string, method: "POST" | "PUT", body: unknown) {
    setBusy(true);
    reset();
    const res = await call(path, method, body);
    setBusy(false);
    if (res.kind === "saved") {
      onSaved(res.view);
      onClose();
    } else if (res.kind === "safety") setSafety(res.safety);
    else setError(res.message);
  }
  return { busy, error, safety, submit, reset, setError };
}

function Foot({ busy, error, safety, label }: { busy: boolean; error: string | null; safety: Safety | null; label: string }) {
  return (
    <>
      {error && <p role="alert" className="fam-error">{error}</p>}
      {safety && <SafetyNote safety={safety} />}
      <ScanButton type="submit" disabled={busy}>{busy ? "Saving" : label}</ScanButton>
    </>
  );
}

// ---- a person ---------------------------------------------------------------------------------------------------------------------------

export function PersonSheet({ open, onClose, options, person, onSaved }: { open: boolean; onClose: () => void; options: Options; person?: PersonCard; onSaved: Done }) {
  const [name, setName] = useState("");
  const [band, setBand] = useState("");
  const [sex, setSex] = useState("");
  const [conditions, setConditions] = useState<string[]>([]);
  const [note, setNote] = useState("");
  const [attested, setAttested] = useState(false);
  const { busy, error, safety, submit, reset, setError } = useSubmit(onSaved, onClose);

  useEffect(() => {
    if (!open) return;
    setName(person?.name ?? "");
    setBand(person?.ageBand ?? "");
    setSex(person?.sex ?? "");
    setConditions(person?.conditions.map((c) => c.id) ?? []);
    setNote(person?.note ?? "");
    setAttested(false);
    reset();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- reset only when the sheet opens
  }, [open, person]);

  const toggle = (id: string) => setConditions((c) => (c.includes(id) ? c.filter((x) => x !== id) : [...c, id]));
  function onSubmit(e: FormEvent) {
    e.preventDefault();
    if (!name.trim()) return setError("Enter a name or a role, like Mum or Papa.");
    if (!band) return setError("Choose an age band. Bubbles keeps notes for adults only.");
    if (!sex) return setError("Choose one of the options for sex.");
    if (!person && !attested) return setError(`Please confirm that ${name.trim() || "this person"} knows you keep these notes and is fine with it.`);
    const body = { name: name.trim(), age_band: band, sex, conditions, note: note.trim() || null };
    if (person) void submit(`/family/people/${person.id}`, "PUT", body);
    else void submit("/family/people", "POST", { ...body, attested: true });
  }

  return (
    <ScanSheet open={open} onClose={onClose} title={person ? `Change ${person.name}` : "Add a person"}>
      <form className="fam-form" onSubmit={onSubmit} noValidate>
        <Field label="Name or role" hint="Like Mum, Papa or Nani. Up to 24 letters.">
          <input className="fam-input" value={name} onChange={(e) => setName(e.target.value)} maxLength={24} autoComplete="off" data-private />
        </Field>
        <div className="fam-pair">
          <Field label="Age band" hint="Adults only (18 and over).">
            <select className="fam-select" value={band} onChange={(e) => setBand(e.target.value)}>
              <option value="">Choose</option>
              {options.ageBands.map((b) => <option key={b} value={b}>{b.replace("-", " to ")}</option>)}
            </select>
          </Field>
          <Field label="Sex">
            <select className="fam-select" value={sex} onChange={(e) => setSex(e.target.value)}>
              <option value="">Choose</option>
              {options.sexes.map((s) => <option key={s.id} value={s.id}>{s.label}</option>)}
            </select>
          </Field>
        </div>
        <fieldset className="fam-field">
          <legend>What their doctor has already told the family (optional)</legend>
          <div className="fam-chips" role="group" aria-label="Conditions">
            {options.conditions.map((c) => <ScanChip key={c.id} pressed={conditions.includes(c.id)} dot onClick={() => toggle(c.id)}>{c.label}</ScanChip>)}
          </div>
        </fieldset>
        <Field label="A short note (optional)" hint="Not for emergencies. For chest pain, trouble breathing, fainting or a stroke sign, call 112.">
          <textarea className="fam-text" value={note} onChange={(e) => setNote(e.target.value)} maxLength={200} data-private />
        </Field>
        {!person && (
          <label className="fam-check">
            <input type="checkbox" checked={attested} onChange={(e) => setAttested(e.target.checked)} />
            <span>{name.trim() || "My parent"} knows I keep these notes and is fine with it.</span>
          </label>
        )}
        <Foot busy={busy} error={error} safety={safety} label={person ? "Save changes" : "Add this person"} />
      </form>
    </ScanSheet>
  );
}

// ---- a reading ----------------------------------------------------------------------------------------------------------------------------

export function ReadingSheet({ open, onClose, options, person, start, onSaved }: { open: boolean; onClose: () => void; options: Options; person: PersonCard; start: ReadingType; onSaved: Done }) {
  const [f, setF] = useState<ReadingForm>(() => blankReading(localToday()));
  const { busy, error, safety, submit, reset, setError } = useSubmit(onSaved, onClose);
  useEffect(() => {
    if (open) {
      setF({ ...blankReading(localToday()), type: start });
      reset();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- reset only when the sheet opens
  }, [open, start]);
  const set = (patch: Partial<ReadingForm>) => setF((x) => ({ ...x, ...patch }));
  const WHEN: Record<string, string> = { fasting: "Fasting", after_meal: "After a meal", random: "Any other time" };

  function onSubmit(e: FormEvent) {
    e.preventDefault();
    const problem = readingProblem(f);
    if (problem) return setError(problem);
    void submit(`/family/people/${person.id}/entries`, "POST", readingBody(f));
  }

  return (
    <ScanSheet open={open} onClose={onClose} title={`A reading for ${person.name}`}>
      <form className="fam-form" onSubmit={onSubmit} noValidate>
        <div className="fam-chips" role="group" aria-label="What was measured">
          {READING_TYPES.map((t) => <ScanChip key={t} pressed={f.type === t} onClick={() => { set({ type: t }); setError(null); }}>{READING_LABEL[t]}</ScanChip>)}
        </div>
        {f.type === "bp" && (
          <div className="fam-pair">
            <Field label="Top number" hint="mmHg"><input className="fam-input" inputMode="numeric" value={f.systolic} onChange={(e) => set({ systolic: e.target.value })} data-private /></Field>
            <Field label="Bottom number" hint="mmHg"><input className="fam-input" inputMode="numeric" value={f.diastolic} onChange={(e) => set({ diastolic: e.target.value })} data-private /></Field>
          </div>
        )}
        {f.type === "sugar" && (
          <>
            <div className="fam-pair">
              <Field label="Blood sugar"><input className="fam-input" inputMode="decimal" value={f.value} onChange={(e) => set({ value: e.target.value })} data-private /></Field>
              <Field label="Unit">
                <select className="fam-select" value={f.unit} onChange={(e) => set({ unit: e.target.value as ReadingForm["unit"] })}>
                  <option value="mg/dL">mg/dL</option>
                  <option value="mmol/L">mmol/L</option>
                </select>
              </Field>
            </div>
            <Field label="When was it taken?">
              <select className="fam-select" value={f.when} onChange={(e) => set({ when: e.target.value })}>
                {options.sugarWhen.map((w) => <option key={w} value={w}>{WHEN[w] ?? w}</option>)}
              </select>
            </Field>
          </>
        )}
        {f.type === "weight" && <Field label="Weight" hint="kilograms"><input className="fam-input" inputMode="decimal" value={f.kg} onChange={(e) => set({ kg: e.target.value })} data-private /></Field>}
        {f.type === "pulse" && <Field label="Pulse" hint="beats per minute"><input className="fam-input" inputMode="numeric" value={f.bpm} onChange={(e) => set({ bpm: e.target.value })} data-private /></Field>}
        <div className="fam-pair">
          <Field label="Day"><input className="fam-input" type="date" value={f.date} max={localToday()} onChange={(e) => set({ date: e.target.value })} /></Field>
          <Field label="Time" hint="Leave empty for now"><input className="fam-input" type="time" value={f.time} onChange={(e) => set({ time: e.target.value })} /></Field>
        </div>
        <Foot busy={busy} error={error} safety={safety} label="Save reading" />
      </form>
    </ScanSheet>
  );
}

// ---- a symptom, a visit, a question -------------------------------------------------------------------------------------------------------

export function SymptomSheet({ open, onClose, options, person, onSaved }: { open: boolean; onClose: () => void; options: Options; person: PersonCard; onSaved: Done }) {
  const [symptom, setSymptom] = useState("");
  const [note, setNote] = useState("");
  const { busy, error, safety, submit, reset, setError } = useSubmit(onSaved, onClose);
  useEffect(() => {
    if (open) {
      setSymptom("");
      setNote("");
      reset();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- reset only when the sheet opens
  }, [open]);
  function onSubmit(e: FormEvent) {
    e.preventDefault();
    if (!symptom) return setError("Choose what you noticed.");
    void submit(`/family/people/${person.id}/entries`, "POST", { type: "symptom", symptom, note: note.trim() || null, date: localToday() });
  }
  return (
    <ScanSheet open={open} onClose={onClose} title={`What you noticed in ${person.name}`}>
      <form className="fam-form" onSubmit={onSubmit} noValidate>
        <div className="fam-chips" role="group" aria-label="Symptoms">
          {options.symptoms.map((s) => <ScanChip key={s.id} pressed={symptom === s.id} dot onClick={() => setSymptom(s.id)}>{s.label}</ScanChip>)}
        </div>
        <Field label="A short note (optional)"><textarea className="fam-text" value={note} onChange={(e) => setNote(e.target.value)} maxLength={200} data-private /></Field>
        <Foot busy={busy} error={error} safety={safety} label="Save" />
      </form>
    </ScanSheet>
  );
}

export function VisitSheet({ open, onClose, person, onSaved }: { open: boolean; onClose: () => void; person: PersonCard; onSaved: Done }) {
  const [who, setWho] = useState("");
  const [note, setNote] = useState("");
  const [date, setDate] = useState(localToday());
  const { busy, error, safety, submit, reset, setError } = useSubmit(onSaved, onClose);
  useEffect(() => {
    if (open) {
      setWho("");
      setNote("");
      setDate(localToday());
      reset();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- reset only when the sheet opens
  }, [open]);
  function onSubmit(e: FormEvent) {
    e.preventDefault();
    if (!who.trim() && !note.trim()) return setError("Add who they saw or a short note.");
    void submit(`/family/people/${person.id}/entries`, "POST", { type: "visit", with: who.trim() || null, note: note.trim() || null, date });
  }
  return (
    <ScanSheet open={open} onClose={onClose} title={`A visit for ${person.name}`}>
      <form className="fam-form" onSubmit={onSubmit} noValidate>
        <Field label="Who they saw"><input className="fam-input" value={who} maxLength={80} onChange={(e) => setWho(e.target.value)} data-private /></Field>
        <Field label="Day"><input className="fam-input" type="date" value={date} max={localToday()} onChange={(e) => setDate(e.target.value)} /></Field>
        <Field label="What was said (optional)"><textarea className="fam-text" value={note} maxLength={400} onChange={(e) => setNote(e.target.value)} data-private /></Field>
        <Foot busy={busy} error={error} safety={safety} label="Save visit" />
      </form>
    </ScanSheet>
  );
}

export function QuestionSheet({ open, onClose, person, onSaved }: { open: boolean; onClose: () => void; person: PersonCard; onSaved: Done }) {
  const [text, setText] = useState("");
  const { busy, error, safety, submit, reset, setError } = useSubmit(onSaved, onClose);
  useEffect(() => {
    if (open) {
      setText("");
      reset();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- reset only when the sheet opens
  }, [open]);
  function onSubmit(e: FormEvent) {
    e.preventDefault();
    if (!text.trim()) return setError("Write the question first.");
    void submit(`/family/people/${person.id}/questions`, "POST", { text: text.trim() });
  }
  return (
    <ScanSheet open={open} onClose={onClose} title="A question for the next visit">
      <form className="fam-form" onSubmit={onSubmit} noValidate>
        <Field label={`What do you want to ask ${person.name}'s doctor?`}><textarea className="fam-text" value={text} maxLength={200} onChange={(e) => setText(e.target.value)} data-private /></Field>
        <Foot busy={busy} error={error} safety={safety} label="Save question" />
      </form>
    </ScanSheet>
  );
}

// ---- a medicine and a skipped dose -------------------------------------------------------------------------------------------------------------

export function MedicineSheet({ open, onClose, person, onSaved }: { open: boolean; onClose: () => void; person: PersonCard; onSaved: Done }) {
  const [name, setName] = useState("");
  const [dose, setDose] = useState("");
  const [asNeeded, setAsNeeded] = useState(false);
  const [times, setTimes] = useState<string[]>(["08:00"]);
  const { busy, error, safety, submit, reset, setError } = useSubmit(onSaved, onClose);
  useEffect(() => {
    if (open) {
      setName("");
      setDose("");
      setAsNeeded(false);
      setTimes(["08:00"]);
      reset();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- reset only when the sheet opens
  }, [open]);
  function onSubmit(e: FormEvent) {
    e.preventDefault();
    if (!name.trim()) return setError("Enter the name of the medicine.");
    const picked = times.filter(Boolean);
    if (!asNeeded && picked.length === 0) return setError("Add at least one time.");
    void submit(`/family/people/${person.id}/medicines`, "POST", { name: name.trim(), dose_label: dose.trim() || null, kind: asNeeded ? "as_needed" : "regular", times: asNeeded ? [] : picked });
  }
  return (
    <ScanSheet open={open} onClose={onClose} title={`A medicine for ${person.name}`}>
      <form className="fam-form" onSubmit={onSubmit} noValidate>
        <Field label="Medicine"><input className="fam-input" value={name} maxLength={120} onChange={(e) => setName(e.target.value)} data-private /></Field>
        <Field label="Dose, as written on the pack or by the doctor (optional)"><input className="fam-input" value={dose} maxLength={80} onChange={(e) => setDose(e.target.value)} data-private /></Field>
        <div className="fam-chips" role="group" aria-label="How often">
          <ScanChip pressed={!asNeeded} onClick={() => setAsNeeded(false)}>At set times</ScanChip>
          <ScanChip pressed={asNeeded} onClick={() => setAsNeeded(true)}>Only when needed</ScanChip>
        </div>
        {!asNeeded && (
          <fieldset className="fam-field">
            <legend>Times each day</legend>
            {times.map((t, i) => (
              <div key={i} className="fam-row-actions" style={{ marginBottom: 8 }}>
                <input className="fam-input" style={{ maxWidth: "12rem" }} type="time" value={t} aria-label={`Time ${i + 1}`} onChange={(e) => setTimes((all) => all.map((x, j) => (j === i ? e.target.value : x)))} />
                {times.length > 1 && <ScanButton type="button" variant="quiet" className="fam-mini" onClick={() => setTimes((all) => all.filter((_, j) => j !== i))}>Remove</ScanButton>}
              </div>
            ))}
            {times.length < 8 && <ScanButton type="button" variant="secondary" className="fam-mini" onClick={() => setTimes((all) => [...all, "20:00"])}>Add a time</ScanButton>}
          </fieldset>
        )}
        <p className="fam-sub">Bubbles keeps what you enter. It never changes a dose or suggests a medicine.</p>
        <Foot busy={busy} error={error} safety={safety} label="Save medicine" />
      </form>
    </ScanSheet>
  );
}

const REASON: Record<string, string> = {
  side_effects: "Side effects", ran_out: "Ran out", forgot: "Forgot", felt_unwell: "Felt unwell", advised_by_clinician: "The doctor said so", travelling: "Away from home", other: "Another reason",
};

export function SkipSheet({ open, onClose, options, person, dose, onSaved }: { open: boolean; onClose: () => void; options: Options; person: PersonCard; dose: { scheduleId: string; time: string; name: string } | null; onSaved: Done }) {
  const [reason, setReason] = useState("other");
  const { busy, error, submit, reset } = useSubmit(onSaved, onClose);
  useEffect(() => {
    if (open) {
      setReason("other");
      reset();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- reset only when the sheet opens
  }, [open]);
  return (
    <ScanSheet open={open} onClose={onClose} title={dose ? `Skipped: ${dose.name}` : "Skipped"}>
      <form className="fam-form" onSubmit={(e) => { e.preventDefault(); if (dose) void submit(`/family/people/${person.id}/doses`, "POST", { schedule_id: dose.scheduleId, time: dose.time, status: "skipped", reason }); }}>
        <div className="fam-chips" role="group" aria-label="Why it was skipped">
          {options.skipReasons.map((r) => <ScanChip key={r} pressed={reason === r} onClick={() => setReason(r)}>{REASON[r] ?? r}</ScanChip>)}
        </div>
        <p className="fam-sub">No judgement. If a medicine is causing problems, mention it to the doctor or pharmacist.</p>
        {error && <p role="alert" className="fam-error">{error}</p>}
        <ScanButton type="submit" disabled={busy || !dose}>{busy ? "Saving" : "Save"}</ScanButton>
      </form>
    </ScanSheet>
  );
}
