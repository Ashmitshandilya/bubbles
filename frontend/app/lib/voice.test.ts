import { describe, expect, it } from "vitest";
import { greetingWords, savedWords } from "./voice";

describe("day and night words", () => {
  it("keeps mood, which is sensitive, the same in both", () => {
    const words = savedWords("mood", "mood: low");
    expect(words.night).toBe(words.day);
  });

  it("gives everyday saves and the greeting a night voice", () => {
    expect(savedWords("hydration", "250 ml of water").night).toBe("Locked in: 250 ml of water.");
    expect(greetingWords("Good morning", "Sushu")).toEqual({ day: "Good morning, Sushu.", night: "Sushu. Let's read it." });
    expect(greetingWords("Hi", null)).toEqual({ day: "Hi.", night: "Let's read it." });
  });
});
