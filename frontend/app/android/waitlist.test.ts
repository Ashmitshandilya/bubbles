import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { CONSENT_TEXT, CONSENT_VERSION, looksLikeEmail, waitlistReply } from "./waitlist";

describe("waitlist", () => {
  it("shows the consent words the server holds, with no em-dash", () => {
    const server = readFileSync(join(__dirname, "../../../backend/launch_kit.py"), "utf8");
    expect(server).toContain(`CONSENT_VERSION = "${CONSENT_VERSION}"`);
    expect(CONSENT_TEXT).not.toContain("—");
    expect(CONSENT_TEXT).toMatch(/only for that one email, then deletes it/);
  });
  it.each(["a@b.in", " sushu@example.com "])("accepts %s", (e) => expect(looksLikeEmail(e)).toBe(true));
  it.each(["", "a", "a@b", "a b@c.in", "@c.in", "a@@c.in", `${"x".repeat(250)}@c.in`])("refuses %s", (e) => expect(looksLikeEmail(e)).toBe(false));
  it("answers a new address and one already listed the same way", () => {
    expect(waitlistReply(200, true)).toEqual(waitlistReply(200));
    expect(waitlistReply(200).ok).toBe(true);
  });
  it("is honest when the address could not be saved or the page is old", () => {
    expect(waitlistReply(200, false).ok).toBe(false);
    expect(waitlistReply(409).text).toMatch(/out of date/);
    expect(waitlistReply(429).ok).toBe(false);
  });
});
