"use client";

// Settings, Privacy and data: "Let Bubbles look over my logs each day". On by default. It is Bubbles reading the person's own logs for their own
// "For you" cards (no new consent purpose); off stops the daily look and removes the cards it wrote.

import { useEffect, useState } from "react";
import { useApi } from "../Providers";
import { useBubblesQuery } from "../hub/HubKit";
import { readInbox } from "../../app/dashboard/dashboard/inbox";

export function DailyLookRow({ rowClass }: { rowClass: string }) {
  const { fetchBubbles } = useApi();
  const [query] = useBubblesQuery<unknown>("/me/inbox");
  const [on, setOn] = useState<boolean | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    if (query.status === "ready") setOn(readInbox(query.data)?.enabled ?? null);
  }, [query]);

  if (on === null) return null;

  async function toggle() {
    setBusy(true);
    setError("");
    try {
      const response = await fetchBubbles("/me/inbox/prefs", { method: "PUT", body: JSON.stringify({ enabled: !on }) });
      if (!response.ok) throw new Error("save failed");
      setOn(!on);
    } catch {
      setError("Couldn't change this right now. Try again.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className={rowClass}>
      <dt className="min-w-0 max-w-[26rem] font-bold text-ink">
        <span id="look-label">Let Bubbles look over my logs each day</span>
        <span id="look-hint" className="block text-body-sm font-normal text-muted">
          Once a day it reads your own logs and puts a few explained notes in For you on Today. Nothing leaves your account, and no model is used. Off removes them.
        </span>
        {error && <span role="alert" className="block text-body-sm font-bold text-bubbles-pink-deep">{error}</span>}
      </dt>
      <dd className="m-0">
        <button
          type="button"
          role="switch"
          aria-checked={on}
          aria-labelledby="look-label"
          aria-describedby="look-hint"
          disabled={busy}
          onClick={() => void toggle()}
          className="bubbles-press inline-flex min-h-[44px] items-center gap-3 rounded-full px-1"
        >
          <span className="text-body-sm font-bold text-muted">{on ? "On" : "Off"}</span>
          <span aria-hidden="true" className={`relative block h-7 w-12 rounded-full border transition-colors ${on ? "border-bubbles-pink-ink bg-bubbles-pink-ink" : "border-ink-faint bg-surface"}`}>
            <span className={`absolute left-0 top-1 block h-4 w-4 rounded-full transition-transform motion-reduce:transition-none ${on ? "translate-x-6 bg-surface" : "translate-x-1 bg-ink-faint"}`} />
          </span>
        </button>
      </dd>
    </div>
  );
}
