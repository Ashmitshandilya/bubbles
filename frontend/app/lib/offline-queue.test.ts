import { describe, expect, it } from "vitest";
import { QUEUE_LIMIT, QUEUE_MAX_AGE_MS, clearQueue, hasRoom, isQueueable, liveItems, newClientKey, type QueueStore, type QueuedWrite } from "./offline-queue";
import { flushQueue, type ReplayOutcome } from "./offline-sync";

const DAY = 24 * 60 * 60 * 1000;
const NOW = Date.UTC(2026, 11, 9, 12);

function item(key: string, queuedAt: number, uid = "me"): QueuedWrite {
  return { key, uid, path: "/health/weight", body: JSON.stringify({ weight: "70" }), queuedAt };
}

/** An in-memory stand-in for the IndexedDB store, with the same four calls. */
function memoryStore(start: QueuedWrite[] = []): QueueStore & { items: Map<string, QueuedWrite> } {
  const items = new Map(start.map((i) => [i.key, i] as const));
  return {
    items,
    async list() { return [...items.values()]; },
    async put(i) { items.set(i.key, i); },
    async remove(key) { items.delete(key); },
    async clear() { items.clear(); },
  };
}

describe("which writes wait on the device", () => {
  it("queues only tracker logs, never chat, safety, or other writes", () => {
    expect(isQueueable("POST", "/health/weight")).toBe(true);
    expect(isQueueable("post", "/health/sleep")).toBe(true);
    expect(isQueueable("POST", "/chat")).toBe(false);
    expect(isQueueable("POST", "/health/weight/abc")).toBe(false);
    expect(isQueueable("PUT", "/health/weight/abc")).toBe(false);
    expect(isQueueable("DELETE", "/health/weight/abc")).toBe(false);
    expect(isQueueable("POST", "/consents/acknowledgements")).toBe(false);
    expect(isQueueable(undefined, "/health/weight")).toBe(false);
  });

  it("makes keys the server accepts", () => {
    for (let i = 0; i < 20; i += 1) expect(newClientKey()).toMatch(/^[A-Za-z0-9_-]{8,64}$/);
    expect(newClientKey()).not.toBe(newClientKey());
  });
});

describe("the queue's limits", () => {
  it("drops anything older than 14 days and keeps the rest in the order they were made", () => {
    const old = item("old", NOW - QUEUE_MAX_AGE_MS - DAY);
    const later = item("later", NOW - 1000);
    const earlier = item("earlier", NOW - 5000);
    expect(liveItems([later, old, earlier], NOW).map((i) => i.key)).toEqual(["earlier", "later"]);
  });

  it("holds at most 200 live items", () => {
    const full = Array.from({ length: QUEUE_LIMIT }, (_, i) => item(`k${i}`, NOW - i));
    expect(hasRoom(full.slice(0, QUEUE_LIMIT - 1), NOW)).toBe(true);
    expect(hasRoom(full, NOW)).toBe(false);
    // Expired items do not use up room.
    expect(hasRoom([...full.slice(0, QUEUE_LIMIT - 1), item("stale", NOW - QUEUE_MAX_AGE_MS - DAY)], NOW)).toBe(true);
  });
});

describe("replaying in order", () => {
  it("sends this person's logs oldest first and removes each one that was accepted", async () => {
    const store = memoryStore([item("b", NOW - 1), item("a", NOW - 2)]);
    const sent: string[] = [];
    const result = await flushQueue(store, "me", NOW, async (i) => { sent.push(i.key); return "sent"; });
    expect(sent).toEqual(["a", "b"]);
    expect(result).toEqual({ sent: 2, rejected: 0, waiting: 0 });
    expect(store.items.size).toBe(0);
  });

  it("stops at the first log that cannot go yet, so a later log never goes before an earlier one", async () => {
    const store = memoryStore([item("a", NOW - 3), item("b", NOW - 2), item("c", NOW - 1)]);
    const result = await flushQueue(store, "me", NOW, async (i) => (i.key === "b" ? "later" : "sent"));
    expect(result).toEqual({ sent: 1, rejected: 0, waiting: 2 });
    expect([...store.items.keys()].sort()).toEqual(["b", "c"]);
  });

  it("removes a log the server will never accept and counts it, so the person can be told", async () => {
    const store = memoryStore([item("a", NOW - 2), item("b", NOW - 1)]);
    const outcomes: Record<string, ReplayOutcome> = { a: "rejected", b: "sent" };
    const result = await flushQueue(store, "me", NOW, async (i) => outcomes[i.key]);
    expect(result).toEqual({ sent: 1, rejected: 1, waiting: 0 });
    expect(store.items.size).toBe(0);
  });

  it("never sends another person's logs, and removes expired ones", async () => {
    const store = memoryStore([item("mine", NOW - 2), item("theirs", NOW - 1, "someone-else"), item("stale", NOW - QUEUE_MAX_AGE_MS - DAY)]);
    const sent: string[] = [];
    const result = await flushQueue(store, "me", NOW, async (i) => { sent.push(i.key); return "sent"; });
    expect(sent).toEqual(["mine"]);
    expect(result.waiting).toBe(0);
    expect([...store.items.keys()]).toEqual(["theirs"]);
  });
});

describe("sign-out", () => {
  it("clears every waiting log on the device, whoever it belonged to", async () => {
    const store = memoryStore([item("mine", NOW - 2), item("theirs", NOW - 1, "someone-else")]);
    await clearQueue(store);
    expect(await store.list()).toEqual([]);
  });
});
