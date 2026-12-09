"use client";

// What Bubbles keeps working on between conversations, as three small parts of Patterns: the weekly review and monthly letter, a small test on yourself,
// and a map of the links Bubbles has found. Backend: loop_api.py, reviews.py, experiments.py. Pearl, small: no boxes, the page is the surface.
// Nothing here moves: the map is a still picture, so there is no animation to review.

import { useEffect, useRef, useState } from "react";
import { useApi } from "../../components/Providers";
import { ErrorCard, Skeleton, useBubblesQuery } from "../../components/hub/HubKit";
import { Gap, InlineNote, Section } from "../../components/pearl";
import type { AssociationsResponse } from "./associations";
import {
  buildMap, canAnswerToday, dayRange, linkLabel, pastLine, pickReview, readReviews, readTests, runningLine, startable,
  type MapLink, type RunningTest, type TestOption, type Tests,
} from "./loop";

/* ── The weekly review and the monthly letter ──────────── */

export function ReviewsSection() {
  const [raw, reload] = useBubblesQuery<unknown>("/me/reviews");
  const [wanted, setWanted] = useState<string | null>(null);
  const [openId, setOpenId] = useState<string | null>(null);
  const ref = useRef<HTMLElement | null>(null);

  useEffect(() => {
    const id = new URL(window.location.href).searchParams.get("review");
    if (id) setWanted(id);
  }, []);

  const reviews = raw.status === "ready" ? readReviews(raw.data) : [];
  const shown = pickReview(reviews, openId ?? wanted);
  useEffect(() => {
    if (wanted && shown?.id === wanted) ref.current?.scrollIntoView({ block: "start" });
  }, [wanted, shown?.id]);

  if (raw.status === "loading") return <Skeleton className="h-28 rounded-2xl" />;
  if (raw.status === "error") return <ErrorCard title="Your reviews didn't load" message={raw.message} onRetry={reload} />;
  if (!shown) {
    return (
      <Section label="Your week and month">
        <Gap>Your first review is made after a week with a few logs in it. Bubbles looks back on Monday, and never pads a quiet week.</Gap>
      </Section>
    );
  }
  const others = reviews.filter((r) => r.id !== shown.id);
  return (
    <Section label="Your week and month">
      <article ref={ref} aria-label={shown.title} className="pearl-thread" style={{ scrollMarginTop: 16 }}>
        <p className="pearl-note" style={{ marginTop: 0 }}>{shown.title}{dayRange(shown.start, shown.end) ? `, ${dayRange(shown.start, shown.end)}` : ""}</p>
        {shown.parts.map((part) => (
          <p key={part.id} className="pearl-thread-text" data-private>{part.text}</p>
        ))}
        {shown.note && <InlineNote>{shown.note}</InlineNote>}
      </article>
      {others.length > 0 && (
        <div className="pearl-chips" role="group" aria-label="Earlier reviews">
          {others.slice(0, 6).map((r) => (
            <button key={r.id} type="button" className="pearl-chip" onClick={() => setOpenId(r.id)}>
              {r.kind === "month" ? r.title.split(" in ")[0] : dayRange(r.start, r.end) || r.title}
            </button>
          ))}
        </div>
      )}
    </Section>
  );
}

/* ── A small test on yourself ──────────────────────────── */

function Running({ test, busy, onAct }: { test: RunningTest; busy: boolean; onAct: (action: "did" | "skip" | "stop") => void }) {
  return (
    <article className="pearl-thread" aria-label={`Running: ${test.title}`}>
      <p className="pearl-note" style={{ marginTop: 0 }}>{runningLine(test)}. Measuring {test.measures}.</p>
      <p className="pearl-thread-text">{test.title}</p>
      {canAnswerToday(test) && (
        <>
          <p className="pearl-note">{test.ask}</p>
          <div className="pearl-chips" role="group" aria-label="Today">
            <button type="button" className="pearl-chip" aria-pressed={test.todayAnswer === "did"} disabled={busy} onClick={() => onAct("did")}>Yes</button>
            <button type="button" className="pearl-chip" aria-pressed={test.todayAnswer === "skipped"} disabled={busy} onClick={() => onAct("skip")}>Not today</button>
          </div>
        </>
      )}
      {test.part === "A" && <p className="pearl-note">Do what you usually do this week and keep logging. The habit starts next week.</p>}
      <p className="pearl-note">
        A day you did not answer is left out, never counted as a no. <button type="button" className="pearl-link" disabled={busy} onClick={() => onAct("stop")}>Stop this test</button>
      </p>
    </article>
  );
}

