import { describe, expect, it } from "vitest";
import { HELP_LINES, telLink } from "./help-lines";

describe("help lines", () => {
  it("lists the checked numbers, emergency and Tele-MANAS first", () => {
    expect(HELP_LINES.map((l) => l.number)).toEqual(["112", "14416", "181", "1098", "1800-116-117", "1800-11-2356"]);
    expect(HELP_LINES[1].alt).toBe("1800-891-4416");
  });

  it("never lists the retired KIRAN line", () => {
    expect(JSON.stringify(HELP_LINES)).not.toContain("599");
  });

  it("dials digits only", () => {
    expect(telLink("1800-891-4416")).toBe("tel:18008914416");
    expect(telLink("112")).toBe("tel:112");
  });
});
