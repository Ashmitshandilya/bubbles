"use client";

// The Log sheet: the sentence box ("slept 7h, 2 glasses water, felt calm") and the one-tap logs, reachable from the Dock on every page. The two
// pieces are the ones Today always had; they sit on a light card because they are still drawn in the older theme until Phase 4 restyles them.
import { useEffect, useRef } from "react";
import { usePathname } from "next/navigation";
import { LogInput, QuickLog } from "../app/dashboard/dashboard/TodaySections";
import { useWaterLog } from "../app/lib/use-water-log";
import { useExperience } from "./Providers";
import { ScanSheet } from "./scan/Surfaces";

export function LogSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  const water = useWaterLog();
  const { experience } = useExperience();
  // any move to another page closes the sheet
  const where = usePathname();
  const first = useRef(where);
  useEffect(() => {
    if (first.current !== where) {
      first.current = where;
      onClose();
    }
  }, [where, onClose]);
  return (
    <ScanSheet open={open} onClose={onClose} title="Log">
      <div className="sc-paper">
        <LogInput />
        <QuickLog onAddWater={water.add} waterBusy={water.busy} status={water.status} cycle={experience?.cycleVisible !== false} />
      </div>
    </ScanSheet>
  );
}
