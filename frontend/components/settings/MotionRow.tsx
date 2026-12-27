"use client";

// Settings > This device > Pause motion: the same switch as the landing page's (WCAG 2.2.2), remembered in this browser. It stops the
// floating bubbles, glows and entrances in the app; the look switch then changes without its sweep. The device's own Reduce motion
// setting does the same by itself.

import { useEffect, useState } from "react";
import { applyPaused, readPaused } from "../../app/lib/pause";

function storage(): Storage | null {
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

export function MotionRow({ rowClass }: { rowClass: string }) {
  const [paused, setPaused] = useState<boolean | null>(null);
  useEffect(() => setPaused(readPaused(storage())), []);
  if (paused === null) return null;
  const pick = (next: boolean) => setPaused(applyPaused(document.documentElement, next, true, storage()));
  return (
    <div className={rowClass}>
      <dt className="min-w-0 max-w-[26rem] font-bold text-ink">
        <span id="motion-label">Pause motion</span>
        <span id="motion-hint" className="block text-body-sm font-normal text-muted">Stops floating bubbles, glows and the sweep when the look changes.</span>
      </dt>
      <dd className="m-0">
        <div role="radiogroup" aria-labelledby="motion-label" aria-describedby="motion-hint" className="flex flex-wrap gap-2">
          {[true, false].map((on) => (
            <button key={String(on)} type="button" role="radio" aria-checked={paused === on} onClick={() => pick(on)}
              className={`min-h-[44px] rounded-full border-2 px-4 text-body-sm font-bold ${paused === on ? "border-brand bg-brand-muted text-bubbles-pink-deep" : "border-line-strong text-ink hover:border-bubbles-grape"}`}>
              {on ? "On" : "Off"}
            </button>
          ))}
        </div>
      </dd>
    </div>
  );
}
