// The app's one navigation (components/Navigation.tsx): five places, the same for everyone, on the top bar of a computer and the
// tab bar of a phone. Which rooms stand inside Spaces follows the person's setup (app/lib/places.ts).

export type Place = "today" | "days" | "talk" | "spaces" | "me";
export type NavTab = { id: Place; label: string; href: string; icon: string };

/** In the order they stand; Tell is the raised middle button on a phone. */
export const PLACES: readonly NavTab[] = [
  { id: "today", label: "Today", href: "/dashboard", icon: "dashboard" },
  { id: "days", label: "Days", href: "/insights", icon: "days" },
  { id: "talk", label: "Tell", href: "/companion", icon: "companion" },
  { id: "spaces", label: "Spaces", href: "/spaces", icon: "spaces" },
  { id: "me", label: "Me", href: "/profile", icon: "profile" },
];

/** The place a section of pages belongs to, so it stays lit on all of them. Anything that is a tool of its own is in Spaces. */
export function placeOf(section: string | undefined): Place | undefined {
  if (!section) return undefined;
  if (section === "today" || section === "talk" || section === "me") return section;
  return section === "patterns" || section === "track" ? "days" : "spaces";
}
