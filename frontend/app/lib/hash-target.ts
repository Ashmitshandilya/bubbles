"use client";

import { useEffect } from "react";

/** Cards that load after the page (habits, the day's line, goals) aren't there when the browser looks for "#id" in the address, so search's
 *  link to them would land at the top. Once such a card has drawn, it brings itself into view if the address names it. */
export function useHashTarget(id: string, ready: boolean) {
  useEffect(() => {
    if (!ready || window.location.hash !== `#${id}`) return;
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    document.getElementById(id)?.scrollIntoView({ block: "start", behavior: reduce ? "auto" : "smooth" });
  }, [id, ready]);
}
