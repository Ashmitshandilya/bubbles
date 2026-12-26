import { describe, expect, it } from "vitest";
import { navTabs } from "./dock";
import type { Experience } from "./experience";

const exp = (over: Partial<Experience>): Experience =>
  ({ bodyMap: { visible: true, anatomy: "neutral", reproductive: "by_use" }, hiddenSections: [], cycleVisible: true, ...over }) as Experience;

describe("the one navigation", () => {
  const quit = (shown: boolean, name: "Quit" | "Habits" = "Quit") => ({ quit: { shown, name } });
  const hrefs = (e: Experience | null) => navTabs(e).map((t) => t.href);
  const four = ["/dashboard", "/companion", "/insights", "/health"];

  it("is Today, Talk, Patterns, Track and Cycle before the profile is known and for a profile with cycle features", () => {
    expect(hrefs(null)).toEqual([...four, "/cycle"]);
    expect(hrefs(exp(quit(false)))).toEqual([...four, "/cycle"]);
  });
  it("never shows Cycle to a profile without it: Quit when it is in the menu, else Mind, else only the four", () => {
    const noCycle = { cycleVisible: false, hiddenSections: ["cycle"] };
    expect(navTabs(exp({ ...noCycle, ...quit(true, "Habits") }))[4]).toMatchObject({ href: "/quit", label: "Habits" });
    expect(hrefs(exp({ ...noCycle, ...quit(false) }))[4]).toBe("/mind");
    expect(hrefs(exp({ ...noCycle, hiddenSections: ["cycle", "mind"], ...quit(false) }))).toEqual(four);
  });
});
