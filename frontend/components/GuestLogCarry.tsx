"use client";

// Saves a guest's first log (app/lib/guest-log.ts) into the account once they are signed in, then says what it saved. Mounted in the app
// bar, so it runs on whichever signed-in page they reach first. Anything that doesn't save goes back into the page's memory and is tried
// again on the next page; nothing is ever written to the device.

import { useEffect, useState } from "react";
import { guestPending, putBackGuest, takeGuest } from "../app/lib/guest-log";
import { useApi, useAuth } from "./Providers";

export function GuestLogCarry() {
  const { session } = useAuth();
  const { fetchBubbles } = useApi();
  const [said, setSaid] = useState("");

  useEffect(() => {
    if (!session || !guestPending().length) return;
    const entries = takeGuest();
    let alive = true;
    void (async () => {
      const saved: string[] = [];
      const failed = [];
      for (const e of entries) {
        try {
          const response = await fetchBubbles(e.path, { method: "POST", body: JSON.stringify(e.body) });
          if (!response.ok) throw new Error(String(response.status));
          saved.push(e.said);
        } catch {
          failed.push(e);
        }
      }
      if (failed.length) putBackGuest(failed);
      if (alive && saved.length) setSaid(`Saved your first log from before you signed up: ${saved.join(" and ")}.`);
    })();
    return () => { alive = false; };
  }, [session, fetchBubbles]);

  useEffect(() => {
    if (!said) return;
    const t = window.setTimeout(() => setSaid(""), 8000);
    return () => window.clearTimeout(t);
  }, [said]);

  return (
    <p role="status" className={said ? "mx-auto max-w-content px-4 py-2 text-body-sm font-semibold text-ink sm:px-8" : "sr-only"}>{said}</p>
  );
}
