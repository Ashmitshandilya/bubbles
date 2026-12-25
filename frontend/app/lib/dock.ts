// The website's one navigation (components/Navigation.tsx): the top bar on a computer and the tab bar on a phone show these same
// places, following the person's setup (app/lib/experience.ts). Everything else is in the menu.

import type { Experience } from "./experience";

export type NavTab = { id: string; label: string; href: string; icon: string };

const shown = (id: string, experience: Experience | null) =>
  !experience || (!experience.hiddenSections.includes(id) && (id !== "cycle" || experience.cycleVisible));

/**
 * Today, Talk, Patterns, Track, then the person's own place: Cycle when the profile has it, else Quit (or Habits) when that is in the
 * menu, else Mind. Nobody gets a tab the menu hides.
 */
export function navTabs(experience: Experience | null): NavTab[] {
  const own: NavTab | null = shown("cycle", experience)
    ? { id: "cycle", label: "Cycle", href: "/cycle", icon: "cycle" }
    : experience?.quit.shown
      ? { id: "quit", label: experience.quit.name, href: "/quit", icon: "quit" }
      : shown("mind", experience)
        ? { id: "mind", label: "Mind", href: "/mind", icon: "mood" }
        : null;
  return [
    { id: "today", label: "Today", href: "/dashboard", icon: "dashboard" },
    { id: "talk", label: "Talk", href: "/companion", icon: "companion" },
    { id: "patterns", label: "Patterns", href: "/insights", icon: "insights" },
    { id: "track", label: "Track", href: "/health", icon: "activity" },
    ...(own ? [own] : []),
  ];
}
