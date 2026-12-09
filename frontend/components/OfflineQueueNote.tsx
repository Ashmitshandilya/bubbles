"use client";

import { useApi } from "./Providers";

/** Logs saved on this device while Bubbles could not be reached. Shown with the person's data, so it sits under the privacy veil. */
export function OfflineQueueNote() {
  const { waitingToSync, refusedToSync } = useApi();
  if (!waitingToSync && !refusedToSync) return null;
  return (
    <div role="status" data-private className="mb-3 flex flex-col gap-1 rounded-[18px] border border-line bg-surface px-4 py-3 text-body-sm text-ink">
      {waitingToSync > 0 && (
        <p className="m-0">
          {waitingToSync === 1 ? "1 log is" : `${waitingToSync} logs are`} waiting to sync. They stay on this device until Bubbles is back.
        </p>
      )}
      {refusedToSync > 0 && (
        <p className="m-0">
          {refusedToSync === 1 ? "1 log could not be saved and was removed." : `${refusedToSync} logs could not be saved and were removed.`}
        </p>
      )}
    </div>
  );
}
