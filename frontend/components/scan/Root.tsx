"use client";

// The root of a Night Scan screen: the theme scope, the one MotionConfig (plan 3.4), the aurora ground and the sound switch.
// theme "auto" follows Settings > Appearance (resolved onto <html data-appearance> before first paint); "dark" and "light"
// pin a scope, which the gallery uses to show both side by side.

import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { MotionConfig } from "motion/react";
import { isPausedRoot } from "../../app/lib/scan-motion";
import { playScanSound, readSound, writeSound, type SoundName } from "../../app/lib/scan-sound";
import "./scan.css";

export type ScanTheme = "auto" | "dark" | "light";
const SCOPE: Record<ScanTheme, string> = { auto: "scan-auto", dark: "scan", light: "scan-day" };

type Value = { scope: string; paused: boolean; soundOn: boolean; setSoundOn: (on: boolean) => void; play: (name: SoundName) => void };
const ScanContext = createContext<Value>({ scope: SCOPE.auto, paused: false, soundOn: false, setSoundOn: () => {}, play: () => {} });
export const useScan = () => useContext(ScanContext);

function storage(): Storage | null {
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

/** Follows <html data-paused>, the page-wide Pause motion switch. */
function usePaused(): boolean {
  const [paused, setPaused] = useState(false);
  useEffect(() => {
    const root = document.documentElement;
    const read = () => setPaused(isPausedRoot(root));
    read();
    const watch = new MutationObserver(read);
    watch.observe(root, { attributes: true, attributeFilter: ["data-paused"] });
    return () => watch.disconnect();
  }, []);
  return paused;
}

/** `bare` gives the scope (theme colours, motion rules, sheets) without painting a page background: for pieces that sit on top of an older page, like the Dock. */
export function ScanRoot({ theme = "auto", aurora = true, bare = false, className = "", children }: { theme?: ScanTheme; aurora?: boolean; bare?: boolean; className?: string; children: ReactNode }) {
  const paused = usePaused();
  const [soundOn, setSound] = useState(false);
  useEffect(() => setSound(readSound(storage())), []);
  const setSoundOn = useCallback((on: boolean) => {
    setSound(on);
    writeSound(storage(), on);
  }, []);
  const play = useCallback((name: SoundName) => void playScanSound(name, soundOn && !paused), [soundOn, paused]);
  const value = useMemo(() => ({ scope: SCOPE[theme], paused, soundOn, setSoundOn, play }), [theme, paused, soundOn, setSoundOn, play]);

  return (
    // reducedMotion "user" drops transform animation for people who asked the system for less; "always" is Pause motion.
    <MotionConfig reducedMotion={paused ? "always" : "user"}>
      <ScanContext.Provider value={value}>
        <div data-theme={SCOPE[theme]} className={`sc-root${bare ? " sc-bare" : ""} ${className}`}>
          {aurora && (
            <>
              <div className="sc-aurora" aria-hidden="true" />
              <div className="sc-atmos" aria-hidden="true" />
              <div className="sc-grain" aria-hidden="true" />
            </>
          )}
          {children}
        </div>
      </ScanContext.Provider>
    </MotionConfig>
  );
}
