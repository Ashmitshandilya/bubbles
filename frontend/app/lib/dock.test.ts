import { describe, expect, it } from "vitest";
import { webDockTabs } from "./dock";
import type { Experience } from "./experience";

const exp = (over: Partial<Experience>): Experience =>
  ({ bodyMap: { visible: true, anatomy: "neutral", reproductive: "by_use" }, hiddenSections: [], cycleVisible: true, ...over }) as Experience;

describe("website phone dock", () => {
  const quit = (shown: boolean, name: "Quit" | "Habits" = "Quit") => ({ quit: { shown, name } });
  it("keeps Cycle before the profile is known and for a profile with cycle features", () => {
    expect(webDockTabs(null)[1].href).toBe("/cycle");
    expect(webDockTabs(exp(quit(false)))[1].href).toBe("/cycle");
  });
  it("never shows Cycle to a profile without it: Quit when it is in the menu, else Mind, else Patterns", () => {
    const noCycle = { cycleVisible: false, hiddenSections: ["cycle"] };
    expect(webDockTabs(exp({ ...noCycle, ...quit(true, "Habits") }))[1]).toMatchObject({ href: "/quit", label: "Habits" });
    expect(webDockTabs(exp({ ...noCycle, ...quit(false) }))[1].href).toBe("/mind");
    expect(webDockTabs(exp({ ...noCycle, hiddenSections: ["cycle", "mind"], ...quit(false) }))[1].href).toBe("/insights");
  });
  it("keeps Today first, Talk in the centre and Track last", () => {
    expect(webDockTabs(null).map((t) => t.id)).toEqual(["today", "cycle", "talk", "track"]);
  });
});
