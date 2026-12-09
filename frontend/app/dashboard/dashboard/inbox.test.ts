import { describe, expect, it } from "vitest";
import { afterNote, canAct, isShown, merged, noteText, readInbox, readItem, withoutLede } from "./inbox";

const raw = (over: Record<string, unknown> = {}) => ({
  id: "2026-12-08:ab12", kind: "insight", area: "sleep", text: "Your sleep has been shorter than your usual on 3 of your last 4 logged nights.",
  why: { evidence: "From your last 4 logged nights.", sure: "Fairly sure.", note: "Not a cause.", sources: [{ title: "A paper", name: "A journal", url: "https://example.org/x" }] },
  status: "new", ask: null, answer: null, reply: null, ...over,
});

describe("reading For you", () => {
  it("reads a card with its evidence and keeps https sources only", () => {
    const item = readItem(raw({ why: { evidence: "e", sure: "s", note: "n", sources: [{ title: "ok", url: "https://a.org" }, { title: "bad", url: "javascript:alert(1)" }, { url: "https://no-title.org" }] } }))!;
    expect(item.why.sources).toEqual([{ title: "ok", name: undefined, url: "https://a.org" }, { title: "bad", name: undefined, url: undefined }]);
    expect(item.options).toEqual([]);
  });

  it("keeps in-app links and answerable options, and drops any link that leaves the app", () => {
    const item = readItem(raw({ ask: { options: [{ id: "open", label: "Log it now", href: "/sleep?log=1" }, { id: "x", label: "Elsewhere", href: "//evil.example" }, { id: "quiet", label: "Quiet on purpose" }, { id: "", label: "no id" }] } }))!;
    expect(item.options).toEqual([{ id: "open", label: "Log it now", href: "/sleep?log=1" }, { id: "x", label: "Elsewhere" }, { id: "quiet", label: "Quiet on purpose" }]);
  });

  it("drops a card that is not whole, and a whole answer that is not an inbox", () => {
    expect(readItem(raw({ text: "" }))).toBeNull();
    expect(readItem(raw({ status: "weird" }))).toBeNull();
    expect(readItem(raw({ why: null }))).toBeNull();
    expect(readInbox(null)).toBeUndefined();
    expect(readInbox({ items: [] })).toBeUndefined();
    expect(readInbox({ enabled: true, items: [raw(), { nope: 1 }] })).toEqual({ enabled: true, items: [readItem(raw())] });
    expect(readInbox({ enabled: false, items: [] })).toEqual({ enabled: false, items: [] });
  });
});

describe("what a person can do with a card", () => {
  const item = (status: string) => readItem(raw({ status, reply: "Okay, I will leave it alone for a while." }))!;

  it("offers the three answers only while nothing has been done", () => {
    expect(canAct(item("new"))).toBe(true);
    for (const s of ["useful", "answered", "later", "fewer"]) expect(canAct(item(s))).toBe(false);
  });

  it("hides a card set aside and keeps one that was answered or marked useful", () => {
    expect([item("later"), item("fewer")].some(isShown)).toBe(false);
    expect([item("new"), item("useful"), item("answered")].every(isShown)).toBe(true);
  });

  it("says something plain after a card was dealt with, and nothing for a fresh one", () => {
    expect(afterNote(item("answered"))).toBe("Okay, I will leave it alone for a while.");
    expect(afterNote(readItem(raw({ status: "answered" }))!)).toBe("Thanks, noted.");
    expect(afterNote(item("useful"))).toMatch(/noted/);
    expect(afterNote(item("new"))).toBeNull();
  });

  it("lays what the person just did over the server's list without reordering it", () => {
    const a = readItem(raw({ id: "a" }))!;
    const b = readItem(raw({ id: "b" }))!;
    const c = readItem(raw({ id: "c" }))!;
    expect(merged([a, b, c], { b: { ...b, status: "fewer" }, c: { ...c, status: "useful" } }).map((i) => [i.id, i.status])).toEqual([["a", "new"], ["c", "useful"]]);
  });
});

describe("a card the lede already says", () => {
  const card = readItem(raw())!;
  it("is left out when the lede starts with the same sentence", () => {
    expect(withoutLede([card], `${card.text} That's from your own logs, not a cause.`)).toEqual([]);
  });
  it("stays when the lede says something else, or there is no lede", () => {
    expect(withoutLede([card], "Good evening.")).toEqual([card]);
    expect(withoutLede([card], null)).toEqual([card]);
  });
});

describe("the drafted note for a visit", () => {
  const note = { title: "A note for your visit about headache", lines: ["What: headache.", "How often: on 5 of the last 30 days.", "What helped: Bubbles has not recorded anything. Add what you tried before the visit."] };

  it("reads a note with its lines and leaves it out when it is not whole", () => {
    expect(readItem(raw({ kind: "care", draft: note }))!.draft).toEqual(note);
    expect(readItem(raw())!.draft).toBeNull();
    expect(readItem(raw({ draft: { title: "T", lines: [] } }))!.draft).toBeNull();
    expect(readItem(raw({ draft: { title: "", lines: ["x"] } }))!.draft).toBeNull();
    expect(readItem(raw({ draft: { title: "T", lines: ["ok", 3, " "] } }))!.draft).toEqual({ title: "T", lines: ["ok"] });
  });

  it("copies as the title, a blank line and one line each", () => {
    expect(noteText(note)).toBe(`${note.title}\n\n${note.lines.join("\n")}`);
  });
});
