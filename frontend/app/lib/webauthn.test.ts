/** WebAuthn glue: base64url both ways and the shape of what the browser is asked to do. Run: npx vitest run app/lib/webauthn.test.ts */
import { describe, expect, it } from "vitest";
import { b64urlToBytes, bytesToB64url, creationOptions, requestOptions } from "./webauthn";

describe("base64url", () => {
  it("round-trips every byte value, with no padding and no + or /", () => {
    const all = Uint8Array.from({ length: 256 }, (_, i) => i);
    const text = bytesToB64url(all);
    expect(text).not.toMatch(/[+/=]/);
    expect(Array.from(b64urlToBytes(text))).toEqual(Array.from(all));
  });

  it("matches the known encoding", () => {
    expect(bytesToB64url(new TextEncoder().encode("Bubbles?>"))).toBe("QnViYmxlcz8-");
    expect(new TextDecoder().decode(b64urlToBytes("QnViYmxlcz8-"))).toBe("Bubbles?>");
    expect(bytesToB64url(new Uint8Array(0).buffer)).toBe("");
  });
});

const creation = {
  rp: { id: "heybubbles.in", name: "Bubbles" },
  user: { id: "AQID", name: "Bubbles app lock", displayName: "Bubbles app lock" },
  challenge: "QUJD",
  pubKeyCredParams: [{ type: "public-key", alg: -7 }],
  timeout: 60000,
  attestation: "none",
  excludeCredentials: [{ type: "public-key", id: "BAUG" }],
  authenticatorSelection: { authenticatorAttachment: "platform", residentKey: "discouraged", userVerification: "required" },
};

describe("options from the server", () => {
  it("become the binary options the browser needs", () => {
    const o = creationOptions(creation);
    expect(Array.from(new Uint8Array(o.challenge as ArrayBuffer))).toEqual([65, 66, 67]);
    expect(Array.from(new Uint8Array(o.user.id as ArrayBuffer))).toEqual([1, 2, 3]);
    expect(Array.from(new Uint8Array(o.excludeCredentials![0].id as ArrayBuffer))).toEqual([4, 5, 6]);
    expect(o.authenticatorSelection).toMatchObject({ authenticatorAttachment: "platform", userVerification: "required" });
    expect(o.attestation).toBe("none");
  });

  it("asks for the device's own check on unlock, even if the server forgot to", () => {
    const o = requestOptions({ challenge: "QUJD", rpId: "heybubbles.in", allowCredentials: [{ type: "public-key", id: "BAUG" }] });
    expect(o.userVerification).toBe("required");
    expect(o.rpId).toBe("heybubbles.in");
    expect(o.allowCredentials).toHaveLength(1);
  });

  it("refuses options that are not shaped like WebAuthn's", () => {
    expect(() => creationOptions(null)).toThrow();
    expect(() => creationOptions({ ...creation, user: "x" })).toThrow();
    expect(() => requestOptions([])).toThrow();
  });
});
