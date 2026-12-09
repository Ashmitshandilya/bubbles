import { describe, expect, it } from "vitest";
import { friendlyPasskeyError } from "./passkey";

describe("passkey errors", () => {
  it("says a cancelled prompt is just cancelled", () => {
    expect(friendlyPasskeyError({ code: "ERROR_CEREMONY_ABORTED", message: "x" })).toBe("Passkey cancelled. You can try again.");
    expect(friendlyPasskeyError({ name: "NotAllowedError" })).toBe("Passkey cancelled. You can try again.");
    expect(friendlyPasskeyError({ code: "ERROR_PASSTHROUGH_SEE_CAUSE_PROPERTY", cause: { name: "NotAllowedError" } })).toBe("Passkey cancelled. You can try again.");
  });

  it("names the other cases plainly", () => {
    expect(friendlyPasskeyError({ code: "ERROR_AUTHENTICATOR_PREVIOUSLY_REGISTERED" })).toContain("already has a passkey");
    expect(friendlyPasskeyError({ code: "too_many_passkeys" })).toContain("most passkeys");
    expect(friendlyPasskeyError(new TypeError("Failed to fetch"))).toContain("couldn't reach");
  });

  it("never shows the library's own words", () => {
    const text = friendlyPasskeyError({ message: "webauthn_not_enabled: relying party mismatch", code: "internal" });
    expect(text).not.toContain("relying party");
    expect(text).toContain("email and password");
    expect(friendlyPasskeyError(null)).toContain("email and password");
  });
});
