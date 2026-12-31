// What stands inside Spaces, Days and Me. Pure data, so a test can check that every signed-in page is within reach of the tab bar.

import type { Experience } from "./experience";

export type Link = { label: string; href: string };
export type Room = { id: string; title: string; about: string; action: Link; links?: readonly Link[] };

const ROOMS: readonly Room[] = [
  { id: "cycle", title: "Cycle", about: "Periods, phases and what moves with them.", action: { label: "Open cycle", href: "/cycle" } },
  {
    id: "care", title: "Care", about: "Get ready for a visit, with your records in one place.", action: { label: "Prepare", href: "/care" },
    links: [
      { label: "Medicines", href: "/medications" }, { label: "Lab results", href: "/labs" }, { label: "Reports", href: "/reports" },
      { label: "Visits", href: "/visits" }, { label: "Conditions", href: "/conditions" }, { label: "Allergies", href: "/allergies" },
    ],
  },
  { id: "calm", title: "Calm", about: "Breathing, a wind-down and sleep sounds.", action: { label: "Breathe", href: "/calm" } },
  { id: "mind", title: "Mind", about: "How you have been feeling, and a check-in.", action: { label: "Check in", href: "/mind" }, links: [{ label: "Mood log", href: "/mood" }] },
  { id: "fitness", title: "Fitness", about: "A plan for food and movement that fits you.", action: { label: "Today's plan", href: "/fitness" } },
  { id: "orbit", title: "Orbit", about: "The people close to you, thought through.", action: { label: "Open", href: "/orbit" } },
  { id: "family", title: "Family", about: "Notes and reminders for a parent you look after.", action: { label: "Open", href: "/family" } },
  { id: "quit", title: "Quit", about: "Support to cut down or stop, at your pace.", action: { label: "Open", href: "/quit" } },
  { id: "year", title: "Your year", about: "What this year is about, your goals and this week's plan.", action: { label: "Plan", href: "/year" } },
  { id: "community", title: "Community", about: "Read and ask.", action: { label: "Open", href: "/community" } },
];

/**
 * The person's rooms: `main` as cards with their own first (Cycle if they have it, else Quit, else Mind), `also` as single lines.
 * Nobody is shown a room their setup hides as a card; Quit support and Cycle are offered, quietly, to anyone who has not turned them on.
 */
export function roomsFor(experience: Experience | null): { main: Room[]; also: Room[] } {
  const hidden = new Set(experience?.hiddenSections ?? []);
  if (experience && !experience.cycleVisible) hidden.add("cycle");
  const quitOn = experience?.quit.shown === true;
  const quit = (r: Room): Room => (r.id === "quit" ? { ...r, title: experience?.quit.name ?? "Quit" } : r);
  const open = ROOMS.filter((r) => r.id === "quit" || !hidden.has(r.id)).map(quit);
  const quiet = (r: Room) => r.id === "community" || (r.id === "quit" && !quitOn);
  const main = open.filter((r) => !quiet(r));
  const own = main.find((r) => r.id === "cycle") ?? main.find((r) => r.id === "quit") ?? main.find((r) => r.id === "mind");
  return {
    main: own ? [own, ...main.filter((r) => r !== own)] : main,
    // Cycle off (a male body at setup, or turned off): still offered, quietly, to anyone, with the way to turn it on.
    also: [...open.filter(quiet), ...(hidden.has("cycle")
      ? [{ id: "cycle", title: "Cycle", about: "Off. Anyone can turn it on.", action: { label: "Turn on", href: "/cycle" } }]
      : [{ id: "partner", title: "Partner sharing", about: "Off until you choose.", action: { label: "Open", href: "/partner" } }])],
  };
}

/** The single trackers, one tap from Days. */
export const DAYS_TRACKERS: readonly Link[] = [
  { label: "Sleep", href: "/sleep" }, { label: "Mood", href: "/mood" }, { label: "Water", href: "/hydration" }, { label: "Movement", href: "/activity" },
  { label: "Food", href: "/nutrition" }, { label: "Symptoms", href: "/symptoms" }, { label: "Vitals", href: "/vitals" }, { label: "Weight", href: "/weight" },
  { label: "Eyes", href: "/eyes" }, { label: "All trackers", href: "/health" },
];

/** Me, as grouped rows. */
export const ME_GROUPS: readonly { title: string; rows: readonly (Link & { hint: string })[] }[] = [
  { title: "You", rows: [{ label: "Your setup", href: "/onboarding?edit=1", hint: "What Bubbles was told about you" }, { label: "Stars lens", href: "/profile/stars", hint: "A traditional lens, if you want it" }] },
  { title: "What Bubbles knows", rows: [{ label: "How Bubbles understands you", href: "/profile/understanding", hint: "See it, correct it, delete it" }] },
  { title: "Your choices", rows: [
    { label: "Reminders", href: "/notifications", hint: "When Bubbles may tap you" },
    { label: "Privacy choices", href: "/privacy-choices", hint: "What Bubbles may use, and your data" },
    { label: "Settings", href: "/settings", hint: "Look, lock, account" },
  ] },
];
