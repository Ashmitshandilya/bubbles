/**
 * Logs made with no signal wait on this phone or computer and are sent in order once Bubbles answers again (Phase U).
 *
 * Only tracker logs (`POST /health/<slug>`) are queued. Chat is never queued: safety needs the server. A queued item keeps the
 * same key on every replay (sent as `X-Bubbles-Client-Key`), so the server answers a repeat with the first save and nothing is
 * saved twice (backend/health_logs.py). The queue holds at most QUEUE_LIMIT items and drops anything older than QUEUE_MAX_AGE_MS.
 * It is cleared on sign-out (`clearQueue`) and keyed by person, so one person's waiting logs never reach another person's sync.
 */

export const QUEUE_LIMIT = 200;
export const QUEUE_MAX_AGE_MS = 14 * 24 * 60 * 60 * 1000;
export const CLIENT_KEY_HEADER = "X-Bubbles-Client-Key";

export type QueuedWrite = {
  /** Chosen on the phone once; the same on every replay. */
  key: string;
  /** The person the log belongs to. */
  uid: string;
  /** Always `/health/<slug>`. */
  path: string;
  /** The JSON body exactly as the screen built it. */
  body: string;
  /** Epoch ms when it was first queued. */
  queuedAt: number;
};

/** The one write the queue takes: a tracker log. Other writes keep failing as they always did. */
export function isQueueable(method: string | undefined, path: string): boolean {
  return (method ?? "GET").toUpperCase() === "POST" && /^\/health\/[a-z0-9_-]+$/.test(path);
}

/** A key the server accepts (see CLIENT_KEY in backend/health_logs.py). */
export function newClientKey(): string {
  const random = globalThis.crypto?.randomUUID?.() ?? `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 12)}`;
  return random.replace(/[^A-Za-z0-9_-]/g, "");
}

/** Drops anything too old, then returns the items in the order they were queued. */
export function liveItems(items: QueuedWrite[], now: number): QueuedWrite[] {
  return items
    .filter((item) => now - item.queuedAt <= QUEUE_MAX_AGE_MS)
    .sort((a, b) => a.queuedAt - b.queuedAt);
}

/** Whether one more item fits (the queue is full at QUEUE_LIMIT live items). */
export function hasRoom(items: QueuedWrite[], now: number): boolean {
  return liveItems(items, now).length < QUEUE_LIMIT;
}

/** The storage the queue writes to. The browser version is IndexedDB; tests use an in-memory one. */
export interface QueueStore {
  list(): Promise<QueuedWrite[]>;
  put(item: QueuedWrite): Promise<void>;
  remove(key: string): Promise<void>;
  clear(): Promise<void>;
}

const DB_NAME = "bubbles-offline";
const STORE = "writes";

function request<T>(req: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

/** IndexedDB store, or null where the browser has none (then logs simply fail offline, as before). */
export function indexedQueueStore(): QueueStore | null {
  if (typeof indexedDB === "undefined") return null;
  let opening: Promise<IDBDatabase> | null = null;
  const db = () => {
    opening ??= new Promise<IDBDatabase>((resolve, reject) => {
      const open = indexedDB.open(DB_NAME, 1);
      open.onupgradeneeded = () => open.result.createObjectStore(STORE, { keyPath: "key" });
      open.onsuccess = () => resolve(open.result);
      open.onerror = () => reject(open.error);
    });
    return opening;
  };
  const run = async <T>(mode: IDBTransactionMode, fn: (store: IDBObjectStore) => IDBRequest<T>) =>
    request(fn((await db()).transaction(STORE, mode).objectStore(STORE)));
  return {
    list: async () => ((await run("readonly", (s) => s.getAll())) as QueuedWrite[]),
    put: async (item) => void (await run("readwrite", (s) => s.put(item))),
    remove: async (key) => void (await run("readwrite", (s) => s.delete(key))),
    clear: async () => void (await run("readwrite", (s) => s.clear())),
  };
}

/** Sign-out: every waiting log on this device goes, whoever it belonged to. */
export async function clearQueue(store: QueueStore): Promise<void> {
  await store.clear();
}
