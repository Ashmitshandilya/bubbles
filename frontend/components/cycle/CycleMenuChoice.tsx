"use client";

// Cycle in this person's menu, whatever body setup recorded: on /cycle as a short card when it is off, and in Settings as a row.
// PUT /experience/cycle saves the choice on the server; no cycle data is touched either way.

import { useRef, useState } from "react";
import { useApi, useExperience } from "../Providers";
import { BTN_PRIMARY } from "../hub/HubKit";

/** The choice shows the moment it is tapped; the server's answer (and the menu's refresh) follows behind it, and a failure puts the
 *  old choice back with a line saying so. Nothing is disabled while it saves. */
function useCycleChoice() {
  const { fetchBubbles } = useApi();
  const { experience, refresh } = useExperience();
  const [picked, setPicked] = useState<boolean | null>(null);
  const [error, setError] = useState("");
  const latest = useRef(0);
  const saved = experience?.cycleVisible !== false;
  const on = picked ?? saved;
  async function set(shown: boolean) {
    const tap = ++latest.current;
    setPicked(shown);
    setError("");
    try {
      const response = await fetchBubbles("/experience/cycle", { method: "PUT", body: JSON.stringify({ shown }) });
      if (!response.ok) throw new Error(String(response.status));
      await refresh();
      if (tap === latest.current) setPicked(null);
    } catch {
      if (tap === latest.current) { setPicked(null); setError("That didn't save. Please try again."); }
    }
  }
  return { known: experience !== null, on, error, set };
}

/** On /cycle: says it is off and turns it on in a tap. Nothing when it is already on or not known yet. */
export function CycleOffCard() {
  const choice = useCycleChoice();
  if (!choice.known || choice.on) return null;
  return (
    <section aria-labelledby="cycle-off-title" className="app-card mb-5 flex flex-col gap-3">
      <h2 id="cycle-off-title" className="m-0 font-display text-h3 text-ink">Track my cycle</h2>
      <p className="m-0 text-body-sm text-ink-soft">Cycle is off in your menu. Turn it on to see it on Today, in Spaces and in Talk. You can turn it off again in Settings.</p>
      <button type="button" className={`${BTN_PRIMARY} self-start`} onClick={() => void choice.set(true)}>Turn on</button>
      {choice.error && <p role="alert" className="m-0 text-body-sm font-semibold text-bubbles-urgent">{choice.error}</p>}
    </section>
  );
}

/** Settings > Privacy and data: Cycle on or off, as two pills like Appearance. */
export function CycleMenuRow({ rowClass }: { rowClass: string }) {
  const choice = useCycleChoice();
  if (!choice.known) return null;
  return (
    <div className={rowClass}>
      <dt className="min-w-0 max-w-[26rem] font-bold text-ink">
        <span id="cycle-menu-label">Cycle tracking</span>
        <span id="cycle-menu-hint" className="block text-body-sm font-normal text-muted">{choice.error || "Shows Cycle on Today, in Spaces and in Talk. Turning it off keeps what you logged."}</span>
      </dt>
      <dd className="m-0">
        <div role="radiogroup" aria-labelledby="cycle-menu-label" aria-describedby="cycle-menu-hint" className="flex flex-wrap gap-2">
          {[true, false].map((shown) => (
            <button key={String(shown)} type="button" role="radio" aria-checked={choice.on === shown} onClick={() => choice.on !== shown && void choice.set(shown)}
              className={`min-h-[44px] rounded-full border-2 px-4 text-body-sm font-bold ${choice.on === shown ? "border-brand bg-brand-muted text-bubbles-pink-deep" : "border-line-strong text-ink hover:border-bubbles-grape"}`}>
              {shown ? "On" : "Off"}
            </button>
          ))}
        </div>
      </dd>
    </div>
  );
}
