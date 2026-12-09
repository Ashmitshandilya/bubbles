"use client";

// Your body clock: the chronotype word and the hours that follow from it, or the honest gap ("6 more nights to go").
// Every sentence comes from the server with the person's own numbers. The free-day chips are the one thing a person sets here.

import { useState, type ReactNode } from "react";
import { BODY_CLOCK_PATH, WEEKDAY_OPTIONS, jetLagValue, progressLine, toggleFreeDay, wordLabel, type BodyClock } from "../../app/lib/body-clock";
import { EmptyNote, ErrorNotice, LiveRegion, Panel, QueryView, ToggleChips } from "../wellness/ui";
import { useWellnessQuery, useWellnessSend } from "../wellness/useWellness";

function Line({ label, value, note }: { label: string; value: string; note?: ReactNode }) {
  return (
    <div className="flex min-w-0 flex-wrap items-baseline justify-between gap-x-4 gap-y-0.5 border-b border-[color:var(--hairline)] py-3">
      <dt className="text-body-sm font-extrabold text-bubbles-grape-deep">{label}</dt>
      <dd className="m-0 break-words text-right font-display text-h4 text-default">{value}</dd>
      {note && <dd className="m-0 w-full text-body-sm font-semibold text-muted">{note}</dd>}
    </div>
  );
}

function Answer({ clock }: { clock: BodyClock }) {
  const { chronotype, social_jet_lag: lag, caffeine, light, workouts } = clock;
  if (!chronotype) return null;
  return (
    <dl className="m-0 flex flex-col">
      <Line label="Early or late" value={wordLabel(chronotype.word)} note={chronotype.text} />
      {lag && <Line label="Work days and free days" value={jetLagValue(lag)} note={lag.text} />}
      {caffeine && <Line label="Last coffee or tea" value={caffeine.cutoff} note={caffeine.text} />}
      {light && <Line label="Morning light" value={light.time} note={light.text} />}
      {workouts && (
        <Line
          label="Workouts"
          value={workouts.usual_time ?? (workouts.sessions >= 4 ? "Mixed" : "Not yet")}
          note={
            <>
              {workouts.text && <span className="block">{workouts.text}</span>}
              {workouts.sleep_after && <span className="block">{workouts.sleep_after.text}</span>}
              {workouts.gap && <span className="block">{workouts.gap}</span>}
            </>
          }
        />
      )}
    </dl>
  );
}

function Content({ initial }: { initial: BodyClock }) {
  const send = useWellnessSend();
  const [clock, setClock] = useState(initial);
  const [error, setError] = useState("");
  const [said, setSaid] = useState("");
  const [busy, setBusy] = useState(false);

  async function toggle(day: number) {
    const next = toggleFreeDay(clock.off_weekdays, day);
    if (next === clock.off_weekdays || busy) return;
    setBusy(true);
    setError("");
    const result = await send<BodyClock>("/me/body-clock/prefs", "PUT", { off_weekdays: next });
    setBusy(false);
    if (!result.ok) {
      setError(result.message);
      return;
    }
    setClock(result.data);
    setSaid("Free days saved.");
  }

  return (
    <div data-private className="flex flex-col gap-4">
      {clock.ready ? (
        <Answer clock={clock} />
      ) : (
        clock.gap && (
          <EmptyNote title={clock.gap.text}>
            <p className="m-0">{progressLine(clock.counts, clock.need)}.</p>
            {clock.gap.detail && <p className="m-0 mt-1">{clock.gap.detail}</p>}
            <p className="m-0 mt-1">Bubbles gives no answer until there are enough nights. It does not guess.</p>
            {clock.prior && <p className="m-0 mt-1">{clock.prior.text}</p>}
          </EmptyNote>
        )
      )}
      <ToggleChips
        legend="Which days are your free days?"
        options={WEEKDAY_OPTIONS.map((d) => ({ value: d.value, label: d.label }))}
        selected={clock.off_weekdays}
        onToggle={(d) => void toggle(d)}
        signal="grape"
        hint="Days you wake without an alarm or work. Your body clock is read from sleep on these days."
      />
      <LiveRegion message={said} />
      {error && <ErrorNotice message={error} />}
      <p className="m-0 text-chip font-semibold text-muted">{clock.disclaimer}</p>
    </div>
  );
}

/** `bare` is for a fold whose own row already names it (Today). On /sleep it is a panel. */
export function BodyClockView({ bare = false }: { bare?: boolean }) {
  const [query, reload] = useWellnessQuery<BodyClock>(BODY_CLOCK_PATH);
  const body = (
    <QueryView query={query} onRetry={reload} what="your body clock" skeleton={<div className="bubbles-skeleton h-40 rounded-2xl" aria-hidden="true" />}>
      {(data) => <Content initial={data} />}
    </QueryView>
  );
  return bare ? body : <Panel title="Your body clock" kicker="From your own sleep logs">{body}</Panel>;
}
