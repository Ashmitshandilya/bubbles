"use client";

import { useState } from "react";
import Link from "next/link";
import { Skeleton } from "../../components/hub/HubKit";
import { Choices, Disclaimer, TrackerHero, TrackerShell } from "../../components/tracking/kit";
import { ErrorNotice, LiveRegion, Notice, Panel, QueryView } from "../../components/wellness/ui";
import { useWellnessQuery, useWellnessSend } from "../../components/wellness/useWellness";
import {
  FAST_KINDS, FAST_TYPES, WEEKDAYS, alreadyAdded, describeFast, suggestionAsItem, typeLabel,
  type FastItem, type FastKind, type FastType, type FastingView, type Suggestion,
} from "../lib/fasting";

export function FastingClient() {
  return (
    <TrackerShell title="Fasting">
      <Fasting />
    </TrackerShell>
  );
}

function Fasting() {
  const [view, reload] = useWellnessQuery<FastingView>("/me/fasting");
  const send = useWellnessSend();
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");

  /** Replace the whole list on the server. Resolves true when saved. */
  async function save(fasts: FastItem[], done: string): Promise<boolean> {
    setSaving(true);
    setError("");
    const result = await send<FastingView>("/me/fasting", "PUT", { fasts });
    setSaving(false);
    if (!result.ok) {
      setError(result.message);
      return false;
    }
    setMessage(done);
    reload();
    return true;
  }

  return (
    <>
      <TrackerHero
        signal="mint"
        icon="hydration"
        kicker="FASTS AND FESTIVALS"
        title="Fasting"
        why="Mark a fast so Bubbles reads those days as fasting days, not as a sudden drop. Nothing is set for you."
        action={null}
      />

      <QueryView
        query={view}
        onRetry={reload}
        what="your fasts"
        skeleton={<div className="flex flex-col gap-6"><Skeleton className="h-40 rounded-3xl" /><Skeleton className="h-64 rounded-3xl" /></div>}
      >
        {(v) => (
          <>
            {v.safety.show && v.safety.line && (
              <Notice tone="warm" title="Before you fast" role="note">
                <p className="m-0">{v.safety.line}</p>
              </Notice>
            )}

            <TodayPanel v={v} />

            <AddFast saving={saving} onAdd={(item) => save([...v.fasts, item], "Fast added.")} />

            <Panel title="Your fasts" kicker={v.fasts.length ? `${v.fasts.length} saved` : undefined}>
              {v.fasts.length === 0 ? (
                <p className="m-0 text-body text-ink-soft">No fasts yet. Add one above, or pick a festival below.</p>
              ) : (
                <ul className="m-0 flex list-none flex-col gap-3 p-0">
                  {v.fasts.map((f, i) => (
                    <li key={`${i}-${describeFast(f)}`} className="flex items-center justify-between gap-3 rounded-2xl bg-surface px-4 py-3">
                      <span className="text-body">
                        <span className="font-bold text-ink">{describeFast(f)}</span>
                        <span className="block text-body-sm text-muted">{typeLabel(f.type)}</span>
                      </span>
                      <button
                        type="button"
                        disabled={saving}
                        onClick={() => void save(v.fasts.filter((_, j) => j !== i), "Fast removed.")}
                        className="bubbles-press min-h-[44px] rounded-full px-4 font-bold text-ink-soft underline disabled:opacity-60"
                      >
                        Remove<span className="sr-only"> {describeFast(f)}</span>
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </Panel>

            <Panel title="Festivals in 2027" kicker="Suggestions, never set for you">
              <p className="m-0 text-body-sm text-muted">These dates come from published calendars. Check them with your community. Adding one saves it as your own fast.</p>
              <ul className="m-0 flex list-none flex-col gap-3 p-0">
                {v.suggestions.map((s) => (
                  <SuggestionRow key={s.id} s={s} added={alreadyAdded(s, v.fasts)} saving={saving} onAdd={() => save([...v.fasts, suggestionAsItem(s)], `${s.name} added.`)} />
                ))}
              </ul>
            </Panel>

            {error && <ErrorNotice message={error} />}
            <LiveRegion message={message} />
            <Disclaimer />
          </>
        )}
      </QueryView>
    </>
  );
}

function TodayPanel({ v }: { v: FastingView }) {
  const label = typeLabel(v.today.type);
  return (
    <Panel title="Today">
      {v.today.type ? (
        <div className="flex flex-col gap-2">
          <p className="m-0 text-body text-ink">Today is marked as <strong>{label.toLowerCase()}</strong>.</p>
          {v.today.type === "no_water_till_moonrise" && (
            <p className="m-0 text-body-sm text-muted">
              Feeling faint, dizzy or unwell? Stop, and see <Link href="/safety" className="font-bold underline">the safety page</Link>.
            </p>
          )}
        </div>
      ) : (
        <p className="m-0 text-body text-ink-soft">No fast today. Nothing is assumed about your day.</p>
      )}
    </Panel>
  );
}

function AddFast({ saving, onAdd }: { saving: boolean; onAdd: (item: FastItem) => Promise<boolean> }) {
  const [kind, setKind] = useState<FastKind>("day");
  const [type, setType] = useState<FastType>("no_food");
  const [start, setStart] = useState("");
  const [end, setEnd] = useState("");
  const [weekday, setWeekday] = useState(0);
  const [formError, setFormError] = useState("");

  async function submit() {
    if (kind !== "weekly" && !start) return setFormError("Choose a start date.");
    if (kind === "range" && (!end || end < start)) return setFormError("Choose an end date on or after the start.");
    setFormError("");
    const item: FastItem = kind === "weekly" ? { kind, type, weekday } : kind === "day" ? { kind, type, start } : { kind, type, start, end };
    if (await onAdd(item)) {
      setStart("");
      setEnd("");
    }
  }

  return (
    <Panel title="Add a fast" kicker="Your own days">
      <Choices id="fast-kind" legend="How long?" options={FAST_KINDS} value={kind} onChange={(v) => v && setKind(v as FastKind)} signal="mint" allowDeselect={false} />
      <Choices id="fast-type" legend="What kind of fast?" options={FAST_TYPES} value={type} onChange={(v) => v && setType(v as FastType)} signal="mint" allowDeselect={false} />
      {kind === "weekly" ? (
        <label className="flex flex-col gap-2 text-body font-bold text-ink">
          Which day each week
          <select value={weekday} onChange={(e) => setWeekday(Number(e.target.value))} className="min-h-[48px] rounded-2xl border border-line-strong bg-surface px-4 font-normal">
            {WEEKDAYS.map((d, i) => <option key={d} value={i}>{d}</option>)}
          </select>
        </label>
      ) : (
        <div className="grid gap-3 sm:grid-cols-2">
          <label className="flex flex-col gap-2 text-body font-bold text-ink">
            {kind === "range" ? "First day" : "Day"}
            <input type="date" value={start} onChange={(e) => setStart(e.target.value)} className="min-h-[48px] rounded-2xl border border-line-strong bg-surface px-4 font-normal" />
          </label>
          {kind === "range" && (
            <label className="flex flex-col gap-2 text-body font-bold text-ink">
              Last day
              <input type="date" value={end} onChange={(e) => setEnd(e.target.value)} className="min-h-[48px] rounded-2xl border border-line-strong bg-surface px-4 font-normal" />
            </label>
          )}
        </div>
      )}
      {formError && <p role="alert" className="m-0 text-body-sm font-bold text-ink">{formError}</p>}
      <button
        type="button"
        disabled={saving}
        onClick={() => void submit()}
        className="bubbles-press min-h-[48px] self-start rounded-full border border-bubbles-mint-deep bg-tint-mint px-6 font-bold text-bubbles-mint-deep disabled:opacity-60"
      >
        {saving ? "Saving…" : "Save fast"}
      </button>
    </Panel>
  );
}

function SuggestionRow({ s, added, saving, onAdd }: { s: Suggestion; added: boolean; saving: boolean; onAdd: () => Promise<boolean> }) {
  const when = s.kind === "day" ? s.start : `${s.start} to ${s.end}`;
  return (
    <li className="flex flex-col gap-2 rounded-2xl bg-surface px-4 py-3">
      <div className="flex items-center justify-between gap-3">
        <span className="text-body">
          <span className="font-bold text-ink">{s.name}</span>
          <span className="block text-body-sm text-muted">{when} · {typeLabel(s.type)}{s.expected ? " · expected, depends on the moon" : ""}</span>
        </span>
        <button
          type="button"
          disabled={added || saving}
          onClick={() => void onAdd()}
          className="bubbles-press min-h-[44px] rounded-full border border-line-strong px-4 font-bold text-ink disabled:opacity-60"
        >
          {added ? "Added" : "Add"}
        </button>
      </div>
      <p className="m-0 text-body-sm text-muted">
        Sources: {s.sources.map((url, i) => (
          <span key={url}>{i > 0 && ", "}<a href={url} className="underline" rel="noopener noreferrer" target="_blank">{i + 1}</a></span>
        ))}
      </p>
    </li>
  );
}
