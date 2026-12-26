"use client";

// "Ask your days": each question opens a picture of the person's own logs, or goes to the page that already answers it.

import Link from "next/link";
import { useState, type ReactNode } from "react";
import { useExperience } from "../../components/Providers";
import { ErrorCard, Skeleton, useBubblesQuery } from "../../components/hub/HubKit";
import { readEntries } from "../lib/api-adapters";
import { formatHours } from "../lib/wellness-format";
import type { SleepOverview } from "../lib/wellness-types";
import { dayKey } from "../dashboard/dashboard/today";
import type { AssociationsResponse } from "./associations";
import { longDay, symptomDays } from "./month";

const NIGHTS = 30;

function SleepAnswer() {
  const [query, reload] = useBubblesQuery<SleepOverview>("/wellness/sleep/overview?days=30");
  if (query.status === "loading") return <Skeleton className="h-40 rounded-3xl" />;
  if (query.status === "error") return <ErrorCard title="Your nights didn't load" message={query.message} onRetry={reload} />;
  const { goal, average_hours: average, nights_logged: nights, series = [] } = query.data;
  const byDay = new Map(series.map((n) => [dayKey(n.date), n.hours]));
  const now = new Date();
  const hours = Array.from({ length: NIGHTS }, (_, i) => byDay.get(dayKey(new Date(now.getFullYear(), now.getMonth(), now.getDate() - (NIGHTS - 1 - i)))));
  const top = Math.max(goal.hours + 1, ...series.map((n) => n.hours));
  return (
    <>
      <p className="answer-line">
        {average == null ? "No nights logged in the last 30 days." : `${formatHours(average)} a night on average, against your goal of ${formatHours(goal.hours)}.`}
      </p>
      <div className="nights" role="img" aria-label={`Hours slept on each of the last ${NIGHTS} nights, ${nights} logged. The line is your goal.`} data-private>
        <span className="nights-goal" style={{ bottom: `${(goal.hours / top) * 100}%` }} />
        {hours.map((value, i) => (
          <span key={i} className="night" data-gap={value === undefined || undefined} data-short={value !== undefined && value < goal.hours ? true : undefined}>
            {value !== undefined && <span style={{ height: `${(value / top) * 100}%` }} />}
          </span>
        ))}
      </div>
      <p className="answer-note">{nights} of {NIGHTS} nights logged. A dot is a night with no log. <Link href="/sleep">Open sleep</Link></p>
    </>
  );
}

function SymptomAnswer() {
  const [query, reload] = useBubblesQuery<{ entries?: unknown }>("/health/symptoms?days=90");
  const [picked, setPicked] = useState("");
  if (query.status === "loading") return <Skeleton className="h-40 rounded-3xl" />;
  if (query.status === "error") return <ErrorCard title="Your symptoms didn't load" message={query.message} onRetry={reload} />;
  const days = symptomDays(readEntries<{ id: string; date: string; symptom?: string; severity?: number }>(query.data.entries), new Date());
  const logged = days.filter((d) => d.names.length);
  const chosen = logged.find((d) => d.key === picked);
  return (
    <>
      <p className="answer-line">{logged.length ? `Something was logged on ${logged.length} of the last 90 days.` : "No symptoms logged in the last 90 days."}</p>
      <div className="dots" data-private>
        {days.map((d) =>
          d.names.length ? (
            <button key={d.key} type="button" className="dot" aria-pressed={d.key === picked} aria-label={`${longDay(d.date)}: ${d.names.join(", ")}`}
              onClick={() => setPicked(d.key)}>
              <span style={{ transform: `scale(${0.5 + (d.severity ?? 3) / 20})` }} />
            </button>
          ) : <span key={d.key} className="dot" data-gap />,
        )}
      </div>
      {chosen && <p className="answer-line" data-private>{longDay(chosen.date)}: {chosen.names.join(", ")}{chosen.severity != null ? `, severity ${chosen.severity}` : ""}.</p>}
      <p className="answer-note">A bigger mark is a higher severity. Blank means none was logged, not that there was none. <Link href="/symptoms">Open symptoms</Link></p>
    </>
  );
}

const CHANGE: Record<string, string> = { new: "New", returned: "Back", stronger: "Stronger", reversed: "Turned round", faded: "Faded" };
type Notice = { kind: string; id: string; text: string };

export function Questions({ together }: { together: ReactNode }) {
  const { experience } = useExperience();
  const [links] = useBubblesQuery<AssociationsResponse & { notices?: Notice[] }>("/wellness/associations?days=90");
  const notices = links.status === "ready" ? links.data.notices ?? [] : [];
  const [asked, setAsked] = useState("");
  const hidden = new Set(experience?.hiddenSections ?? []);

  const open = [
    { id: "sleep", ask: "Am I sleeping enough?" },
    { id: "together", ask: "What moves together?" },
    ...(notices.length ? [{ id: "changed", ask: "What changed?" }] : []),
    { id: "symptoms", ask: "When do symptoms happen?" },
  ];
  const go = [
    { href: "/hydration", ask: "What am I drinking?", show: true },
    { href: "/mind", ask: "How has my year felt?", show: !hidden.has("mind") },
    { href: "/cycle", ask: "What changes across my cycle?", show: experience?.cycleVisible === true },
    { href: "/medications", ask: "Am I taking my medicines?", show: !hidden.has("care") },
    { href: "/profile/understanding", ask: "Is Bubbles right about me?", show: true },
  ].filter((q) => q.show);

  return (
    <section aria-labelledby="ask-title" className="flex flex-col gap-3">
      <h2 id="ask-title" className="m-0 font-display text-h3 text-ink">Ask your days</h2>
      <ul className="asks">
        {open.map((q) => (
          <li key={q.id}>
            <button type="button" className="ask" aria-expanded={asked === q.id} aria-controls="answer" onClick={() => setAsked((a) => (a === q.id ? "" : q.id))}>{q.ask}</button>
          </li>
        ))}
        {go.map((q) => <li key={q.href}><Link href={q.href} className="ask">{q.ask} <span aria-hidden="true">›</span></Link></li>)}
      </ul>
      <div id="answer" aria-live="polite">
        {asked && (
          <div key={asked} className="app-card answer">
            {asked === "sleep" && <SleepAnswer />}
            {asked === "together" && together}
            {asked === "symptoms" && <SymptomAnswer />}
            {asked === "changed" && (
              <ul className="changes">
                {notices.map((n) => <li key={`${n.kind}-${n.id}`}><strong>{CHANGE[n.kind] ?? "Changed"}</strong> {n.text}</li>)}
              </ul>
            )}
          </div>
        )}
      </div>
    </section>
  );
}
