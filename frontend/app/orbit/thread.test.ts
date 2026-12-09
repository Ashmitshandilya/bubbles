import { describe, expect, it } from "vitest";
import { listeningLine, NEED_CHIPS, readChip, readPlan, readSoftStart, readThread, segments } from "./thread";

describe("the three chips", () => {
  it("are the plan's words, in order, and only those are accepted", () => {
    expect(NEED_CHIPS.map((c) => c.label)).toEqual(["Just listen", "Help me think", "Help me say it"]);
    expect(readChip("listen")).toBe("listen");
    expect(readChip("vent")).toBeNull();
    expect(readChip(undefined)).toBeNull();
  });
});

describe("how Bubbles says it is listening", () => {
  it("reads the plan on a reply and says nothing about a need it does not know", () => {
    const plan = readPlan({ need: "vent", stage: "exploring", chosen: true, sure: true, moves: ["reflect"] });
    expect(plan).toEqual({ need: "vent", stage: "exploring", chosen: true, sure: true });
    expect(listeningLine(plan)).toBe("I'm listening first.");
    expect(listeningLine(readPlan({ need: "info" }))).toBe("");
    expect(listeningLine(null)).toBe("");
    expect(readPlan({ stage: "acting" })).toBeNull();
  });
  it("offers a change when it was only a guess", () => {
    expect(listeningLine(readPlan({ need: "understand", sure: false }))).toBe("We're looking at the pattern together. Tell me if you'd like something else.");
    expect(listeningLine(readPlan({ need: "decide", stage: "weird" }))).toContain("no verdict");
    expect(readPlan({ need: "vent", stage: "weird" })?.stage).toBe("exploring");
  });
});

describe("what Bubbles remembers from a talk", () => {
  it("reads the note, the pause and the chip", () => {
    expect(readThread({ status: "success", note: "They are talking about a worry.", paused: false, edited: true, need_hint: "say", stage: "acting", source: "edited" })).toEqual({
      note: "They are talking about a worry.", paused: false, edited: true, needHint: "say", stage: "acting", source: "edited",
    });
    expect(readThread({ status: "success" })).toMatchObject({ note: "", paused: false, needHint: null });
    expect(readThread({ status: "error" })).toBeNull();
  });
});

describe("the draft studio's highlights", () => {
  const flag = (start: number, end: number, text: string) => ({ code: "absolute", start, end, text, tip: "tip" });
  it("cuts the draft at the flagged words", () => {
    expect(segments("You never listen to me", [flag(0, 9, "You never")])).toEqual([{ text: "You never", tip: "tip" }, { text: " listen to me" }]);
    expect(segments("plain words", [])).toEqual([{ text: "plain words" }]);
    expect(segments("", [])).toEqual([]);
  });
  it("drops overlaps and clamps spans that run past the text", () => {
    expect(segments("ab cd", [flag(0, 4, "ab c"), flag(2, 5, "overlap")]).map((s) => s.text)).toEqual(["ab c", "d"]);
    expect(segments("abc", [flag(1, 99, "bc")]).map((s) => s.text)).toEqual(["a", "bc"]);
    expect(segments("abc", [flag(5, 9, "x")]).map((s) => s.text)).toEqual(["abc"]);
  });
  it("reads the server's answer and ignores spans that make no sense", () => {
    const soft = readSoftStart({ status: "success", tone: "sharp", line: "A little sharp", flags: [{ code: "absolute", start: 0, end: 3, text: "You", tip: "t" }, { start: 4, end: 2 }, "x"], frame: "When ..." });
    expect(soft?.tone).toBe("sharp");
    expect(soft?.flags).toHaveLength(1);
    expect(readSoftStart({ status: "safety" })).toBeNull();
    expect(readSoftStart({ status: "success", tone: "odd" })?.tone).toBe("gentle");
  });
});
