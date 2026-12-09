"use client";

// Wording: every fixed wording the daily look can say, where it is used, how useful people find it (groups of 20 or more) and a kill switch.
// The words themselves are changed in code, through a pull request (copy rules and clinical review apply). Pausing is audited with a reason.

import { useState } from "react";
import { BTN_PRIMARY, BTN_SECONDARY } from "../../components/hub/HubKit";
import { responseFailure } from "../../lib/api";
import { humanize, num } from "./format";
import { MIN_GROUP, SMALL_GROUP, ratePhrase, type Cell } from "./insights";
import { LoadState, Panel, Pill, useAdmin, useAdminQuery } from "./kit";

type Key = { key: string; kind: string; area: string | null; where: string; label: string; pausable: boolean; paused: boolean; key_paused: boolean; kind_paused: boolean; usage: Cell | null };
type View = { window_days: number; kinds: { kind: string; paused: boolean; usage: Cell | null }[]; keys: Key[] };

const TH = "whitespace-nowrap px-3 py-2 text-left text-label text-ink-soft";
const TD = "border-t border-line px-3 py-3 align-top text-body-sm";

function Usage({ cell, window }: { cell: Cell | null; window: number }) {
  if (!cell) return <span className="text-muted">Not shown in the last {window} days</span>;
  if (cell.suppressed) return <span className="text-muted">{SMALL_GROUP}</span>;
  return <span className="tabular-nums">{ratePhrase(cell.rate, cell.interval)}<span className="block text-muted">{num(cell.people)} people, last {window} days</span></span>;
}

export function WordingPanel() {
  const { adminFetch } = useAdmin();
  const [state, reload] = useAdminQuery<View>("/admin/wording");
  const [asking, setAsking] = useState<{ key: string; value: boolean; label: string } | null>(null);
  const [reason, setReason] = useState("");
  const [error, setError] = useState<string | null>(null);

  const apply = async () => {
    if (!asking) return;
    const res = await adminFetch("/admin/settings", { method: "PUT", body: JSON.stringify({ key: asking.key, value: asking.value, reason: reason.trim() }) });
    if (res.ok) { setAsking(null); setReason(""); setError(null); reload(); } else setError((await responseFailure(res)).message);
  };
  const toggle = (key: string, paused: boolean, label: string) => { setAsking({ key, value: !paused, label }); setReason(""); setError(null); };

  return (
    <Panel title="Wording" id="wording-title">
      <p className="m-0 mb-4 text-body-sm text-muted">Each line below is fixed text that Bubbles may say in For you. You can pause a whole kind or one wording if people stop finding it useful or it needs a second look. Pausing is audited and can be undone. The words themselves change only in code, through a pull request. The care item for a symptom that keeps coming back is the safety net and cannot be paused here. A rate needs {MIN_GROUP} people.</p>
      {asking && (
        <form className="mb-4 flex flex-wrap items-end gap-3 rounded-2xl bg-tint-sun px-4 py-3 text-body-sm text-bubbles-sun-deep" onSubmit={(e) => { e.preventDefault(); void apply(); }}>
          <label className="min-w-[14rem] flex-1 font-bold">{asking.value ? "Pause" : "Turn back on"}: {asking.label}. Why?
            <input value={reason} onChange={(e) => setReason(e.target.value)} maxLength={120} minLength={3} required autoFocus className="mt-1 block min-h-[44px] w-full rounded-2xl border border-line bg-surface px-3 font-normal text-ink" />
          </label>
          <button type="submit" className={BTN_PRIMARY} disabled={reason.trim().length < 3}>{asking.value ? "Pause it" : "Turn on"}</button>
          <button type="button" className={BTN_SECONDARY} onClick={() => setAsking(null)}>Cancel</button>
          {error && <span role="alert" className="w-full text-bubbles-urgent">{error}</span>}
        </form>
      )}
      <LoadState state={state} title="Couldn't load the wording" retry={reload} rows={6}>
        {(d) => (
          <div className="space-y-6">
            <section aria-label="Kinds">
              <h3 className="m-0 mb-2 text-label text-ink-soft">Kinds (a kill switch for all wordings of one kind)</h3>
              <ul className="m-0 grid list-none gap-2 p-0 sm:grid-cols-3">
                {d.kinds.map((k) => (
                  <li key={k.kind} className="rounded-2xl border border-line p-4 text-body-sm">
                    <p className="m-0 font-extrabold">{humanize(k.kind)}s</p>
                    <p className="m-0 mb-2"><Usage cell={k.usage} window={d.window_days} /></p>
                    <button type="button" role="switch" aria-checked={!k.paused} onClick={() => toggle(`kind_paused.${k.kind}`, k.paused, `all ${k.kind} items`)}
                      className={`min-h-[44px] rounded-full border px-4 font-extrabold ${k.paused ? "border-line bg-surface text-ink-soft" : "border-bubbles-grape bg-tint-grape text-bubbles-grape-deep"}`}>{k.paused ? "Paused" : "Running"}</button>
                  </li>
                ))}
              </ul>
            </section>
            <section aria-label="Every wording">
              <h3 className="m-0 mb-2 text-label text-ink-soft">Every wording ({d.keys.length})</h3>
              <div className="overflow-x-auto">
                <table className="w-full border-collapse">
                  <caption className="sr-only">Every fixed wording</caption>
                  <thead><tr><th scope="col" className={TH}>Wording</th><th scope="col" className={TH}>Where it is used</th><th scope="col" className={TH}>Found useful</th><th scope="col" className={TH}>State</th></tr></thead>
                  <tbody>
                    {d.keys.map((k) => (
                      <tr key={k.key}>
                        <th scope="row" className={`${TD} text-left font-extrabold`}>{k.label}<span className="block font-normal text-muted">{humanize(k.kind)}{k.area ? `, ${k.area}` : ""} · <span className="font-mono">{k.key}</span></span></th>
                        <td className={TD}>{k.where}</td>
                        <td className={TD}><Usage cell={k.usage} window={d.window_days} /></td>
                        <td className={TD}>
                          {!k.pausable ? <Pill tone="mint">Always on</Pill> : k.kind_paused ? <Pill tone="plain">Paused with its kind</Pill> : (
                            <button type="button" role="switch" aria-checked={!k.key_paused} aria-label={`${k.label}: ${k.key_paused ? "paused" : "running"}`} onClick={() => toggle(`wording_paused.${k.key}`, k.key_paused, k.label)}
                              className={`min-h-[44px] rounded-full border px-4 font-extrabold ${k.key_paused ? "border-line bg-surface text-ink-soft" : "border-bubbles-grape bg-tint-grape text-bubbles-grape-deep"}`}>{k.key_paused ? "Paused" : "Running"}</button>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>
          </div>
        )}
      </LoadState>
    </Panel>
  );
}
