"use client";

import { useEffect, useState } from "react";
import { WRAPPED_PREVIEW, wrappedSeen, wrappedWindow, type WrappedWindow } from "./window";

/** Whether Wrapped is open today, and whether this browser already looked. Decided after the page loads, so the server and the browser never disagree on the date. */
export function useWrappedOpen(): (WrappedWindow & { seen: boolean }) | null {
  const [state, setState] = useState<(WrappedWindow & { seen: boolean }) | null>(null);
  useEffect(() => {
    const w = wrappedWindow(new Date(), WRAPPED_PREVIEW);
    let seen = false;
    try {
      seen = wrappedSeen(window.localStorage, w.year);
    } catch {
      seen = false;
    }
    setState(w.open ? { ...w, seen } : null);
  }, []);
  return state;
}

