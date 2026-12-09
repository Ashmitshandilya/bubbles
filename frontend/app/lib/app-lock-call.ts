// The server calls of the app lock, shared by the provider and the lock screen. Words for failures are plain; the browser's own messages are never shown.

export interface DeviceLock {
  id: string;
  name: string;
  created_at: string | null;
  last_used: string | null;
}

export class ServerRefusal extends Error {
  constructor(readonly status: number, message: string) {
    super(message);
  }
}

export type Fetcher = (path: string, options?: RequestInit) => Promise<Response>;

export async function call(fetchBubbles: Fetcher, path: string, init?: RequestInit): Promise<Record<string, unknown>> {
  const response = await fetchBubbles(path, init);
  const data = (await response.json().catch(() => ({}))) as Record<string, unknown>;
  if (!response.ok) throw new ServerRefusal(response.status, typeof data.detail === "string" ? data.detail : "That did not work. Please try again.");
  return data;
}

export function readLocks(data: Record<string, unknown>): DeviceLock[] {
  return (Array.isArray(data.locks) ? data.locks : []).flatMap((item): DeviceLock[] => {
    const l = item as Record<string, unknown> | null;
    if (!l || typeof l.id !== "string") return [];
    return [{ id: l.id, name: typeof l.name === "string" ? l.name : "This device", created_at: typeof l.created_at === "string" ? l.created_at : null, last_used: typeof l.last_used === "string" ? l.last_used : null }];
  });
}

/** The words for something that went wrong on the device or the network, never the browser's own technical message. */
export function troubleWords(error: unknown, doing: "unlock" | "setup"): string {
  if (error instanceof ServerRefusal) return error.message;
  const name = error instanceof DOMException ? error.name : "";
  if (name === "NotAllowedError" || name === "AbortError") return doing === "unlock" ? "Not unlocked. Tap Unlock to try again." : "The lock was not set up. Tap the switch to try again.";
  if (name === "InvalidStateError") return "This device already has a lock. Remove it in the list below, then set it up again.";
  if (name === "NotSupportedError" || name === "SecurityError") return "This browser or address cannot make a device lock.";
  return "Bubbles could not reach the server. Check your connection and try again.";
}

