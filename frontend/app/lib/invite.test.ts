import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { CODE_ALPHABET, CODE_LENGTH, MINE_KEY, inviteWords, PENDING_KEY, inviteUrl, joinedLine, normalCode, redeemPending, rememberPending, saveMine, savedMine } from "./invite";

const store = () => {
  const map = new Map<string, string>();
  return { getItem: (k: string) => map.get(k) ?? null, setItem: (k: string, v: string) => void map.set(k, v), removeItem: (k: string) => void map.delete(k), map };
};
const ok = (status: number) => ({ status }) as Response;

describe("invite codes", () => {
  it("uses the same alphabet and length as the server", () => {
    const server = readFileSync(join(__dirname, "../../../backend/launch_kit.py"), "utf8");
    expect(server).toContain(`ALPHABET = "${CODE_ALPHABET}"`);
    expect(server).toContain(`CODE_LENGTH = ${CODE_LENGTH}`);
  });
  it("reads a pasted code with spaces, dashes and capitals", () => {
    expect(normalCode("ABCDE - fghjk")).toBe("abcdefghjk");
  });
  it.each(["", "short", "0123456789", "abcdefghjkm", null, undefined])("refuses %s", (bad) => {
    expect(normalCode(bad as string)).toBeNull();
  });
  it("builds the address a friend opens", () => {
    expect(inviteUrl("https://heybubbles.in/", "abcdefghjk")).toBe("https://heybubbles.in/i/abcdefghjk");
  });
});

describe("pending link", () => {
  it("is remembered only for a real code", () => {
    const s = store();
    expect(rememberPending(s, "nope")).toBe(false);
    expect(rememberPending(s, "ABCDEFGHJK")).toBe(true);
    expect(s.map.get(PENDING_KEY)).toBe("abcdefghjk");
  });
  it("is sent once the account exists and then forgotten, even when the server says no", async () => {
    const s = store();
    rememberPending(s, "abcdefghjk");
    const seen: string[] = [];
    expect(await redeemPending(s, async (c) => (seen.push(c), ok(200)))).toBe("sent");
    expect(seen).toEqual(["abcdefghjk"]);
    expect(s.map.has(PENDING_KEY)).toBe(false);
    rememberPending(s, "abcdefghjk");
    expect(await redeemPending(s, async () => ok(404))).toBe("sent");
    expect(s.map.has(PENDING_KEY)).toBe(false);
  });
  it("is kept for the next time when the server could not be reached or was busy", async () => {
    const s = store();
    rememberPending(s, "abcdefghjk");
    expect(await redeemPending(s, async () => { throw new Error("offline"); })).toBe("kept");
    expect(await redeemPending(s, async () => ok(503))).toBe("kept");
    expect(await redeemPending(s, async () => ok(429))).toBe("kept");
    expect(s.map.get(PENDING_KEY)).toBe("abcdefghjk");
  });
  it("does nothing, and sends nothing, when no link was opened", async () => {
    const s = store();
    let calls = 0;
    expect(await redeemPending(s, async () => (calls++, ok(200)))).toBe("none");
    expect(calls).toBe(0);
  });
});

describe("own link", () => {
  it("is kept on this device and can be cleared", () => {
    const s = store();
    saveMine(s, "abcdefghjk");
    expect(savedMine(s)).toBe("abcdefghjk");
    expect(s.map.has(MINE_KEY)).toBe(true);
    saveMine(s, null);
    expect(savedMine(s)).toBeNull();
  });
  it("survives a store that throws", () => {
    const broken = { getItem: () => { throw new Error("blocked"); }, setItem: () => { throw new Error("blocked"); }, removeItem: () => { throw new Error("blocked"); } };
    expect(savedMine(broken)).toBeNull();
    expect(() => saveMine(broken, "abcdefghjk")).not.toThrow();
  });
});

describe("the count line", () => {
  it("says a plain fact", () => {
    expect(joinedLine(0)).toBe("No one has joined from your link yet.");
    expect(joinedLine(1)).toBe("1 person joined from your link.");
    expect(joinedLine(4)).toBe("4 people joined from your link.");
  });
});

describe("the invite page words", () => {
  it("say a friend invited you, with a first name only when the server sent one", () => {
    expect(inviteWords(null).title).toBe("A friend invited you.");
    expect(inviteWords({ valid: true, name: null }).title).toBe("A friend invited you.");
    expect(inviteWords({ valid: true, name: "Sushu" }).title).toBe("Sushu invited you.");
  });
  it("say a stopped link is no longer active and still welcome the person, with no em-dash", () => {
    const words = inviteWords({ valid: false, name: null });
    expect(words.title).toBe("This link is no longer active.");
    expect(words.lede).toMatch(/still here for you/);
    for (const w of [inviteWords(null), inviteWords({ valid: true, name: "A" }), words]) expect(`${w.title}${w.lede}`).not.toContain("—");
  });
});
