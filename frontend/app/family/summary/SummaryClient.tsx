"use client";

// The doctor summary as a plain page: one column, in the chosen look on screen, black on white on paper, and a Print button (the browser's print dialog also saves a PDF).
// Everything on it was entered by the carer; it says "not a diagnosis" and shows a missing series as a gap.

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { ScanButton } from "../../../components/scan/Controls";
import { ScanRoot } from "../../../components/scan/Root";
import { useApi, useAuth } from "../../../components/Providers";
import { clock, readSummary, shortDate, type Summary } from "../../lib/family";
import "../family.css";

export function SummaryClient() {
  const router = useRouter();
  const { loading, session } = useAuth();
  useEffect(() => {
    if (!loading && !session) router.replace("/login");
  }, [loading, session, router]);
  return (
    <ScanRoot aurora={false}>
      <div className="fam-sheet">{loading || !session ? <p role="status">Opening the summary</p> : <Loaded />}</div>
    </ScanRoot>
  );
}

function Loaded() {
  const { fetchBubbles } = useApi();
  const params = useSearchParams();
  const person = params.get("person") ?? "";
  const days = Number(params.get("days")) === 90 ? 90 : 30;
  const [summary, setSummary] = useState<Summary | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    if (!person) return;   // no one chosen: nothing to ask for
    let live = true;
    (async () => {
      try {
        const res = await fetchBubbles(`/family/people/${encodeURIComponent(person)}/summary?days=${days}`);
        const next = res.ok ? readSummary(await res.json()) : null;
        if (!next) throw new Error("summary");
        if (live) setSummary(next);
      } catch {
        if (live) setFailed(true);
      }
    })();
    return () => {
      live = false;
    };
  }, [fetchBubbles, person, days]);

  if (!person) return <><Link href="/family" className="fam-back">&larr; Back</Link><p className="fam-gapline">Choose a person on the Caring for a parent page first.</p></>;
  if (failed) return <><Link href="/family" className="fam-back">&larr; Back</Link><p role="alert" className="fam-error">The summary could not be loaded. Please go back and try again.</p></>;
  if (!summary) return <p role="status">Opening the summary</p>;
  const p = summary.person;

  return (
    <article data-private>
      <div className="fam-bar">
        <Link href="/family" className="fam-back">&larr; Back</Link>
        <div className="fam-actions" style={{ margin: 0 }}>
          {days === 30 ? <Link className="sc-btn sc-btn--secondary" href={`/family/summary?person=${encodeURIComponent(person)}&days=90`}>Show 90 days</Link> : <Link className="sc-btn sc-btn--secondary" href={`/family/summary?person=${encodeURIComponent(person)}&days=30`}>Show 30 days</Link>}
          <ScanButton onClick={() => window.print()}>Print or save as PDF</ScanButton>
        </div>
      </div>

      <h1 className="sc-disp">Notes for {p.name}</h1>
      <p className="fam-sub">Last {summary.windowDays} days, {shortDate(summary.from)} to {shortDate(summary.to)}. Age {p.ageBand.replace("-", " to ")}. {p.sexLabel}.</p>
      {p.conditions.length > 0 && <p>Conditions the family has been told about: {p.conditions.map((c) => c.label).join(", ")}.</p>}
      {p.note && <p>{p.note}</p>}

      <h2>Readings</h2>
      {summary.readings.map((s) => (
        <section key={s.type}>
          <h3 style={{ margin: "1rem 0 0.2rem" }}>{s.label}</h3>
          {s.gap ? <p className="fam-gapline">{s.gap}</p> : (
            <>
              {s.trend.map((t) => <p key={t}>{t}</p>)}
              {s.flagged.length > 0 && <p className="fam-flag">Past the usual range on {s.flagged.length} {s.flagged.length === 1 ? "reading" : "readings"}: {s.flagged.map((f) => `${shortDate(f.date)} (${f.text})`).join("; ")}.</p>}
              <table>
                <thead><tr><th>Day</th><th>Time</th><th>Reading</th></tr></thead>
                <tbody>{s.readings.map((r, i) => <tr key={i}><td>{shortDate(r.date)}</td><td>{r.time ? clock(r.time) : ""}</td><td>{r.text}</td></tr>)}</tbody>
              </table>
            </>
          )}
        </section>
      ))}

      <h2>Medicines</h2>
      {summary.medicines.length === 0 ? <p className="fam-gapline">No medicines were added.</p> : (
        <table>
          <thead><tr><th>Medicine</th><th>Schedule</th><th>Given</th><th>Skipped</th><th>Not recorded</th></tr></thead>
          <tbody>{summary.medicines.map((m) => (
            <tr key={m.name}><td>{m.name}{m.doseLabel ? `, ${m.doseLabel}` : ""}</td><td>{m.schedule}</td><td>{m.given}</td><td>{m.skipped}{Object.keys(m.skipReasons).length ? ` (${Object.entries(m.skipReasons).map(([k, v]) => `${k.replace(/_/g, " ")} ${v}`).join(", ")})` : ""}</td><td>{m.notRecorded}</td></tr>
          ))}</tbody>
        </table>
      )}
      <p className="fam-sub">{summary.medicinesNote}</p>

      <h2>What was noticed</h2>
      {summary.symptoms.length === 0 ? <p className="fam-gapline">Nothing was noted in these {summary.windowDays} days. That is not the same as nothing happening.</p> : (
        <ul>{summary.symptoms.map((s) => <li key={s.label}>{s.label}: {s.times} {s.times === 1 ? "time" : "times"}, from {shortDate(s.first)} to {shortDate(s.last)}.</li>)}</ul>
      )}

      <h2>Visits</h2>
      {summary.visits.length === 0 ? <p className="fam-gapline">No visits were noted.</p> : (
        <ul>{summary.visits.map((v, i) => <li key={i}>{shortDate(v.date)}{v.who ? `, ${v.who}` : ""}{v.note ? `. ${v.note}` : ""}</li>)}</ul>
      )}

      <h2>Questions for the doctor</h2>
      {summary.questions.length === 0 ? <p className="fam-gapline">No questions were written down.</p> : <ol>{summary.questions.map((q) => <li key={q.id}>{q.text}</li>)}</ol>}

      <h2>About this page</h2>
      <p>{summary.note}</p>
    </article>
  );
}
