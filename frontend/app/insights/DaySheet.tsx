"use client";

// One day's logs, with the same Edit and Remove the tracker pages have.

import Link from "next/link";
import { Sheet } from "../../components/pearl";
import { useTracker, type Entry } from "../../components/tracking/data";
import { EntryActions } from "../../components/tracking/kit";
import { dayKey } from "../dashboard/dashboard/today";

const join = (parts: unknown[]) => parts.filter((p) => typeof p === "string" && p !== "").join(" · ");

const KINDS: { slug: string; title: string; href: string; line: (e: Entry) => string }[] = [
  { slug: "sleep", title: "Sleep", href: "/sleep?log=1", line: (e) => join([e.duration != null && `${e.duration} h`]) },
  { slug: "mood", title: "Mood", href: "/mood?log=1", line: (e) => join([e.mood != null && `${e.mood}/10`]) },
  { slug: "hydration", title: "Water", href: "/hydration?log=1", line: (e) => join([e.volume != null && `${e.volume} ml`, e.type]) },
  { slug: "activity", title: "Movement", href: "/activity?log=1", line: (e) => join([e.type, e.duration != null && `${e.duration} min`, e.steps != null && `${e.steps} steps`]) },
  { slug: "nutrition", title: "Food", href: "/nutrition?log=1", line: (e) => join([e.meal_type, e.description, e.calories != null && `${e.calories} kcal`]) },
  { slug: "symptoms", title: "Symptoms", href: "/symptoms?log=1", line: (e) => join([e.symptom, e.severity != null && `severity ${e.severity}`]) },
];

function Kind({ kind, day }: { kind: (typeof KINDS)[number]; day: string }) {
  const { entries, status, error, retry, remove, update } = useTracker(`/health/${kind.slug}`, 31);
  const mine = entries.filter((e) => dayKey(e.date) === day);
  return (
    <section aria-label={kind.title} className="day-kind">
      <h3>{kind.title}</h3>
      {status === "loading" && <p className="day-gap" role="status">Looking…</p>}
      {status === "error" && (
        <p className="day-gap" role="alert">{error} <button type="button" className="pearl-link" onClick={retry}>Try again</button></p>
      )}
      {status === "ready" && mine.length === 0 && <p className="day-gap">Not logged. <Link href={kind.href}>Add</Link></p>}
      <ul>
        {mine.map((entry) => (
          <li key={entry.id}>
            <span className="day-line">{kind.line(entry) || "Logged"}</span>
            {typeof entry.notes === "string" && entry.notes && <span className="day-note">{entry.notes}</span>}
            <EntryActions entry={entry} onEdit={update} onDelete={remove} />
          </li>
        ))}
      </ul>
    </section>
  );
}

export function DaySheet({ day, title, onClose }: { day: string; title: string; onClose: () => void }) {
  return (
    <Sheet open onClose={onClose} title={title}>
      <div data-private>
        {KINDS.map((kind) => <Kind key={kind.slug} kind={kind} day={day} />)}
      </div>
    </Sheet>
  );
}
