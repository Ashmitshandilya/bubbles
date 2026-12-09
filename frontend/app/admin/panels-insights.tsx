"use client";

// Insights: how the daily look and the learning loop are doing. Groups of at least 20 people only; every rate has its interval and its time range.
// (backend/admin_insights.py decides what may be shown: a group below 20 arrives with no numbers at all.)

import Link from "next/link";
import { DailyBars, IntervalBar, RateLine } from "./charts";
import { NONE, ms, num, pct, type RangeId } from "./format";
import { MIN_GROUP, SMALL_GROUP, canarySentence, ratePhrase, type Canary, type Cell } from "./insights";
import { Empty, LoadState, Panel, Pill, Stat, useAdminQuery } from "./kit";

type Ci = number[] | null;
type Runs = {
  count: number; inspected: number; skipped: number; failed: number; over_budget: number; items: number; pushed: number; tripped: number; partial: number;
  failures_recorded: number; median_ms: number | null; longest_ms: number | null;
  daily: { day: string; runs: number; inspected: number; failed: number; items: number; pushed: number; tripped: number }[];
};
type LedgerRow =
  | { link: string; label: string; suppressed: true }
  | { link: string; label: string; suppressed: false; people: number; right: number; of: number; rate: number; interval: Ci; earned_people: number; doubted_people: number };
type InsightsView = {
  source: "stored" | "memory"; capped: boolean; range: string; runs: Runs; canary: Canary; inspector_on: boolean; link_gate_t: number; counts_at: string;
  items: { window_days: number; people: number | null; kinds: Cell[]; areas: Cell[]; capped: boolean };
  prefs: {
    window_days: number;
    opt_out: { people: number; off: number; rate: number; interval: Ci } | null;
    push: { people: number; days: number; opened_same_day: number; window_days: number; rate: number; interval: Ci } | null;
  };
  ledger: LedgerRow[];
};

const TH = "whitespace-nowrap px-3 py-2 text-left text-label text-ink-soft";
const TD = "border-t border-line px-3 py-3 align-middle text-body-sm";
const RANGE_WORDS: Record<string, string> = { "24h": "last 24 hours", "7d": "last 7 days", "30d": "last 30 days" };

