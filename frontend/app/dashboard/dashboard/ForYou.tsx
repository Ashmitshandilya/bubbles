"use client";

// "For you": one to three explained cards the daily look found (backend inspector.py). Each says one thing, shows where it comes from on request, and
// takes three answers. A question is answered on the card. Pearl, small: no boxes, the page is the surface.

import Link from "next/link";
import { useState } from "react";
import { useApi } from "../../../components/Providers";
import { InlineNote, Section } from "../../../components/pearl";
import { afterNote, canAct, merged, noteText, readItem, type InboxAction, type InboxItem, type VisitNote } from "./inbox";

const ACTIONS: ReadonlyArray<{ action: InboxAction; label: string }> = [
  { action: "useful", label: "Useful" },
  { action: "later", label: "Not now" },
  { action: "fewer", label: "Fewer like this" },
];

function Why({ item }: { item: InboxItem }) {
  return (
    <details>
      <summary className="pearl-link" style={{ display: "inline-flex", alignItems: "center" }}>Why am I seeing this</summary>
      <p className="pearl-note">{item.why.evidence}</p>
      <p className="pearl-note" style={{ marginTop: 4 }}>{item.why.sure}</p>
      <p className="pearl-note" style={{ marginTop: 4 }}>{item.why.note}</p>
      {item.why.sources.length > 0 && (
        <p className="pearl-note" style={{ marginTop: 4 }}>
          What published sources say:{" "}
          {item.why.sources.map((s, i) => (
            <span key={`${s.title}-${i}`}>
              {i > 0 ? ", " : ""}
              {s.url ? <a className="pearl-link" style={{ minHeight: 0 }} href={s.url} target="_blank" rel="noopener noreferrer">{s.title}</a> : s.title}
            </span>
          ))}
        </p>
      )}
    </details>
  );
}

/** The drafted note for a visit: read here, copied on a tap. Nothing is sent anywhere. If the browser will not copy, the text is shown selected so it can be copied by hand. */
function VisitNoteBlock({ note }: { note: VisitNote }) {
  const [state, setState] = useState<"idle" | "copied" | "manual">("idle");
  async function copy() {
    try {
      await navigator.clipboard.writeText(noteText(note));
      setState("copied");
    } catch {
      setState("manual");
    }
  }
  return (
    <details>
      <summary className="pearl-link" style={{ display: "inline-flex", alignItems: "center" }}>{note.title}</summary>
      <ul className="pearl-note" style={{ paddingLeft: 18 }} data-private>
        {note.lines.map((line) => <li key={line}>{line}</li>)}
      </ul>
      <p className="pearl-note" style={{ marginTop: 4 }}>This note is only on your screen. Nothing is sent to anyone.</p>
      <div className="pearl-chips">
        <button type="button" className="pearl-chip" onClick={() => void copy()}>{state === "copied" ? "Copied" : "Copy note"}</button>
      </div>
      {state === "manual" && <textarea className="pearl-field" readOnly rows={Math.min(note.lines.length + 2, 8)} value={noteText(note)} aria-label="Your note, to copy by hand" onFocus={(e) => e.currentTarget.select()} />}
    </details>
  );
}

export function ForYou({ items }: { items: InboxItem[] }) {
  const { fetchBubbles } = useApi();
  const [changes, setChanges] = useState<Record<string, InboxItem>>({});
  const [busy, setBusy] = useState<string | null>(null);
  const [problem, setProblem] = useState<Record<string, string>>({});
  const shown = merged(items, changes);
  if (shown.length === 0) return null;

  async function send(item: InboxItem, body: { action: InboxAction | "answer"; option?: string }, changesData: boolean) {
    setBusy(item.id);
    setProblem((p) => ({ ...p, [item.id]: "" }));
    try {
      // Useful, Not now and Fewer like this change nothing the person logged, so they are sent as quiet writes that do not refresh the whole of Today;
      // an answer that logs something (a mood) is a real write and Today refreshes.
      const response = await fetchBubbles(`/me/inbox/${encodeURIComponent(item.id)}`, { method: "POST", body: JSON.stringify(body) }, changesData ? undefined : { read: true });
      if (response.status === 409) throw new Error("You already answered that one.");
      if (!response.ok) throw new Error("Couldn't save that. Please try again.");
      const next = readItem(((await response.json()) as { item?: unknown }).item);
      if (!next) throw new Error("Couldn't save that. Please try again.");
      setChanges((c) => ({ ...c, [item.id]: next }));
    } catch (error) {
      setProblem((p) => ({ ...p, [item.id]: error instanceof Error ? error.message : "Couldn't save that. Please try again." }));
    } finally {
      setBusy(null);
    }
  }

  return (
    <Section label="For you">
      {shown.map((item) => {
        const note = afterNote(item);
        const personal = item.kind !== "care";   // a care card carries an urgent-care line: it is never blurred by the privacy veil
        return (
          <article key={item.id} className="pearl-thread" aria-label={item.kind === "question" ? "A question for you" : "Something for you"}>
            <p className="pearl-thread-text" {...(personal ? { "data-private": true } : {})}>{item.text}</p>
            {canAct(item) && item.options.length > 0 && (
              <div className="pearl-chips">
                {item.options.map((o) =>
                  o.href ? (
                    <Link key={o.id} href={o.href} className="pearl-chip" style={{ display: "inline-flex", alignItems: "center", textDecoration: "none" }}>{o.label}</Link>
                  ) : (
                    <button key={o.id} type="button" className="pearl-chip" disabled={busy === item.id} onClick={() => void send(item, { action: "answer", option: o.id }, o.id.startsWith("face:"))}>{o.label}</button>
                  ),
                )}
              </div>
            )}
            {item.draft && <VisitNoteBlock note={item.draft} />}
            {note && <InlineNote>{note}</InlineNote>}
            {problem[item.id] && <p className="pearl-error" role="alert">{problem[item.id]}</p>}
            <div style={{ display: "flex", flexWrap: "wrap", gap: "0 18px", marginTop: 6 }}>
              <Why item={item} />
              {canAct(item) && ACTIONS.map(({ action, label }) => (
                <button key={action} type="button" className="pearl-link" disabled={busy === item.id} onClick={() => void send(item, { action }, false)}>{label}</button>
              ))}
            </div>
          </article>
        );
      })}
    </Section>
  );
}
