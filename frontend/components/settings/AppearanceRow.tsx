"use client";

// Settings > This device > Appearance: Dark / Light / Match my device. Stored like the other display preferences (this browser only),
// applied at once by setting <html data-appearance>; the same value is set before first paint by a script in <head> (app/layout.tsx).
// The sun and moon button (components/ThemeToggle.tsx) changes the same choice, and this row re-reads it when it does.

import { useEffect, useState } from "react";
import { APPEARANCES, APPEARANCE_EVENT, pickAppearance, readAppearance, resolveAppearance, type Appearance } from "../../app/lib/appearance";

function storage(): Storage | null {
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

export function AppearanceRow({ rowClass }: { rowClass: string }) {
  const [choice, setChoice] = useState<Appearance | null>(null);
  useEffect(() => {
    const read = () => setChoice(readAppearance(storage()));
    read();
    window.addEventListener(APPEARANCE_EVENT, read);
    return () => window.removeEventListener(APPEARANCE_EVENT, read);
  }, []);

  // "Match my device" follows the device while the page is open.
  useEffect(() => {
    if (!choice) return;
    const query = window.matchMedia("(prefers-color-scheme: light)");
    const apply = () => document.documentElement.setAttribute("data-appearance", resolveAppearance(choice, query.matches));
    apply();
    if (choice !== "auto") return;
    query.addEventListener("change", apply);
    return () => query.removeEventListener("change", apply);
  }, [choice]);

  const pick = (next: Appearance) => {
    pickAppearance(next, window.matchMedia("(prefers-color-scheme: light)").matches, storage());
  };

  return (
    <div className={rowClass}>
      <dt className="min-w-0 max-w-[26rem] font-bold text-ink">
        <span id="appearance-label">Appearance</span>
        <span id="appearance-hint" className="block text-body-sm font-normal text-muted">
          Day is the pink look, night is the dark one.
        </span>
      </dt>
      <dd className="m-0">
        <div role="radiogroup" aria-labelledby="appearance-label" aria-describedby="appearance-hint" className="flex flex-wrap gap-2">
          {APPEARANCES.map((a) => (
            <button
              key={a.value}
              type="button"
              role="radio"
              aria-checked={choice === a.value}
              onClick={() => pick(a.value)}
              className={`min-h-[44px] rounded-full border-2 px-4 text-body-sm font-bold ${choice === a.value ? "border-brand bg-brand-muted text-brand" : "border-line-strong text-ink-soft hover:border-bubbles-grape"}`}
            >
              {a.label}
            </button>
          ))}
        </div>
      </dd>
    </div>
  );
}
