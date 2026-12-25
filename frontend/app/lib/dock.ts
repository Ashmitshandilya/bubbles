// The website's phone dock (components/Navigation.tsx, MobileNav), following the person's setup (app/lib/experience.ts).

import type { Experience } from "./experience";

export type DockTab = { id: string; label: string; href: string; icon: string };

const shown = (id: string, experience: Experience | null) =>
  !experience || (!experience.hiddenSections.includes(id) && (id !== "cycle" || experience.cycleVisible));

/**
 * Today, a second tab, Talk in the centre, Track. More is added by the dock. The second tab is Cycle when the profile has it, else
 * Quit (or Habits) when that is in the menu, else Mind, else Patterns, so nobody gets a tab the menu hides.
 */
export function webDockTabs(experience: Experience | null): [DockTab, DockTab, DockTab, DockTab] {
  const second: DockTab = shown("cycle", experience)
    ? { id: "cycle", label: "Cycle", href: "/cycle", icon: "cycle" }
    : experience?.quit.shown
      ? { id: "quit", label: experience.quit.name, href: "/quit", icon: "quit" }
      : shown("mind", experience)
        ? { id: "mind", label: "Mind", href: "/mind", icon: "mood" }
        : { id: "patterns", label: "Patterns", href: "/insights", icon: "insights" };
  return [
    { id: "today", label: "Today", href: "/dashboard", icon: "dashboard" },
    second,
    { id: "talk", label: "Talk", href: "/companion", icon: "companion" },
    { id: "track", label: "Track", href: "/sleep", icon: "activity" },
  ];
}
