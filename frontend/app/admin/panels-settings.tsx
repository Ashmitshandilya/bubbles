"use client";

// Settings 2: grouped, typed and bounded settings, each with what it changes, a preview where one can be worked out, a reason on every change,
// its history and a one-click undo. The server enforces every bound again (backend/admin_settings.py); this page only helps to get it right first time.
// Not here by design: secrets, safety and clinical rules, consent wording, sign-in, the $0 AI switches.

import { useState } from "react";
import { BTN_PRIMARY, BTN_SECONDARY } from "../../components/hub/HubKit";
import { responseFailure } from "../../lib/api";
import { ago, eventSentence, shortId, type OpsEvent } from "./format";
import { inGroup, readDraft, valueWords, type Setting } from "./insights";
import { Empty, LoadState, Panel, useAdmin, useAdminQuery, type ChainStep } from "./kit";

type SettingsView = { settings: Setting[]; groups: string[]; persisted: boolean | null; chain: ChainStep[] };
type History = { changes: { at: string; by: string | null; old: unknown; new: unknown; reason: string | null; rolled_back: boolean }[] };
type EventsView = { events: OpsEvent[] };

function Row({ s, onChanged, providerNote }: { s: Setting; onChanged: () => void; providerNote: boolean }) {
  const { adminFetch } = useAdmin();
  const [draft, setDraft] = useState<string>(String(s.value));
  const [pending, setPending] = useState<boolean | number | string | null>(null);
  const [reason, setReason] = useState("");
  const [note, setNote] = useState<{ tone: "error" | "info"; text: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [history, setHistory] = useState<History["changes"] | null>(null);

  const call = async (path: string, init: RequestInit): Promise<Response | null> => {
    try { return await adminFetch(path, { ...init, ...({} as object) }); } catch (e) { setNote({ tone: "error", text: e instanceof Error ? e.message : "Bubbles did not answer." }); return null; }
  };
  const propose = (value: boolean | number | string) => { setPending(value); setNote(null); setReason(""); };
  const preview = async () => {
    const read = s.type === "bool" ? { value: pending as boolean } : readDraft(s, draft);
    if ("error" in read) return setNote({ tone: "error", text: read.error });
    setBusy(true);
    const res = await call("/admin/settings/preview", { method: "POST", body: JSON.stringify({ key: s.key, value: read.value }) });
    if (res) setNote(res.ok ? { tone: "info", text: ((await res.json()) as { text: string }).text } : { tone: "error", text: (await responseFailure(res)).message });
    setBusy(false);
  };
  const save = async () => {
    if (pending === null) return;
    setBusy(true);
    const res = await call("/admin/settings", { method: "PUT", body: JSON.stringify({ key: s.key, value: pending, reason: reason.trim() }) });
    if (res?.ok) { setPending(null); setNote(null); onChanged(); } else if (res) setNote({ tone: "error", text: (await responseFailure(res)).message });
    setBusy(false);
  };
  const undo = async () => {
    setBusy(true);
    const res = await call("/admin/settings/rollback", { method: "POST", body: JSON.stringify({ key: s.key, reason: "Undone from the console" }) });
    if (res?.ok) { setNote(null); onChanged(); } else if (res) setNote({ tone: "error", text: (await responseFailure(res)).message });
    setBusy(false);
  };
  const loadHistory = async (open: boolean) => {
    if (!open || history) return;
    const res = await call(`/admin/settings/history?key=${encodeURIComponent(s.key)}`, {});
    if (res?.ok) setHistory(((await res.json()) as History).changes);
  };
  const choose = () => {
    if (s.type === "bool") return;
    const read = readDraft(s, draft);
    if ("error" in read) return setNote({ tone: "error", text: read.error });
    if (read.value === s.value) return setNote({ tone: "info", text: "That is already the current value." });
    propose(read.value);
  };

  return (
    <li className="border-t border-line py-4 first:border-t-0">
      <div className="flex flex-wrap items-start gap-3">
        <div className="min-w-[14rem] flex-1">
          <p id={`label-${s.key}`} className="m-0 font-extrabold">{s.label}</p>
          {s.help && <p className="m-0 text-body-sm text-muted">{s.help}</p>}
          <p className="m-0 mt-1 text-body-sm">Now: <span className="font-extrabold">{providerNote ? (s.value ? "Paused" : "Running") : valueWords(s, s.value)}</span>
            <span className="text-muted">{s.changed ? ` · changed ${ago(s.updated_at)}${s.updated_by ? ` by ${shortId(s.updated_by)}` : ""}` : ` · default ${valueWords(s, s.default)}`}</span></p>
        </div>
        {s.type === "bool" ? (
          <button type="button" disabled={busy} onClick={() => propose(!(s.value as boolean))} aria-labelledby={`label-${s.key}`}
            className={`min-h-[44px] rounded-full border px-4 text-body-sm font-extrabold ${(providerNote ? s.value !== true : s.value === true) ? "border-bubbles-grape bg-tint-grape text-bubbles-grape-deep" : "border-line bg-surface text-ink-soft"}`}>
            {providerNote ? (s.value ? "Resume" : "Pause") : s.value ? "Turn off" : "Turn on"}
          </button>
        ) : (
          <form className="flex items-center gap-2" onSubmit={(e) => { e.preventDefault(); choose(); }}>
            {s.type === "enum" ? (
              <select value={draft} onChange={(e) => setDraft(e.target.value)} aria-label={s.label} className="min-h-[44px] max-w-[16rem] rounded-2xl border border-line bg-surface px-3 text-body-sm">
                {Object.entries(s.options ?? {}).map(([id, text]) => <option key={id} value={id}>{text}</option>)}
              </select>
            ) : (
              <input value={draft} onChange={(e) => setDraft(e.target.value)} aria-label={s.label} inputMode={s.type === "time" ? "text" : "decimal"} size={s.type === "time" ? 6 : 5}
                className="min-h-[44px] w-24 rounded-2xl border border-line bg-surface px-3" />
            )}
            <button type="submit" className={BTN_SECONDARY} disabled={busy}>Change</button>
          </form>
        )}
      </div>
      {pending !== null && (
        <form className="mt-3 flex flex-wrap items-end gap-3 rounded-2xl bg-tint-sun px-4 py-3 text-body-sm text-bubbles-sun-deep" onSubmit={(e) => { e.preventDefault(); void save(); }}>
          <label className="min-w-[14rem] flex-1 font-bold">Change to {providerNote ? (pending ? "paused" : "running") : valueWords(s, pending)}. Why?
            <input value={reason} onChange={(e) => setReason(e.target.value)} maxLength={120} required autoFocus className="mt-1 block min-h-[44px] w-full rounded-2xl border border-line bg-surface px-3 font-normal text-ink" />
          </label>
          {s.preview && <button type="button" className={BTN_SECONDARY} onClick={() => void preview()} disabled={busy}>Preview</button>}
          <button type="submit" className={BTN_PRIMARY} disabled={busy || reason.trim().length < 3}>Save change</button>
          <button type="button" className={BTN_SECONDARY} onClick={() => { setPending(null); setNote(null); }}>Cancel</button>
        </form>
      )}
      {pending === null && s.preview && s.type !== "bool" && (
        <button type="button" className="mt-2 min-h-[44px] text-body-sm font-extrabold text-bubbles-pink-ink" onClick={() => { const r = readDraft(s, draft); if ("error" in r) setNote({ tone: "error", text: r.error }); else { setPending(r.value); void (async () => { setBusy(true); const res = await call("/admin/settings/preview", { method: "POST", body: JSON.stringify({ key: s.key, value: r.value }) }); if (res) setNote(res.ok ? { tone: "info", text: ((await res.json()) as { text: string }).text } : { tone: "error", text: (await responseFailure(res)).message }); setBusy(false); })(); } }}>Preview this value</button>
      )}
      {note && <p role={note.tone === "error" ? "alert" : "status"} className={`m-0 mt-2 text-body-sm ${note.tone === "error" ? "text-bubbles-urgent" : "text-ink"}`}>{note.text}</p>}
      <div className="mt-1 flex flex-wrap items-center gap-4">
        {s.changed && <button type="button" className="min-h-[44px] text-body-sm font-extrabold text-bubbles-pink-ink" disabled={busy} onClick={() => void undo()}>Undo the last change</button>}
        <details onToggle={(e) => void loadHistory((e.currentTarget as HTMLDetailsElement).open)}>
          <summary className="min-h-[44px] cursor-pointer py-2.5 text-body-sm font-extrabold text-ink-soft">History</summary>
          {history === null ? <p className="m-0 text-body-sm text-muted">Loading…</p> : history.length === 0 ? <p className="m-0 text-body-sm text-muted">No changes in the last 90 days.</p> : (
            <ol className="m-0 mb-2 list-none space-y-1 p-0 text-body-sm">
              {history.map((h) => <li key={h.at}><span className="tabular-nums text-muted">{new Date(h.at).toLocaleString("en-GB", { hour12: false })}</span> {valueWords(s, h.old as never)} to {valueWords(s, h.new as never)}{h.rolled_back ? " (undone)" : ""}{h.reason ? `: ${h.reason}` : ""} <span className="text-muted">by {shortId(h.by)}</span></li>)}
            </ol>
          )}
        </details>
      </div>
    </li>
  );
}

export function SettingsPanel() {
  const { adminFetch } = useAdmin();
  const [settings, reload] = useAdminQuery<SettingsView>("/admin/settings");
  const [audit, reloadAudit] = useAdminQuery<EventsView>("/admin/audit?range=30d&limit=100");
  const [clearing, setClearing] = useState<"idle" | "asking" | "done">("idle");
  const [clearFailure, setClearFailure] = useState<string | null>(null);
  const changed = () => { reload(); reloadAudit(); };

  return (
    <>
      <Panel title="Settings" id="settings-title">
        <LoadState state={settings} title="Couldn't load settings" retry={reload} rows={5}>
          {(d) => (
            <div className="space-y-8">
              {d.persisted === false && <p className="m-0 rounded-2xl bg-tint-sky px-4 py-3 text-body-sm text-bubbles-sky-deep">Changes apply now but are not saved, so a restart resets them. Apply 20261013_bubbles_ops.sql to keep them.</p>}
              {d.chain.every((c) => c.paused) && <p role="alert" className="m-0 rounded-2xl bg-tint-urgent px-4 py-3 text-body-sm font-bold text-bubbles-urgent">Every provider is paused. Everyone gets the calm message.</p>}
              {d.groups.map((g) => (
                <section key={g} aria-labelledby={`group-${g}`}>
                  <h3 id={`group-${g}`} className="m-0 mb-1 font-display text-h4">{g}</h3>
                  <ul className="m-0 list-none p-0">
                    {inGroup(d.settings, g).map((s) => <Row key={`${s.key}-${String(s.value)}`} s={s} onChanged={changed} providerNote={s.key.startsWith("provider_paused.")} />)}
                  </ul>
                  {g === "Caches" && (
                    <div className="mt-3">
                      {clearing === "asking" ? (
                        <div className="flex flex-wrap items-center gap-2 rounded-2xl bg-tint-sun px-4 py-3 text-body-sm text-bubbles-sun-deep">
                          <span className="font-bold">Clear every server cache? The next requests will be a little slower.</span>
                          <button type="button" className={BTN_PRIMARY} onClick={async () => {
                            try {
                              const r = await adminFetch("/admin/cache/clear", { method: "POST" });
                              if (r.ok) setClearing("done"); else { setClearFailure((await responseFailure(r)).message); setClearing("idle"); }
                            } catch (e) { setClearFailure(e instanceof Error ? e.message : "Bubbles did not answer."); setClearing("idle"); }
                            reloadAudit();
                          }}>Yes, clear</button>
                          <button type="button" className={BTN_SECONDARY} onClick={() => setClearing("idle")}>Cancel</button>
                        </div>
                      ) : (
                        <div className="flex items-center gap-3">
                          <button type="button" className={BTN_SECONDARY} onClick={() => setClearing("asking")}>Clear all caches</button>
                          {clearing === "done" && <span className="text-body-sm text-muted">Cleared.</span>}
                          {clearFailure && clearing === "idle" && <span role="alert" className="text-body-sm text-bubbles-urgent">{clearFailure}</span>}
                        </div>
                      )}
                    </div>
                  )}
                </section>
              ))}
              <p className="m-0 text-body-sm text-muted">Secrets, safety rules, Safe Harbor and clinical numbers, consent wording, sign-in, the database rules and the paid or keyless AI switches cannot be changed here. Fixed wording changes in code. The share of people for each rollout is in Intelligence, and wording pauses are in the Wording tab.</p>
            </div>
          )}
        </LoadState>
      </Panel>
      <Panel title="Admin activity" id="audit-title">
        <LoadState state={audit} title="Couldn't load admin activity" retry={reloadAudit}>
          {(a) => a.events.length === 0 ? <Empty>No admin activity in the last 30 days.</Empty> : (
            <ol className="m-0 list-none divide-y-2 divide-line p-0">
              {a.events.map((e) => (
                <li key={`${e.seq ?? e.id}-${e.at}`} className="flex flex-wrap items-baseline gap-x-3 py-3 text-body-sm">
                  <span className="tabular-nums text-muted">{new Date(e.at).toLocaleString("en-GB", { hour12: false })}</span>
                  <span>{eventSentence(e)}</span>
                  {typeof e.data.actor === "string" && <span className="text-muted">by {shortId(e.data.actor)}</span>}
                </li>
              ))}
            </ol>
          )}
        </LoadState>
      </Panel>
    </>
  );
}
