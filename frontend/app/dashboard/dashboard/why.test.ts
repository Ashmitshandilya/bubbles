import { describe, expect, it } from "vitest";
import { readWhy, stepLink, whyPath } from "./why";

const answer = {
  status: "success", state: "ready", feeling: { key: "headache", label: "Headache" }, feelings: [{ key: "headache", label: "Headache" }],
  headline: "h", changed: [{ key: "sleep", name: "Sleep", today: "5 h", usual: "7 h", level: "low", at: 1.4 }],
  before: [{ key: "b", text: "Seen on 3 of 4 days.", record: null }], gaps: [], step: { text: "Drink some water.", log: "hydration" },
  care: null, safety: null, note: "n", urgent: "u",
};

describe("the why answer", () => {
  it("shows what the server sent and keeps the dot on the bar", () => {
    const why = readWhy(answer);
    expect(why).toMatchObject({ state: "ready", feeling: "headache", headline: "h", step: { log: "hydration" }, safety: null });
    expect(why?.changed[0]).toMatchObject({ today: "5 h", at: 1 });
  });
  it("leaves the dot off when there is nothing to place, and reads the safety line", () => {
    expect(readWhy({ ...answer, changed: [{ name: "Mood", at: null }] })?.changed[0].at).toBeNull();
    expect(readWhy({ ...answer, state: "safety", safety: { level: "red", text: "Call 112." } })?.safety).toBe("Call 112.");
  });
  it("is null for anything that is not an answer", () => {
    for (const bad of [null, "x", {}, { detail: "Not Found" }]) expect(readWhy(bad)).toBeNull();
  });
  it("opens only a known tracker and asks for the chosen feeling", () => {
    expect(stepLink("hydration")).toEqual({ href: "/hydration?log=1", label: "Log water" });
    expect(stepLink("admin")).toBeNull();
    expect(stepLink(null)).toBeNull();
    expect(whyPath(null)).toBe("/me/why");
    expect(whyPath("low")).toBe("/me/why?feeling=low");
  });
});
