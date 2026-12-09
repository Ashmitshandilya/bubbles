"use client";

// The alert banner shown above every console tab: one line per alert that is on now, each opening the tab it is about.
// Alerts come from GET /admin/alerts (plain rules over technical numbers, never a person's data) and are asked again every minute.

import { useAdmin, useAdminQuery } from "./kit";
import { PILL_TONE } from "./format";
import { alertTab, type Alert } from "./insights";

type Alerts = { alerts: Alert[]; phone: boolean };

export function AlertsStrip() {
  const { openTab } = useAdmin();
  const [state] = useAdminQuery<Alerts>("/admin/alerts", 60);
  if (state.status !== "ready" || state.data.alerts.length === 0) return null;
  return (
    <section aria-label="Alerts" className="mb-5 space-y-2">
      {state.data.alerts.map((a) => (
        <div key={a.id} role={a.level === "fail" ? "alert" : "status"}
          className={`flex flex-wrap items-center gap-x-3 gap-y-1 rounded-2xl px-4 py-3 ${a.level === "fail" ? PILL_TONE.urgent : PILL_TONE.sun}`}>
          <p className="m-0 min-w-0 flex-1 text-body-sm font-extrabold">{a.text}</p>
          <button type="button" onClick={() => openTab(alertTab(a.tab))} className="min-h-[44px] shrink-0 text-body-sm font-extrabold underline underline-offset-4">
            Open {a.level === "fail" ? "now" : "it"}
          </button>
        </div>
      ))}
    </section>
  );
}
