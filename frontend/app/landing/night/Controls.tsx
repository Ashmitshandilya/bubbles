"use client";

// The header's three small controls: Pause motion (a fixed name and aria-pressed, WCAG 2.2.2), sound (off until chosen, the kit's
// SoundToggle) and the one day and night switch. Each is a real button with a real effect.
import { useEffect, useState } from "react";
import { SoundToggle } from "../../../components/scan/Controls";
import { ThemeToggle } from "../../../components/ThemeToggle";
import { applyPaused, readPaused } from "./pause";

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

export function HeaderControls() {
  return (
    <div className="ld-controls">
      <PauseMotion />
      <SoundToggle />
      <ThemeToggle className="ld-ib" />
    </div>
  );
}
