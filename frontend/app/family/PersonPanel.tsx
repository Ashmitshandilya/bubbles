"use client";

// One person: what needs attention first, today's medicines, the latest readings (a missing one is a gap), their own trend, symptoms,
// medicines, visits and questions, and the doctor summary. All wording that matters (urgent copy, thresholds) comes from the server.

import { useState } from "react";
import Link from "next/link";
import { ScanButton, ScanChip, ScanLink } from "../../components/scan/Controls";
import { ScanChart } from "../../components/scan/Data";
import { Panel, ScanSheet } from "../../components/scan/Surfaces";
import { clock, entryRef, localToday, READING_LABEL, READING_TYPES, seriesFor, SERIES_UNIT, shortDate, splitReading, summaryPath, type Options, type PersonView, type ReadingType } from "../lib/family";
import { AttentionCard } from "./Attention";
import { MedicineSheet, PersonSheet, QuestionSheet, ReadingSheet, SkipSheet, SymptomSheet, VisitSheet } from "./Sheets";
import { useFamilyCall } from "./useFamilyCall";

type Props = { view: PersonView; options: Options; onView: (v: PersonView) => void; onRemoved: () => void };
type Sheet = null | "edit" | "reading" | "symptom" | "visit" | "question" | "medicine" | "skip" | "remove";