function Option({ option, busy, onStart }: { option: TestOption; busy: boolean; onStart: (design: "ab" | "abab") => void }) {
  return (
    <article className="pearl-thread" aria-label={option.title}>
      <p className="pearl-thread-text">{option.title}</p>
      <p className="pearl-note">{option.why}</p>
      <details>
        <summary className="pearl-link" style={{ display: "inline-flex", alignItems: "center" }}>How it works</summary>
        <p className="pearl-note">{option.how}</p>
        <p className="pearl-note">It compares {option.measures} on the days with and without the habit. One test is not proof, nothing medical is involved, and you can stop whenever you like.</p>
      </details>
      <div className="pearl-chips">
        <button type="button" className="pearl-chip" disabled={busy} onClick={() => onStart("ab")}>Try it for two weeks</button>
        <button type="button" className="pearl-chip" disabled={busy} onClick={() => onStart("abab")}>Four-week version</button>
      </div>
    </article>
  );
}

export function TestsSection() {
  const { fetchBubbles } = useApi();
  const [raw, reload] = useBubblesQuery<unknown>("/me/experiments");
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState("");
  const tests: Tests | undefined = raw.status === "ready" ? readTests(raw.data) : undefined;

  async function send(request: () => Promise<Response>) {
    setBusy(true);
    setProblem("");
    try {
      const response = await request();
      if (response.status === 409) {
        const detail = ((await response.json().catch(() => ({}))) as { detail?: unknown }).detail;
        throw new Error(typeof detail === "string" ? detail : "That did not work just now.");
      }
      if (!response.ok) throw new Error("Couldn't save that. Please try again.");
      reload();
    } catch (error) {
      setProblem(error instanceof Error ? error.message : "Couldn't save that. Please try again.");
    } finally {
      setBusy(false);
    }
  }

  if (raw.status === "loading") return <Skeleton className="h-28 rounded-2xl" />;
  if (raw.status === "error") return <ErrorCard title="Your tests didn't load" message={raw.message} onRetry={reload} />;
  if (!tests) return null;
  const options = startable(tests.options);
  const blocked = tests.options.filter((o) => !o.canStart && o.reason);
  return (
    <Section label="Try something small">
      {tests.running ? (
        <Running test={tests.running} busy={busy} onAct={(action) => void send(() => fetchBubbles(`/me/experiments/${encodeURIComponent(tests.running!.id)}`, { method: "POST", body: JSON.stringify({ action }) }))} />
      ) : options.length > 0 ? (
        options.slice(0, 3).map((o) => <Option key={o.cat} option={o} busy={busy} onStart={(design) => void send(() => fetchBubbles("/me/experiments", { method: "POST", body: JSON.stringify({ cat: o.cat, design }) }))} />)
      ) : (
        <Gap>A small test needs {blocked[0] ? "something to compare" : "a few weeks of logs"}. Keep logging sleep, mood or movement and a test will show up here.</Gap>
      )}
      {problem && <p className="pearl-error" role="alert">{problem}</p>}
      {!tests.running && blocked.slice(0, 2).map((o) => (
        <p key={o.cat} className="pearl-note"><strong>{o.title}.</strong> {o.reason}</p>
      ))}
      {tests.past.length > 0 && (
        <details>
          <summary className="pearl-link" style={{ display: "inline-flex", alignItems: "center", marginTop: 12 }}>Tests you have run</summary>
          {tests.past.map((p) => (
            <article key={p.id} className="pearl-thread" aria-label={p.title}>
              <p className="pearl-note" style={{ marginTop: 0 }}>{p.title}{dayRange(p.start, p.end) ? `, ${dayRange(p.start, p.end)}` : ""}</p>
              <p className="pearl-thread-text" data-private>{pastLine(p)}</p>
            </article>
          ))}
        </details>
      )}
    </Section>
  );
}

