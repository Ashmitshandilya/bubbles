import { readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { SECTIONS, ME } from "../../components/Navigation";
import { PLACES } from "./dock";
import type { Experience } from "./experience";
import { DAYS_TRACKERS, ME_GROUPS, roomsFor } from "./places";

const exp = (over: Partial<Experience>): Experience =>
  ({ hiddenSections: [], cycleVisible: true, quit: { shown: false, name: "Quit" }, ...over }) as Experience;

/** Pages with no tab-bar route to them on purpose: public, sign-in and setup pages, shared links and the admin console. */
const OUTSIDE = ["/", "/features", "/safety", "/login", "/callback", "/password", "/onboarding", "/terms", "/privacy", "/legal", "/android", "/status", "/admin", "/learn", "/i", "/dev"];

const app = join(__dirname, "..");
const routes = (dir: string, at = ""): string[] =>
  readdirSync(dir).flatMap((name) => {
    const full = join(dir, name);
    if (statSync(full).isDirectory()) return name.startsWith("[") ? [] : routes(full, `${at}/${name}`);
    return name === "page.tsx" ? [at || "/"] : [];
  });

describe("the five places", () => {
  it("puts every signed-in page within two taps of the tab bar", () => {
    // One tap on a place; one more on a room, row or link there, or on a sub-page tab of the page it opened.
    const { main, also } = roomsFor(exp({ quit: { shown: true, name: "Quit" } }));
    const rooms = [...main, ...also].flatMap((r) => [r.action.href, ...(r.links ?? []).map((l) => l.href)]);
    const first = [...PLACES.map((p) => p.href), ...rooms, ...DAYS_TRACKERS.map((l) => l.href), ...ME_GROUPS.flatMap((g) => g.rows.map((r) => r.href.split("?")[0]))];
    const reach = new Set([...first, "/wrapped"]);   // on Days, in its season
    for (const section of [...SECTIONS, ME]) if (section.tabs?.some((t) => reach.has(t.href))) section.tabs.forEach((t) => reach.add(t.href));
    const missed = routes(app)
      .filter((r) => !OUTSIDE.some((o) => r === o || (o !== "/" && r.startsWith(`${o}/`))))
      .filter((r) => ![...reach].some((h) => r === h || r.startsWith(`${h}/`)));
    expect(missed).toEqual([]);
  });

  it("puts the person's own room first and offers a hidden Cycle only as a quiet way to turn it on", () => {
    const male = roomsFor(exp({ cycleVisible: false, hiddenSections: ["cycle"], quit: { shown: true, name: "Habits" } }));
    expect(male.main[0]).toMatchObject({ id: "quit", title: "Habits" });
    expect(male.main.map((r) => r.id)).not.toContain("cycle");
    expect(male.also.find((r) => r.id === "cycle")?.action.label).toBe("Turn on");
    expect([...male.main, ...male.also].map((r) => r.id)).not.toContain("partner");
    expect(roomsFor(exp({})).main[0].id).toBe("cycle");
    expect(roomsFor(exp({})).also.map((r) => r.id)).toContain("quit");
  });
});
