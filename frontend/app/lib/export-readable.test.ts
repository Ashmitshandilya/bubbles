import { describe, expect, it } from "vitest";
import { checklist, readableExport, readableFilename } from "./export-readable";
import type { ExportPayload } from "./wellness-types";

const base: ExportPayload = {
  exported_at: "2026-12-28T00:00:00Z",
  count: 4,
  kinds: { journal: 1 },
  documents: [{ kind: "journal", key: "j1", payload: { text: "purple <b>mango</b>", created_at: "2026-12-27T10:00:00Z" }, created_at: "2026-12-27T10:00:00Z" }],
  trackers: { sleep: [{ id: "s1", date: "2026-12-20", duration: 7, quality: 4 }], mood: [] },
  trackers_truncated: [],
  trackers_missing: ["labs"],
  chats: { conversations: [{ id: "c1", title: "Sleep" }], messages: [{ conversation_id: "c1", role: "user", content: "<script>alert(1)</script>", created_at: "2026-12-27T10:00:00Z" }], truncated: false },
  chats_included: true,
  community: { posts: [], comments: [] },
  community_included: true,
};

describe("readable download", () => {
  it("lists every part with an honest state", () => {
    const list = checklist(base);
    expect(list.find((i) => i.label === "Sleep")).toMatchObject({ state: "included", count: 1 });
    expect(list.find((i) => i.label === "Lab results")).toMatchObject({ state: "missing" });
    expect(list.find((i) => i.label === "Chats with Bubbles")).toMatchObject({ state: "included", count: 1 });
    expect(checklist({ ...base, chats: null, chats_included: false }).find((i) => i.label === "Chats with Bubbles")?.state).toBe("missing");
    expect(checklist({ ...base, trackers_truncated: ["sleep"] }).find((i) => i.label === "Sleep")?.state).toBe("partial");
  });

  it("escapes everything from the data, so nothing in it can run", () => {
    const html = readableExport(base, new Date("2026-12-28T00:00:00Z"));
    expect(html).not.toContain("<script>alert");
    expect(html).toContain("&lt;script&gt;alert(1)&lt;/script&gt;");
    expect(html).toContain("purple &lt;b&gt;mango&lt;/b&gt;");
    expect(html).not.toMatch(/<script|<link|https?:\/\//);
    expect(html).toContain("Could not be read this time");
  });

  it("names the file by day", () => {
    expect(readableFilename(new Date(2026, 11, 28))).toBe("bubbles-my-data-2026-12-28.html");
  });
});
