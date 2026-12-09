"use client";

// Insight lab: pick a generated person and see exactly what Bubbles would say, with the settings in force and with a proposed change side by side.
// Read-only and synthetic: nothing is saved here (saving is Settings, with a reason) and no real person is ever shown.

import { useState } from "react";
import { BTN_PRIMARY } from "../../components/hub/HubKit";
import { responseFailure } from "../../lib/api";
import { humanize } from "./format";
import { Empty, LoadState, Panel, Pill, useAdmin, useAdminQuery } from "./kit";

type Persona = { id: string; family: string; label: string; expects: string[]; people_like_this: number; sensitive: boolean };
type Row = { ref: string; key: string; kind: string; area: string | null; text: string; why: { evidence?: string; sure?: string; note?: string } | null; options: string[]; chosen: boolean };
type View = {
  settings: { link_gate_t: number; inbox_items: number; paused_kinds: string[]; paused_keys: string[] };
  lede: { kind: string; text: string };
  links: { id: string; text: string; strength: string | null; status: string | null; says_it: boolean }[];
  chosen: Row[]; also_considered: Row[]; question: Row | null;
};
type Result = { persona: { id: string; label: string; expects: string[]; day: string }; current: View; proposed: View | null };

function Column({ title, view }: { title: string; view: View }) {
  const paused = [...view.settings.paused_kinds.map((k) => `all ${k} items`), ...view.settings.paused_keys];
  return (
    <section aria-label={title} className="min-w-0 rounded-2xl border border-line p-4">
      <h3 className="m-0 mb-1 font-display text-h4">{title}</h3>
      <p className="m-0 mb-3 text-body-sm text-muted">
        Link gate {view.settings.link_gate_t}, up to {view.settings.inbox_items} {view.settings.inbox_items === 1 ? "item" : "items"} a day{paused.length ? `, paused: ${paused.join(", ")}` : ""}.
      </p>
      <p className="m-0 text-label text-ink-soft">Today&apos;s opening line ({humanize(view.lede.kind)})</p>
      <p className="m-0 mb-4 text-body">{view.lede.text}</p>
      <p className="m-0 mb-2 text-label text-ink-soft">In For you ({view.chosen.length})</p>
      {view.chosen.length === 0 ? <Empty>Nothing would be said.</Empty> : (
        <ol className="m-0 mb-4 list-none space-y-2 p-0">
          {view.chosen.map((r) => (
            <li key={r.ref} className="rounded-2xl bg-blush px-4 py-3 text-body-sm">
              <span className="mb-1 flex flex-wrap items-center gap-2"><Pill tone={r.kind === "care" ? "sun" : r.kind === "question" ? "grape" : "sky"}>{humanize(r.kind)}</Pill><span className="text-muted">{r.key}</span></span>
              <span className="block">{r.text}</span>
              {r.options.length > 0 && <span className="mt-1 block text-muted">Choices: {r.options.join(", ")}</span>}
              {r.why?.evidence && <span className="mt-1 block text-muted">Why: {r.why.evidence}</span>}
            </li>
          ))}
        </ol>
      )}
      {view.question && <p className="m-0 mb-4 text-body-sm"><span className="font-extrabold">The question asked: </span>{view.question.text}</p>}
      <p className="m-0 mb-2 text-label text-ink-soft">Links in this person&apos;s logs ({view.links.filter((l) => l.says_it).length} said out loud of {view.links.length} found)</p>
      {view.links.length === 0 ? <Empty>No links found.</Empty> : (
        <ul className="m-0 mb-4 list-none space-y-1 p-0 text-body-sm">
          {view.links.map((l) => <li key={l.id}><Pill tone={l.says_it ? "mint" : "plain"}>{l.says_it ? "Said" : "Held back"}</Pill> <span className="ml-1">{l.text}</span></li>)}
        </ul>
      )}
      {view.also_considered.length > 0 && (
        <details>
          <summary className="min-h-[44px] cursor-pointer py-2 text-body-sm font-extrabold">Also considered, not chosen today ({view.also_considered.length})</summary>
          <ul className="m-0 list-none space-y-1 p-0 text-body-sm text-muted">{view.also_considered.map((r) => <li key={r.ref}>{humanize(r.kind)}: {r.text}</li>)}</ul>
        </details>
      )}
    </section>
  );
}

