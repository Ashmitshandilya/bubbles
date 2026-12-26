"use client";

// The header's three small controls: Pause motion (a fixed name and aria-pressed, WCAG 2.2.2), sound (off until chosen, the kit's
// SoundToggle) and the look (dark or light, saved like Settings > Appearance). Each is a real button with a real effect.
import { useEffect, useState } from "react";
import { SoundToggle } from "../../../components/scan/Controls";
import { resolveAppearance, writeAppearance } from "../../lib/appearance";
import { applyPaused, readPaused } from "../../lib/pause";

function storage(): Storage | null {
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

function PauseMotion() {
  const [paused, setPaused] = useState(false);
  useEffect(() => {
    const root = document.documentElement;
    setPaused(applyPaused(root, readPaused(storage()), false));
  }, []);
  return (
    <button type="button" className="ld-ib" aria-label="Pause motion" aria-pressed={paused} onClick={() => setPaused(applyPaused(document.documentElement, !paused, true))}>
      <svg viewBox="0 0 24 24" width="18" height="18" fill="currentColor" aria-hidden="true" focusable="false">
        {paused ? <path d="M8 5.5v13l11-6.5z" /> : <path d="M7 5h3.6v14H7zM13.4 5H17v14h-3.6z" />}
      </svg>
      <span className="ld-ib-label">Pause motion</span>
    </button>
  );
}

function LookToggle() {
  const [light, setLight] = useState(false);
  useEffect(() => setLight(document.documentElement.getAttribute("data-appearance") === "light"), []);
  const flip = () => {
    const next = light ? "dark" : "light";
    writeAppearance(storage(), next);
    document.documentElement.setAttribute("data-appearance", resolveAppearance(next, false));
    setLight(!light);
  };
  return (
    <button type="button" className="ld-ib" aria-pressed={light} aria-label={light ? "Light look. Switch to dark" : "Dark look. Switch to light"} onClick={flip}>
      <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" aria-hidden="true" focusable="false">
        <circle cx="12" cy="12" r="4.5" />
        <path d="M12 2v2M12 20v2M2 12h2M20 12h2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4" />
      </svg>
    </button>
  );
}

export function HeaderControls() {
  return (
    <div className="ld-controls">
      <PauseMotion />
      <SoundToggle />
      <LookToggle />
    </div>
  );
}
