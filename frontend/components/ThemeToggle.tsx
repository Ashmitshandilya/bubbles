"use client";

// The one day and night switch, the same on the landing page, the public pages and every app screen. Day is the pink look, night the
// dark teal one. Settings > Appearance holds the same choice, with "Match my device" as well.
import { useSyncExternalStore } from "react";
import { pickAppearance } from "../app/lib/appearance";

function subscribe(change: () => void) {
  const watch = new MutationObserver(change);
  watch.observe(document.documentElement, { attributes: true, attributeFilter: ["data-appearance"] });
  return () => watch.disconnect();
}

function storage(): Storage | null {
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

export function ThemeToggle({ className }: { className: string }) {
  // The server cannot know the look; it draws the night icon and the browser corrects it on the first pass.
  const day = useSyncExternalStore(subscribe, () => document.documentElement.getAttribute("data-appearance") === "light", () => false);
  return (
    <button type="button" className={className} aria-label={day ? "Switch to night look" : "Switch to day look"} onClick={() => pickAppearance(day ? "dark" : "light", day, storage())}>
      <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false">
        {day ? <path d="M20 14.5A8.5 8.5 0 0 1 9.5 4a8.5 8.5 0 1 0 10.500 10.500Z" /> : (
          <>
            <circle cx="12" cy="12" r="4.5" />
            <path d="M12 2.500v2M12 19.500v2M2.500 12h2M19.500 12h2M5.300 5.300l1.400 1.400M17.300 17.300l1.400 1.400M5.300 18.700l1.400-1.400M17.300 6.700l1.400-1.400" />
          </>
        )}
      </svg>
    </button>
  );
}