function ReactionTable({ title, id, rows, window }: { title: string; id: string; rows: Cell[]; window: number }) {
  return (
    <Panel title={title} id={id}>
      <p className="m-0 mb-3 text-body-sm text-muted">Items written in the last {window} days, and what people did with them. Useful and answered count as a yes, Not now and Fewer like this as a no. A row needs {MIN_GROUP} people and {MIN_GROUP} reactions.</p>
      {rows.length === 0 ? <Empty>No items in the last {window} days yet.</Empty> : (
        <div className="overflow-x-auto">
          <table className="w-full border-collapse">
            <caption className="sr-only">{title}</caption>
            <thead><tr><th scope="col" className={TH}>Kind</th><th scope="col" className={TH}>People</th><th scope="col" className={TH}>Yes</th><th scope="col" className={TH}>No</th><th scope="col" className={TH}>Share who said yes</th></tr></thead>
            <tbody>
              {rows.map((c) => c.suppressed ? (
                <tr key={c.key}><th scope="row" className={`${TD} text-left font-extrabold`}>{c.label}</th><td colSpan={4} className={`${TD} text-muted`}>{SMALL_GROUP}</td></tr>
              ) : (
                <tr key={c.key}>
                  <th scope="row" className={`${TD} text-left font-extrabold`}>{c.label}</th>
                  <td className={`${TD} tabular-nums`}>{num(c.people)} people</td>
                  <td className={`${TD} tabular-nums`}>{num(c.useful + c.answered)}</td>
                  <td className={`${TD} tabular-nums`}>{num(c.later + c.fewer)}</td>
                  <td className={`${TD} min-w-[11rem]`}>
                    {c.rate !== null && c.interval ? <><IntervalBar rate={c.rate} interval={c.interval} label={ratePhrase(c.rate, c.interval)} /><span className="mt-1 block tabular-nums">{ratePhrase(c.rate, c.interval)}</span></>
                      : <span className="text-muted">{ratePhrase(null, null)}</span>}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </Panel>
  );
}

export function InsightsPanel({ range }: { range: RangeId }) {
  const [state, reload] = useAdminQuery<InsightsView>(`/admin/insights?range=${range}`);
  const words = RANGE_WORDS[range] ?? range;
  return (
    <LoadState state={state} title="Couldn't load Insights" retry={reload} rows={6}>
      {(d) => (
        <>
          {!d.inspector_on && (
            <p role="note" className="m-0 rounded-2xl bg-tint-sun px-5 py-4 text-body-sm font-bold text-bubbles-sun-deep">
              The daily look is switched off in <Link href="/admin?tab=settings" className="underline">Settings</Link>. Nothing new is written until it is on again.
            </p>
          )}
          <Panel title={`The nightly look, ${words}`} id="runs-title" action={d.runs.tripped ? <Pill tone="urgent">Stopped itself {d.runs.tripped} {d.runs.tripped === 1 ? "time" : "times"}</Pill> : <Pill tone={d.runs.failed ? "sun" : "mint"}>{d.runs.count ? (d.runs.failed ? "Some people failed" : "No failures") : "No runs"}</Pill>}>
            <div className="grid grid-cols-2 divide-x divide-y divide-line overflow-hidden rounded-2xl border border-line sm:grid-cols-3 lg:grid-cols-6">
              <Stat label="Runs" value={num(d.runs.count)} note="batches" />
              <Stat label="People looked at" value={num(d.runs.inspected)} note="people" />
              <Stat label="Skipped" value={num(d.runs.skipped)} note="not due, already done or off" />
              <Stat label="Failed" value={num(d.runs.failed)} note="people" />
              <Stat label="Items written" value={num(d.runs.items)} note="items" />
              <Stat label="Typical run" value={ms(d.runs.median_ms)} note={d.runs.longest_ms ? `longest ${ms(d.runs.longest_ms)}` : null} />
            </div>
            <p className="m-0 mt-3 text-body-sm text-muted">
              {num(d.runs.pushed)} phone {d.runs.pushed === 1 ? "notification" : "notifications"} sent, {num(d.runs.over_budget)} {d.runs.over_budget === 1 ? "person" : "people"} cut short by the time budget, {num(d.runs.partial)} {d.runs.partial === 1 ? "run" : "runs"} that stopped early. A run stops itself when more than 10% of the people it tried failed.
            </p>
            <div className="mt-4"><DailyBars rows={d.runs.daily.map((r) => ({ day: r.day, value: r.inspected, second: r.failed }))} unit="people" title={`People looked at each day, ${words}`} secondLabel="people who failed" /></div>
          </Panel>

          <Panel title="False-insight canary" id="canary-title" action={d.canary.latest ? <Pill tone={d.canary.alert ? "urgent" : "mint"}>{d.canary.alert ? `Above ${pct(d.canary.limit)}` : `Within ${pct(d.canary.limit)}`}</Pill> : <Pill tone="plain">Not run yet</Pill>}>
            <p className="m-0 mb-3 text-body">{canarySentence(d.canary)}</p>
            <RateLine rows={d.canary.daily} limit={d.canary.limit} title={`False alarm rate each night, ${words} (shaded: 95% interval)`} />
            <p className="m-0 mt-3 text-body-sm text-muted">Every night the real daily look runs, inside the live code, on 200 generated people with nothing planted. Any link or change it reports for them is false. The link gate in force is {d.link_gate_t} (the shipped value is 3.6; a higher number is stricter).</p>
          </Panel>

          <ReactionTable title="What people did with items, by kind" id="kinds-title" rows={d.items.kinds} window={d.items.window_days} />
          <ReactionTable title="What people did with items, by area" id="areas-title" rows={d.items.areas} window={d.items.window_days} />

          <Panel title="Phone notifications and opting out" id="push-title">
            <div className="grid grid-cols-1 divide-y divide-line overflow-hidden rounded-2xl border border-line sm:grid-cols-3 sm:divide-x sm:divide-y-0">
              <Stat label={`Sent, ${words}`} value={num(d.runs.pushed)} note="notifications from the daily look" />
              <Stat label={`Opened Today the same day, last ${d.prefs.push?.window_days ?? 14} days`} value={d.prefs.push ? pct(d.prefs.push.rate) : NONE}
                note={d.prefs.push ? (d.prefs.push.interval ? ratePhrase(d.prefs.push.rate, d.prefs.push.interval) : `${num(d.prefs.push.days)} notification days`) : SMALL_GROUP} />
              <Stat label={`Turned the daily look off, last ${d.prefs.window_days} days`} value={d.prefs.opt_out ? pct(d.prefs.opt_out.rate) : NONE}
                note={d.prefs.opt_out ? ratePhrase(d.prefs.opt_out.rate, d.prefs.opt_out.interval) : SMALL_GROUP} />
            </div>
            <p className="m-0 mt-3 text-body-sm text-muted">Bubbles does not track notification taps (no analytics). Opened the same day means the person opened Today on a day they were sent one, which is the closest honest signal. A group needs {MIN_GROUP} people.</p>
          </Panel>

          <Panel title="Does Bubbles guess right? Record per link" id="ledger-title">
            <p className="m-0 mb-3 text-body-sm text-muted">Each person&apos;s guesses are checked against what they logged afterwards. Pooled over everyone with at least {MIN_GROUP} people on that link. Earned means right 65% of 6 or more times for that person.</p>
            <div className="overflow-x-auto">
              <table className="w-full border-collapse">
                <caption className="sr-only">Guess record per link</caption>
                <thead><tr><th scope="col" className={TH}>Link</th><th scope="col" className={TH}>People</th><th scope="col" className={TH}>Right</th><th scope="col" className={TH}>Share right</th><th scope="col" className={TH}>Earned / doubted</th></tr></thead>
                <tbody>
                  {d.ledger.map((r) => r.suppressed ? (
                    <tr key={r.link}><th scope="row" className={`${TD} text-left font-extrabold`}>{r.label}</th><td colSpan={4} className={`${TD} text-muted`}>{SMALL_GROUP}</td></tr>
                  ) : (
                    <tr key={r.link}>
                      <th scope="row" className={`${TD} text-left font-extrabold`}>{r.label}</th>
                      <td className={`${TD} tabular-nums`}>{num(r.people)} people</td>
                      <td className={`${TD} tabular-nums`}>{num(r.right)} of {num(r.of)} guesses</td>
                      <td className={`${TD} min-w-[11rem]`}>{r.interval ? <><IntervalBar rate={r.rate} interval={r.interval} label={ratePhrase(r.rate, r.interval)} /><span className="mt-1 block tabular-nums">{ratePhrase(r.rate, r.interval)}</span></> : <span className="text-muted">{ratePhrase(null, null)}</span>}</td>
                      <td className={`${TD} tabular-nums`}>{num(r.earned_people)} / {num(r.doubted_people)} people</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Panel>
          <p className="m-0 text-body-sm text-muted">
            Counts refreshed {new Date(d.counts_at).toLocaleTimeString("en-GB", { hour12: false })}, at most every 10 minutes. Source of nightly numbers: {d.source === "stored" ? "saved logs" : "memory only, lost on restart"}
            {d.items.capped ? ". The scan hit its row limit, so counts may be low." : "."}
          </p>
        </>
      )}
    </LoadState>
  );
}