/* ── The map of links ──────────────────────────────────── */

const SIZE = 320;
const STROKE = { 1: 1.5, 2: 2.5, 3: 4 } as const;

function LinkDetail({ link }: { link: MapLink }) {
  return (
    <div className="pearl-thread" aria-live="polite">
      <p className="pearl-thread-text" data-private>{link.sentence}</p>
      <p className="pearl-note">{link.sure}. An association in your logs, not a cause.</p>
      {link.caveat && <p className="pearl-note">{link.caveat}</p>}
      {link.sources.length > 0 && (
        <p className="pearl-note">
          What published sources say:{" "}
          {link.sources.map((s, i) => (
            <span key={s.url}>
              {i > 0 ? ", " : ""}
              <a className="pearl-link" style={{ minHeight: 0 }} href={s.url} target="_blank" rel="noopener noreferrer">{s.title}</a>
            </span>
          ))}
        </p>
      )}
    </div>
  );
}

export function ConnectionsMap() {
  const [raw] = useBubblesQuery<AssociationsResponse>("/wellness/associations?days=90");
  const [pick, setPick] = useState<string | null>(null);
  const map = buildMap(raw.status === "ready" ? raw.data.insights ?? [] : [], SIZE);
  if (raw.status !== "ready" || map.links.length === 0) return null;
  const selected = map.links.find((l) => l.id === pick) ?? null;
  const at = (id: string) => map.nodes.find((n) => n.id === id)!;
  return (
    <Section label="Your connections">
      <p className="pearl-note" style={{ marginTop: 0 }}>Each line is a link Bubbles found in your own logs. A thicker line is a stronger one. Tap a line to read it.</p>
      <svg viewBox={`0 0 ${SIZE} ${SIZE}`} role="group" aria-label="Map of the links found in your logs" style={{ width: "100%", maxWidth: 420, display: "block", margin: "12px auto 0" }}>
        {map.links.map((l) => {
          const a = at(l.from);
          const b = at(l.to);
          const on = selected?.id === l.id;
          return (
            <g key={l.id} role="button" tabIndex={0} aria-label={linkLabel(l)} aria-pressed={on} style={{ cursor: "pointer", outline: "none" }}
              onClick={() => setPick(on ? null : l.id)}
              onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); setPick(on ? null : l.id); } }}>
              <line x1={a.x} y1={a.y} x2={b.x} y2={b.y} stroke="transparent" strokeWidth={28} strokeLinecap="round" />
              <line x1={a.x} y1={a.y} x2={b.x} y2={b.y} stroke={on ? "var(--mind)" : "var(--gold-line)"} strokeWidth={on ? STROKE[l.steps] + 1.5 : STROKE[l.steps]} strokeLinecap="round" />
            </g>
          );
        })}
        {map.nodes.map((n) => (
          <g key={n.id} aria-hidden="true">
            <circle cx={n.x} cy={n.y} r={6} fill="var(--paper-raised)" stroke="var(--ink-soft)" strokeWidth={1.5} />
            <text x={n.x} y={n.y + (n.y < SIZE / 2 ? -14 : 22)} textAnchor="middle" fontSize={12} fontWeight={600} fill="var(--ink)">{n.label}</text>
          </g>
        ))}
      </svg>
      {selected ? <LinkDetail link={selected} /> : <p className="pearl-note" style={{ textAlign: "center" }}>Nothing selected.</p>}
    </Section>
  );
}
