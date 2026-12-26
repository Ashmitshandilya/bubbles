"use client";

import { Icon } from "../dashboard/dashboard/Icon";
import type { WeekRecap } from "./recap";

// The three highlight bubbles borrow the signal colours; they carry no meaning, so they never read as good or bad.
const BUBBLE = ["bg-tint-pink text-bubbles-pink-deep", "bg-tint-grape text-bubbles-grape-deep", "bg-tint-sky text-bubbles-sky-deep"] as const;

/**
 * "Your week" on Days. When the weekly call fails or cannot say how much was recorded it says so in one line, so the
 * fold is never an empty box and a missing recap never reads as a quiet week.
 */
export function WeekRecapCard({ state, recap, onRetry }: { state: "loading" | "error" | "ready"; recap: WeekRecap | null; onRetry?: () => void }) {
  if (state === "error") {
    return (
      <div role="alert" className="flex flex-wrap items-center gap-3 rounded-[20px] border border-dashed border-line-strong p-4 text-[0.9375rem] text-ink">
        <p className="m-0 min-w-0 flex-1">Your week did not load just now.</p>
        {onRetry && <button type="button" onClick={onRetry} className="bubbles-press inline-flex min-h-[44px] items-center rounded-full border border-line px-4 text-sm font-extrabold text-bubbles-grape-deep">Try again</button>}
      </div>
    );
  }
  if (state === "ready" && !recap) {
    return <p className="m-0 rounded-[20px] border border-dashed border-line-strong p-4 text-[0.9375rem] text-ink">Not enough was logged this week to sum it up. That is a gap, not a quiet week.</p>;
  }
  if (state === "loading" || !recap) return <div className="bubbles-skeleton bubbles-skeleton-card h-[220px]" aria-label="Loading your week" />;

  return (
    <section aria-labelledby="today-week-recap" className="relative flex flex-col gap-5 overflow-hidden rounded-[24px] border border-line bg-surface p-5 shadow-sm sm:p-7">
      <div className="relative flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
        <h2 id="today-week-recap" className="m-0 font-display text-[1.375rem] font-semibold sm:text-2xl">Your week</h2>
        <span className="font-mono text-xs text-ink-soft">last 7 days, from what Bubbles recorded</span>
      </div>

      <div className="relative grid items-start gap-4 md:grid-cols-[minmax(0,3fr)_minmax(0,2fr)] md:gap-6">
        {recap.highlights.length > 0 && (
          <ul data-private className="bubbles-stagger m-0 flex list-none flex-col gap-3 p-0">
            {recap.highlights.map((line, index) => (
              <li key={`${index}-${line}`} className="flex items-start gap-3">
                <span aria-hidden="true" className={`mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-full ${BUBBLE[index % BUBBLE.length]}`}>
                  <Icon name="sparkle" size={16} />
                </span>
                <span className="min-w-0 pt-1 text-base font-semibold leading-snug">{line}</span>
              </li>
            ))}
          </ul>
        )}

        <div className={`flex flex-col gap-3 ${recap.highlights.length === 0 ? "md:col-span-2" : ""}`}>
          <div className="flex flex-col gap-1 rounded-[20px] border border-dashed border-line-strong p-4">
            <span className="text-label font-extrabold text-bubbles-sky-deep">A gap</span>
            <p data-private className="m-0 text-[0.9375rem] leading-relaxed text-ink">{recap.gap}</p>
          </div>
          <div className="flex flex-col gap-1 rounded-[20px] bg-tint-mint p-4">
            <span className="text-label font-extrabold text-bubbles-mint-deep">Try this next week</span>
            <p className="m-0 text-[0.9375rem] leading-relaxed text-ink">{recap.tryNext}</p>
          </div>
        </div>
      </div>

      <p className="relative m-0 text-chip font-semibold leading-relaxed text-ink-soft">{recap.disclaimer}</p>
    </section>
  );
}
