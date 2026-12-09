"use client";

// The Dock of the signed-in app (plan Phase 3): Home, Talk, Log, Me, on every page and every screen size, in place of the old sidebar and tab
// bar. Log opens the Log sheet (the sentence box and one-tap logs) from anywhere. It sits in the page flow at the bottom (sticky), so it never
// covers a composer or the end of a page.
import { useState } from "react";
import { ScanRoot } from "./scan/Root";
import { Dock, DOCK_ICONS } from "./scan/Dock";
import { LogSheet } from "./LogSheet";

export type DockPlace = "home" | "talk" | "me" | null;

export function AppDock({ place }: { place: DockPlace }) {
  const [logOpen, setLogOpen] = useState(false);
  return (
    <ScanRoot aurora={false} bare>
      <div className="sticky bottom-0 z-sticky px-3 pb-[max(12px,env(safe-area-inset-bottom))] pt-2" style={{ background: "linear-gradient(to top, color-mix(in srgb, var(--scan-bg) 92%, transparent), transparent)" }}>
        <Dock
          floating={false}
          items={[
            { id: "home", label: "Home", href: "/dashboard", icon: DOCK_ICONS.home, active: place === "home" },
            { id: "talk", label: "Talk", href: "/companion", icon: DOCK_ICONS.talk, active: place === "talk", primary: true },
            { id: "log", label: "Log", onClick: () => setLogOpen(true), icon: DOCK_ICONS.log },
            { id: "me", label: "Me", href: "/profile", icon: DOCK_ICONS.me, active: place === "me" },
          ]}
        />
      </div>
      <LogSheet open={logOpen} onClose={() => setLogOpen(false)} />
    </ScanRoot>
  );
}
