"use client";

// The search sheet (AskBubbles, with every page's search words) is only needed once someone opens it, so it loads then instead of with every
// page. This small part waits for the header's search button ("bubbles:ask") or Ctrl/Cmd+K, then draws the sheet already open; from then on
// the sheet listens for itself. When the browser is idle the sheet's code is fetched ahead, so the first open still feels instant.

import dynamic from "next/dynamic";
import { useEffect, useState } from "react";
import { useAuth } from "./Providers";

const load = () => import("./AskBubbles");
const AskBubbles = dynamic(() => load().then((m) => m.AskBubbles), { ssr: false });

export function AskBubblesLoader() {
  const { session } = useAuth();
  const [wanted, setWanted] = useState(false);

  useEffect(() => {
    if (!session || wanted) return;
    function onKeyDown(e: KeyboardEvent) {
      if (!(e.ctrlKey || e.metaKey) || e.altKey || e.key.toLowerCase() !== "k" || document.querySelector("dialog[open]")) return;
      e.preventDefault();
      setWanted(true);
    }
    const onAsk = () => setWanted(true);
    document.addEventListener("keydown", onKeyDown);
    window.addEventListener("bubbles:ask", onAsk);
    const idle = window.requestIdleCallback ? window.requestIdleCallback(() => void load(), { timeout: 4000 }) : window.setTimeout(() => void load(), 2500);
    return () => {
      document.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("bubbles:ask", onAsk);
      if (window.cancelIdleCallback) window.cancelIdleCallback(idle);
      else window.clearTimeout(idle);
    };
  }, [session, wanted]);

  return wanted ? <AskBubbles startOpen /> : null;
}