export function PersonPanel({ view, options, onView, onRemoved }: Props) {
  const call = useFamilyCall();
  const { person } = view;
  const [sheet, setSheet] = useState<Sheet>(null);
  const [start, setStart] = useState<ReadingType>("bp");
  const [chartType, setChartType] = useState<ReadingType>("bp");
  const [skipping, setSkipping] = useState<{ scheduleId: string; time: string; name: string } | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const close = () => setSheet(null);
  const saved = (v: PersonView | null) => v && onView(v);

  async function act(path: string, method: "POST" | "DELETE", body?: unknown) {
    setBusy(true);
    setProblem(null);
    const res = await call(path, method, body);
    setBusy(false);
    if (res.kind === "saved" && res.view) onView(res.view);
    else setProblem(res.kind === "problem" ? res.message : "That did not save. Nothing changed.");
  }

  async function removePerson() {
    setBusy(true);
    setProblem(null);
    const res = await call(`/family/people/${person.id}`, "DELETE");
    setBusy(false);
    if (res.kind === "problem") return setProblem(res.message);
    close();
    onRemoved();
  }

  const given = (scheduleId: string, time?: string) => act(`/family/people/${person.id}/doses`, "POST", { schedule_id: scheduleId, time, status: "given" });
  const today = localToday();
  const open = (s: Sheet, type?: ReadingType) => {
    if (type) setStart(type);
    setSheet(s);
  };

  return (
    <div className="fam">
      {problem && <p role="alert" className="fam-error">{problem}</p>}
      {view.attention.map((a, i) => <AttentionCard key={`${a.what}-${a.date}-${a.time}-${i}`} item={a} />)}

      <Panel label="Today's medicines">
        <h2 className="fam-h">Today&apos;s medicines</h2>
        {view.medicines.length === 0 ? (
          <>
            <p className="fam-gapline">No medicines added yet.</p>
            <div className="fam-actions"><ScanButton variant="secondary" onClick={() => open("medicine")}>Add a medicine</ScanButton></div>
          </>
        ) : (
          <>
            <ul className="fam-list">
              {view.doses.map((d) => (
                <li key={`${d.scheduleId}-${d.time}`} className="fam-row">
                  <div className="fam-row-main">
                    <b data-private>{d.name}{d.doseLabel ? `, ${d.doseLabel}` : ""}</b>
                    <p className="fam-sub">{clock(d.time)}</p>
                  </div>
                  {d.status === "taken" ? <span className="fam-done">Given</span> : d.status === "skipped" ? <span className="fam-sub">Skipped</span> : (
                    <div className="fam-row-actions">
                      <ScanButton className="fam-mini" disabled={busy} onClick={() => void given(d.scheduleId, d.time)}>Given</ScanButton>
                      <ScanButton variant="secondary" className="fam-mini" disabled={busy} onClick={() => { setSkipping({ scheduleId: d.scheduleId, time: d.time, name: d.name }); open("skip"); }}>Skip</ScanButton>
                    </div>
                  )}
                </li>
              ))}
              {view.asNeeded.map((m) => (
                <li key={m.scheduleId} className="fam-row">
                  <div className="fam-row-main">
                    <b data-private>{m.name}{m.doseLabel ? `, ${m.doseLabel}` : ""}</b>
                    <p className="fam-sub">Only when needed{m.takenToday ? `. Given ${m.takenToday} ${m.takenToday === 1 ? "time" : "times"} today.` : "."}</p>
                  </div>
                  <ScanButton variant="secondary" className="fam-mini" disabled={busy} onClick={() => void given(m.scheduleId)}>Given now</ScanButton>
                </li>
              ))}
              {view.doses.length === 0 && view.asNeeded.length === 0 && <li className="fam-gapline">Nothing is scheduled for today.</li>}
            </ul>
          </>
        )}
      </Panel>

      <Panel label="Readings" sweep={view.recent[0]?.id}>
        <div className="fam-row" style={{ borderBottom: 0, padding: 0 }}>
          <h2 className="fam-h">Readings</h2>
          <ScanButton onClick={() => open("reading")}>Add a reading</ScanButton>
        </div>
        <div className="fam-readouts">
          {READING_TYPES.map((t) => {
            const r = view.latest[t];
            const parts = r ? splitReading(r.text) : null;
            return (
              <div key={t} className="sc-readout" data-gap={r ? undefined : ""}>
                <p className="sc-label">{READING_LABEL[t]}</p>
                {r && parts ? (
                  <>
                    <p className="sc-readout-value sc-disp" data-private><span className="sc-mono">{parts.value}</span><span className="sc-readout-unit">{parts.unit}</span></p>
                    <p className="fam-when">{shortDate(r.date)}{r.time ? `, ${clock(r.time)}` : ""}{r.attention ? (r.attention.level === "urgent" ? ". Needs urgent care." : ". Worth a mention.") : ""}</p>
                  </>
                ) : (
                  <>
                    <p className="sc-readout-value sc-disp"><span className="sc-gap-ring" aria-hidden="true" /><span className="sc-readout-gap">No reading yet</span></p>
                    <ScanButton variant="quiet" className="fam-mini" onClick={() => open("reading", t)}>Add one</ScanButton>
                  </>
                )}
              </div>
            );
          })}
        </div>
        <div className="fam-chips" role="group" aria-label="Show a trend for" style={{ marginTop: "1.5rem" }}>
          {READING_TYPES.map((t) => <ScanChip key={t} pressed={chartType === t} onClick={() => setChartType(t)}>{READING_LABEL[t]}</ScanChip>)}
        </div>
        <div style={{ marginTop: "0.75rem" }} data-private>
          <ScanChart title={`${READING_LABEL[chartType]}, last 30 days`} points={seriesFor(chartType, view.recent, today)} unit={SERIES_UNIT[chartType]} signal={chartType === "bp" ? "move" : chartType === "sugar" ? "mood" : chartType === "weight" ? "water" : "cycle"} />
        </div>
        {view.recent.length > 0 && (
          <ul className="fam-list">
            {view.recent.slice(0, 6).map((r) => (
              <li key={`${r.date}-${r.id}`} className="fam-row">
                <div className="fam-row-main">
                  <b data-private>{r.text}</b>
                  <p className="fam-sub">{shortDate(r.date)}, {clock(r.time)}</p>
                </div>
                <ScanButton variant="quiet" className="fam-mini" disabled={busy} aria-label={`Remove: ${r.text}`} onClick={() => void act(`/family/people/${person.id}/entries/${entryRef(r)}`, "DELETE")}>Remove</ScanButton>
              </li>
            ))}
          </ul>
        )}
      </Panel>

      <Panel label="Symptoms">
        <div className="fam-row" style={{ borderBottom: 0, padding: 0 }}>
          <h2 className="fam-h">What you noticed</h2>
          <ScanButton variant="secondary" onClick={() => open("symptom")}>Add</ScanButton>
        </div>
        {view.symptoms.length === 0 ? <p className="fam-gapline">Nothing noted yet. That is not the same as nothing happening.</p> : (
          <ul className="fam-list">
            {view.symptoms.slice(0, 6).map((s) => (
              <li key={`${s.date}-${s.id}`} className="fam-row">
                <div className="fam-row-main">
                  <b data-private>{s.label}</b>
                  <p className="fam-sub">{shortDate(s.date)}{s.note ? `. ${s.note}` : ""}</p>
                </div>
                <ScanButton variant="quiet" className="fam-mini" disabled={busy} aria-label={`Remove: ${s.label}`} onClick={() => void act(`/family/people/${person.id}/entries/${entryRef(s)}`, "DELETE")}>Remove</ScanButton>
              </li>
            ))}
          </ul>
        )}
      </Panel>

      <Panel label="Medicines">
        <div className="fam-row" style={{ borderBottom: 0, padding: 0 }}>
          <h2 className="fam-h">Medicines</h2>
          <ScanButton variant="secondary" onClick={() => open("medicine")}>Add</ScanButton>
        </div>
        {view.medicines.length === 0 ? <p className="fam-gapline">No medicines added yet.</p> : (
          <ul className="fam-list">
            {view.medicines.map((m) => (
              <li key={m.id} className="fam-row">
                <div className="fam-row-main">
                  <b data-private>{m.name}{m.doseLabel ? `, ${m.doseLabel}` : ""}</b>
                  <p className="fam-sub">{m.describe}</p>
                </div>
                <ScanButton variant="quiet" className="fam-mini" disabled={busy} aria-label={`Remove ${m.name}`} onClick={() => void act(`/family/people/${person.id}/medicines/${m.id}`, "DELETE")}>Remove</ScanButton>
              </li>
            ))}
          </ul>
        )}
        <p className="fam-sub">Bubbles keeps what you enter. It never changes a dose or suggests a medicine.</p>
      </Panel>

      <Panel label="Visits and questions">
        <div className="fam-row" style={{ borderBottom: 0, padding: 0 }}>
          <h2 className="fam-h">Visits</h2>
          <ScanButton variant="secondary" onClick={() => open("visit")}>Add a visit</ScanButton>
        </div>
        {view.visits.length === 0 ? <p className="fam-gapline">No visits noted yet.</p> : (
          <ul className="fam-list">
            {view.visits.slice(0, 5).map((v) => (
              <li key={`${v.date}-${v.id}`} className="fam-row">
                <div className="fam-row-main">
                  <b data-private>{v.who ?? "A visit"}</b>
                  <p className="fam-sub" data-private>{shortDate(v.date)}{v.note ? `. ${v.note}` : ""}</p>
                </div>
                <ScanButton variant="quiet" className="fam-mini" disabled={busy} aria-label={`Remove the visit on ${shortDate(v.date)}`} onClick={() => void act(`/family/people/${person.id}/entries/${entryRef(v)}`, "DELETE")}>Remove</ScanButton>
              </li>
            ))}
          </ul>
        )}
        <div className="fam-row" style={{ borderBottom: 0, padding: "1.25rem 0 0" }}>
          <h2 className="fam-h">Questions for the next visit</h2>
          <ScanButton variant="secondary" onClick={() => open("question")}>Add a question</ScanButton>
        </div>
        {view.questions.length === 0 ? <p className="fam-gapline">No questions yet.</p> : (
          <ul className="fam-list">
            {view.questions.map((q) => (
              <li key={q.id} className="fam-row">
                <div className="fam-row-main"><b data-private>{q.text}</b></div>
                <ScanButton variant="quiet" className="fam-mini" disabled={busy} aria-label={`Remove the question: ${q.text}`} onClick={() => void act(`/family/people/${person.id}/questions/${q.id}`, "DELETE")}>Remove</ScanButton>
              </li>
            ))}
          </ul>
        )}
      </Panel>

      <Panel label="Doctor summary">
        <h2 className="fam-h">A summary for the doctor</h2>
        <p className="fam-sub">Readings with {person.name}&apos;s own trend, the medicines and how often they were given, what you noticed, visits and your questions. It is a page you can print or save as a PDF.</p>
        <div className="fam-actions">
          {options.summaryDays.map((d, i) => <ScanLink key={d} href={summaryPath(person.id, d)} variant={i === 0 ? "primary" : "secondary"}>Last {d} days</ScanLink>)}
        </div>
      </Panel>

      <Panel label="About this person">
        <h2 className="fam-h">About {person.name}</h2>
        <p className="fam-sub" data-private>{person.ageBand.replace("-", " to ")} · {person.sexLabel}{person.conditions.length ? ` · ${person.conditions.map((c) => c.label).join(", ")}` : ""}</p>
        {person.note && <p className="fam-sub" data-private>{person.note}</p>}
        <div className="fam-actions">
          <ScanButton variant="secondary" onClick={() => open("edit")}>Change details</ScanButton>
          <ScanButton variant="quiet" onClick={() => open("remove")}>Remove {person.name}</ScanButton>
        </div>
        <p className="fam-sub">Notes you keep here stay apart from your own. They are not used in your insights, your chat or by any outside AI.{" "}<Link href="/privacy-choices" style={{ color: "var(--scan-accent)" }}>Privacy choices</Link></p>
      </Panel>

      <PersonSheet open={sheet === "edit"} onClose={close} options={options} person={person} onSaved={saved} />
      <ReadingSheet open={sheet === "reading"} onClose={close} options={options} person={person} start={start} onSaved={saved} />
      <SymptomSheet open={sheet === "symptom"} onClose={close} options={options} person={person} onSaved={saved} />
      <VisitSheet open={sheet === "visit"} onClose={close} person={person} onSaved={saved} />
      <QuestionSheet open={sheet === "question"} onClose={close} person={person} onSaved={saved} />
      <MedicineSheet open={sheet === "medicine"} onClose={close} person={person} onSaved={saved} />
      <SkipSheet open={sheet === "skip"} onClose={close} options={options} person={person} dose={skipping} onSaved={saved} />
      <ScanSheet open={sheet === "remove"} onClose={close} title={`Remove ${person.name}?`}>
        <div className="fam-form">
          <p className="fam-sub" style={{ margin: 0 }}>This deletes everything about {person.name}: the details, readings, medicines, symptoms, visits, questions and any reminders. It cannot be undone.</p>
          {problem && <p role="alert" className="fam-error">{problem}</p>}
          <div className="fam-actions" style={{ marginTop: 0 }}>
            <ScanButton disabled={busy} onClick={() => void removePerson()}>{busy ? "Removing" : `Delete everything about ${person.name}`}</ScanButton>
            <ScanButton variant="secondary" onClick={close}>Keep</ScanButton>
          </div>
        </div>
      </ScanSheet>
    </div>
  );
}
