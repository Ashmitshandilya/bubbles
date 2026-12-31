"use client";

// The year's focus map: the areas of life the person picked, drawn around the year like a mind map, with their own short notes listed under
// it. The drawing is a picture only; the list under it carries the same words for screen readers and small screens.

import { useState } from "react";
import { useApi } from "../../components/Providers";
import { useBubblesQuery } from "../../components/hub/HubKit";
import { SafetyCard } from "../../components/wellness/ui";
import type { SafetyResponse } from "../lib/wellness-types";
import { useHashTarget } from "../lib/hash-target";
import { nodePlaces } from "./map";

interface Area { area: string; label: string; notes: string[] }
interface Focus {
  year: number; starts_later: boolean; areas: Area[]; offered: { area: string; label: string }[];
  max_areas: number; max_notes: number; note_max: number; safety?: SafetyResponse | null;
}

export function FocusMap() {
  const [query, reload] = useBubblesQuery<Focus>("/me/focus");
  const { fetchBubbles } = useApi();
  const [draft, setDraft] = useState<Area[] | null>(null);
  const [saving, setSaving] = useState(false);
  const [problem, setProblem] = useState("");
  const [safety, setSafety] = useState<SafetyResponse | null>(null);

  useHashTarget("focus-title", query.status === "ready");
  if (query.status === "error") return <section className="app-card focus"><p className="habits-note">Your focus map couldn&apos;t load. Please try again in a moment.</p></section>;
  if (query.status !== "ready") return <section className="app-card focus" aria-busy="true"><div className="focus-wait" /></section>;
  const data = query.data;
  const editing = draft ?? (data.areas.length ? null : []);

  function toggle(area: string, label: string) {
    setDraft((d) => {
      const list = d ?? [];
      if (list.some((a) => a.area === area)) return list.filter((a) => a.area !== area);
      return list.length >= data.max_areas ? list : [...list, { area, label, notes: [] }];
    });
  }

  function note(area: string, i: number, value: string) {
    setDraft((d) => (d ?? []).map((a) => {
      if (a.area !== area) return a;
      const notes = [...a.notes];
      notes[i] = value;
      return { ...a, notes };
    }));
  }

  async function save(list: Area[]) {
    setSaving(true);
    setProblem("");
    try {
      const areas = list.map((a) => ({ area: a.area, notes: a.notes.filter((n) => n.trim()) }));
      const response = await fetchBubbles("/me/focus", { method: "PUT", body: JSON.stringify({ areas }) });
      if (!response.ok) throw new Error(String(response.status));
      const body = (await response.json()) as Focus;
      if (body.safety) return setSafety(body.safety);
      setDraft(null);
      reload();
    } catch {
      setProblem("Your focus map didn't save. What you wrote is still here.");
    } finally {
      setSaving(false);
    }
  }

  const shown = editing ?? data.areas;
  return (
    <section aria-labelledby="focus-title" className="app-card focus">
      <div className="habits-head">
        <h2 id="focus-title" className="pearl-eyebrow">Focus for {data.year}</h2>
        {!editing && <button type="button" className="pearl-link" onClick={() => setDraft(data.areas.map((a) => ({ ...a, notes: [...a.notes] })))}>Edit</button>}
      </div>
      {data.starts_later && <p className="habits-note">Plan it now. It becomes this year&apos;s map on 1 January.</p>}
      {safety && <SafetyCard response={safety} onClose={() => setSafety(null)} />}

      {/* The map grows as areas are picked; with none yet there is nothing to draw, so the chips come first. */}
      {shown.length > 0 && <MapPicture year={data.year} areas={shown} />}

      {editing ? (
        <form className="focus-form" onSubmit={(e) => { e.preventDefault(); void save(editing); }}>
          <fieldset className="focus-pick">
            <legend className="habits-note">Pick up to {data.max_areas} areas for the year.</legend>
            <div className="focus-chips">
              {data.offered.map((o) => {
                const on = editing.some((a) => a.area === o.area);
                return (
                  <button key={o.area} type="button" className="focus-chip bubbles-press" aria-pressed={on} data-area={o.area}
                    disabled={!on && editing.length >= data.max_areas} onClick={() => toggle(o.area, o.label)}>{o.label}</button>
                );
              })}
            </div>
          </fieldset>
          {editing.map((a) => (
            <fieldset key={a.area} className="focus-notes" data-area={a.area}>
              <legend>{a.label}</legend>
              {Array.from({ length: data.max_notes }, (_, i) => (
                <input key={i} value={a.notes[i] ?? ""} maxLength={data.note_max} onChange={(e) => note(a.area, i, e.target.value)}
                  aria-label={`${a.label}, note ${i + 1}`} placeholder={i === 0 ? "One thing, in your words" : "Another (optional)"} />
              ))}
            </fieldset>
          ))}
          {problem && <p role="alert" className="habits-line">{problem}</p>}
          <div className="habits-actions">
            <button type="submit" className="day-ring-next bubbles-press" disabled={saving || !editing.length}>{saving ? "Saving…" : "Save focus"}</button>
            {data.areas.length > 0 && <button type="button" className="pearl-link" onClick={() => { setDraft(null); setProblem(""); }}>Cancel</button>}
          </div>
        </form>
      ) : (
        <ul className="focus-list" data-private>
          {data.areas.map((a) => (
            <li key={a.area} data-area={a.area}>
              <span className="focus-area">{a.label}</span>
              {a.notes.length ? <span className="focus-said">{a.notes.join(" · ")}</span> : <span className="focus-said focus-empty">No notes yet</span>}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

function MapPicture({ year, areas }: { year: number; areas: { area: string; label: string }[] }) {
  const places = nodePlaces(areas.map((a) => a.label));
  const label = `Focus map for ${year}: ${areas.map((a) => a.label).join(", ")}.`;
  return (
    <svg className="focus-map" viewBox="0 0 360 240" role="img" aria-label={label} data-private>
      {places.map((p, i) => <line key={`l${areas[i].area}`} x1={180} y1={120} x2={p.x} y2={p.y} className="focus-branch" />)}
      <circle cx={180} cy={120} r={34} className="focus-core" />
      <text x={180} y={126} textAnchor="middle" className="focus-year">{year}</text>
      {places.map((p, i) => (
        <g key={areas[i].area} className="focus-node" data-area={areas[i].area}>
          <rect x={p.x - p.w / 2} y={p.y - 15} width={p.w} height={30} rx={15} />
          <text x={p.x} y={p.y + 4.5} textAnchor="middle">{areas[i].label}</text>
        </g>
      ))}
    </svg>
  );
}
