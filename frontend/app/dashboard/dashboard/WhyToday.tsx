"use client";

// Today's first card: "Why do I feel like this today?". Your usual against today, what went with it before, what is missing and one
// thing to try. It wears the landing page's card (app/landing/landing.css), so the page that promises it and the app that answers it
// look the same. Every word and number comes from the server (why.ts); a safety answer shows nothing but the safety line.

import "../../landing/landing.css";
import Link from "next/link";
import { useState } from "react";
import { ErrorCard, Skeleton, useBubblesQuery } from "../../../components/hub/HubKit";
import { readWhy, stepLink, whyPath, type Why } from "./why";

const LEVEL_WORD = { low: "lower than usual", usual: "about usual", high: "higher than usual" } as const;

export function WhyToday() {
  const [picked, setPicked] = useState<string | null>(null);
  const [query, reload] = useBubblesQuery<unknown>(whyPath(picked));
  const why = query.status === "ready" ? readWhy(query.data) : null;
  // The last answer stays on screen, dimmed, while the newly chosen one loads.
  const busy = query.status === "loading" || Boolean(why && picked && why.state !== "safety" && why.feeling !== picked);

  return (
    <section aria-labelledby="why-title" aria-busy={busy} className="lp-card lp-why">
      <p className="lp-eyebrow">Why today?</p>
      <h2 id="why-title" className="m-0 font-display text-h2 text-ink">Why do I feel like this today?</h2>
      {why ? (
        <>
          {why.state !== "safety" && why.feelings.length > 0 && (
            <div className="lp-chips" role="group" aria-label="How do you feel?">
              {why.feelings.map((f) => (
                <button key={f.key} type="button" className="lp-chip bubbles-press" aria-pressed={f.key === (picked ?? why.feeling)} onClick={() => setPicked(f.key)}>
                  {f.label}
                </button>
              ))}
            </div>
          )}
          <Answer key={why.feeling ?? why.state} why={why} dim={busy} />
        </>
      ) : query.status === "loading" ? (
        // On a phone the answer is taller than the screen: hold that much, so the cards under it don't show and then jump.
        <div role="status" aria-label="Looking at your day" className="flex min-h-[560px] flex-col gap-3 lg:min-h-0">
          <Skeleton className="h-11 rounded-full" />
          <Skeleton className="h-28 rounded-2xl" />
        </div>
      ) : (
        <ErrorCard inset title="This didn't load" message={query.status === "error" ? query.message : "Bubbles couldn't read your day just now."} onRetry={reload} />
      )}
    </section>
  );
}

function Answer({ why, dim }: { why: Why; dim: boolean }) {
  const urgent = why.urgent && <p className="lp-safety">{why.urgent}</p>;
  if (why.state === "safety") {
    return (
      <>
        <p role="alert" className="m-0 rounded-2xl bg-tint-urgent px-4 py-3 text-body font-semibold text-ink">{why.safety}</p>
        {urgent}
      </>
    );
  }
  const link = why.step ? stepLink(why.step.log) : null;
  return (
    <div className="bubbles-rise flex flex-col gap-3" style={{ opacity: dim ? 0.55 : 1 }} aria-live="polite">
      {why.headline && <p className="lp-why-feeling">{why.headline}</p>}
      {why.changed.length > 0 && (
        <ul className="m-0 list-none p-0" data-private>
          {why.changed.map((c) => (
            <li key={c.key} className="lp-row" data-level={c.level}>
              <span className="lp-row-name">{c.name}</span>
              <span className="lp-row-value">
                <b>{c.today}</b> <span>usual {c.usual}</span>
              </span>
              {c.at !== null && (
                <span className="lp-meter" aria-hidden="true">
                  <i style={{ left: `${c.at * 100}%` }} />
                </span>
              )}
              <span className="lp-sr">{LEVEL_WORD[c.level]}</span>
            </li>
          ))}
        </ul>
      )}
      {why.before.map((b) => (
        <div key={b.key} className="lp-before rounded-2xl px-4 py-3" data-private>
          <span>Seen before</span>
          <p className="m-0">{b.text}</p>
          {b.record && <p className="m-0 text-body-sm">{b.record}</p>}
        </div>
      ))}
      {why.gaps.map((g) => (
        <p key={g.key} className="lp-gapline">{g.text}</p>
      ))}
      {why.step && (
        <div className="lp-step rounded-2xl px-4 py-3">
          <span>One thing to try</span>
          <p className="m-0" data-private>{why.step.text}</p>
          {link && (
            <Link href={link.href} className="bubbles-press mt-3 inline-flex min-h-[44px] items-center rounded-full bg-bubbles-pink-ink px-5 text-body-sm font-semibold text-on-brand no-underline">
              {link.label}
            </Link>
          )}
        </div>
      )}
      {why.care && <p className="m-0">{why.care}</p>}
      {why.note && <p className="lp-safety">{why.note}</p>}
      {urgent}
    </div>
  );
}
