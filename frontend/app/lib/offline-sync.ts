import { liveItems, type QueuedWrite, type QueueStore } from "./offline-queue";

/**
 * What became of one replayed log. "later" keeps it queued (no answer, the server is busy, or the session needs a sign-in
 * again). "rejected" removes it, because the server will never accept that body (a validation answer): it is counted so the
 * person can be told, never silently lost.
 */
export type ReplayOutcome = "sent" | "later" | "rejected";

export type FlushResult = { sent: number; rejected: number; waiting: number };

/**
 * Replays this person's waiting logs in the order they were made. It stops at the first "later", so a later log never goes
 * before an earlier one. Logs of other people, and logs past their 14 days, are not sent (expired ones are removed).
 */
export async function flushQueue(
  store: QueueStore,
  uid: string,
  now: number,
  replay: (item: QueuedWrite) => Promise<ReplayOutcome>,
): Promise<FlushResult> {
  const stored = await store.list();
  const live = liveItems(stored, now);
  for (const expired of stored.filter((item) => !live.includes(item))) await store.remove(expired.key);
  const mine = live.filter((item) => item.uid === uid);
  let sent = 0;
  let rejected = 0;
  for (const item of mine) {
    const outcome = await replay(item);
    if (outcome === "later") break;
    await store.remove(item.key);
    if (outcome === "sent") sent += 1;
    else rejected += 1;
  }
  const remaining = mine.length - sent - rejected;
  return { sent, rejected, waiting: remaining };
}