export function LabPanel() {
  const { adminFetch } = useAdmin();
  const [list, reload] = useAdminQuery<{ personas: Persona[] }>("/admin/lab/personas");
  const [persona, setPersona] = useState("");
  const [gate, setGate] = useState("");
  const [items, setItems] = useState("");
  const [pausedKind, setPausedKind] = useState("");
  const [result, setResult] = useState<Result | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const run = async (id: string) => {
    setBusy(true);
    setError(null);
    const proposed: Record<string, number | boolean> = {};
    if (gate.trim()) proposed.link_gate_t = Number(gate);
    if (items) proposed.inbox_items = Number(items);
    if (pausedKind) proposed[`kind_paused.${pausedKind}`] = true;
    try {
      const res = await adminFetch("/admin/lab/run", { method: "POST", body: JSON.stringify({ persona: id, proposed: Object.keys(proposed).length ? proposed : null }) });
      if (res.ok) setResult((await res.json()) as Result);
      else setError((await responseFailure(res)).message);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Bubbles did not answer.");
    }
    setBusy(false);
  };

  return (
    <>
      <Panel title="Insight lab" id="lab-title">
        <p className="m-0 mb-4 text-body-sm text-muted">Generated people with a known truth. See what Bubbles would say to each, and try a proposed setting beside the one in force. Nothing here is saved and no real person is shown.</p>
        <LoadState state={list} title="Couldn't load the generated people" retry={reload}>
          {(d) => (
            <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); if (persona) void run(persona); }}>
              <fieldset className="m-0 border-0 p-0">
                <legend className="mb-2 text-label text-ink-soft">Choose a person</legend>
                <div className="grid gap-2 sm:grid-cols-2">
                  {d.personas.map((p) => (
                    <label key={p.id} className={`flex min-h-[44px] cursor-pointer items-start gap-3 rounded-2xl border px-4 py-3 text-body-sm ${persona === p.id ? "border-bubbles-grape bg-tint-grape" : "border-line"}`}>
                      <input type="radio" name="persona" value={p.id} checked={persona === p.id} onChange={() => setPersona(p.id)} className="mt-1" />
                      <span>{p.label}<span className="block text-muted">{p.people_like_this} generated {p.people_like_this === 1 ? "person" : "people"} like this</span></span>
                    </label>
                  ))}
                </div>
              </fieldset>
              <fieldset className="m-0 border-0 p-0 pt-5">
                <legend className="mb-2 text-label text-ink-soft">Try a proposed setting (optional, leave empty for the settings in force)</legend>
                <div className="grid gap-3 sm:grid-cols-3">
                  <label className="text-body-sm">Link gate (3.6 to 6, higher is stricter)
                    <input inputMode="decimal" value={gate} onChange={(e) => setGate(e.target.value)} placeholder="in force" className="mt-1 block min-h-[44px] w-full rounded-2xl border border-line bg-surface px-3" />
                  </label>
                  <label className="text-body-sm">Items a day
                    <select value={items} onChange={(e) => setItems(e.target.value)} className="mt-1 block min-h-[44px] w-full rounded-2xl border border-line bg-surface px-3">
                      <option value="">in force</option><option value="1">1</option><option value="2">2</option><option value="3">3</option>
                    </select>
                  </label>
                  <label className="text-body-sm">Pause a kind
                    <select value={pausedKind} onChange={(e) => setPausedKind(e.target.value)} className="mt-1 block min-h-[44px] w-full rounded-2xl border border-line bg-surface px-3">
                      <option value="">none</option><option value="insight">Insights</option><option value="question">Questions</option><option value="milestone">Milestones</option>
                    </select>
                  </label>
                </div>
              </fieldset>
              <button type="submit" className={BTN_PRIMARY} disabled={!persona || busy}>{busy ? "Working…" : "Show what Bubbles would say"}</button>
              {error && <p role="alert" className="m-0 text-body-sm text-bubbles-urgent">{error}</p>}
            </form>
          )}
        </LoadState>
      </Panel>
      {result && (
        <Panel title={`${result.persona.label}`} id="lab-result-title" action={<Pill tone="plain">Generated, not a real person</Pill>}>
          {result.persona.expects.length > 0 && <p className="m-0 mb-3 text-body-sm text-muted">Planted truth: {result.persona.expects.join(", ")}.</p>}
          <div className={`grid gap-4 ${result.proposed ? "lg:grid-cols-2" : ""}`}>
            <Column title={result.proposed ? "Settings in force" : "What Bubbles would say"} view={result.current} />
            {result.proposed && <Column title="With the proposed setting" view={result.proposed} />}
          </div>
        </Panel>
      )}
    </>
  );
}
