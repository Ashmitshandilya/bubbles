"use client";

// One-tap water (250 ml), shared by the Log sheet and Today's "Worth a look". The save goes through the one API boundary, which announces the
// change, so every screen that shows water refreshes itself; there is nothing to patch by hand here.
import { useCallback, useEffect, useState } from "react";
import { useApi } from "../../components/Providers";

export type WaterState = "idle" | "saving" | "saved" | "error";

export function useWaterLog() {
  const { fetchBubbles } = useApi();
  const [state, setState] = useState<WaterState>("idle");
  const add = useCallback(async () => {
    setState("saving");
    try {
      const response = await fetchBubbles("/health/hydration", { method: "POST", body: JSON.stringify({ volume: 250 }) });
      if (!response.ok) throw new Error(`Hydration save failed with ${response.status}`);
      setState("saved");
    } catch {
      setState("error");
    }
  }, [fetchBubbles]);
  useEffect(() => {
    if (state !== "saved" && state !== "error") return;
    const timer = window.setTimeout(() => setState("idle"), 5000);
    return () => window.clearTimeout(timer);
  }, [state]);
  const status =
    state === "saving" || state === "saved" ? { text: "Added 250 ml of water. Nice one!", tone: "ok" as const }
    : state === "error" ? { text: "Couldn't save your water. Please try again.", tone: "error" as const }
    : null;
  return { add, busy: state === "saving", status };
}
