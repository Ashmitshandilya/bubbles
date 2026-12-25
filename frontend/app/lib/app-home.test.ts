import { describe, expect, it } from "vitest";
import { appTiles, bodyMapShown, dockTabs, webDockTabs } from "./app-home";
import type { Experience } from "./experience";

const exp = (over: Partial<Experience>): Experience =>
  ({ bodyMap: { visible: true, anatomy: "neutral", reproductive: "by_use" }, hiddenSections: [], cycleVisible: true, ...over }) as Experience;

describe("app home", () => {
  it("shows everything before the profile is known", () => {
    expect(appTiles(null).map((t) => t.id)).toContain("cycle");
    expect(bodyMapShown(null)).toBe(true);
    expect(dockTabs(null)[1].href).toBe("/body");
  });

  it("follows the profile: no cycle, no hidden sections, no body map", () => {
    const e = exp({ cycleVisible: false, hiddenSections: ["fitness"], bodyMap: { visible: false, anatomy: "neutral", reproductive: "none" } });
    const ids = appTiles(e).map((t) => t.id);
    expect(ids).not.toContain("cycle");
    expect(ids).not.toContain("fitness");
    expect(bodyMapShown(e)).toBe(false);
    expect(dockTabs(e)[1].id).toBe("mind");
  });

  it("puts Cycle in the dock when there is no body map but cycle is on", () => {
    expect(dockTabs(exp({ bodyMap: { visible: false, anatomy: "neutral", reproductive: "none" } }))[1].href).toBe("/cycle");
  });

  it("keeps Talk in the centre", () => {
    expect(dockTabs(null)[2].id).toBe("talk");
  });
});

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
