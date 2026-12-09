/**
 * Registers the service worker that keeps the app shell (the page frames and the app's own script and style files) on this
 * device, so a signed-in person can open Bubbles with no signal. It never caches API answers: health data always comes from the
 * server, and the offline queue (offline-queue.ts) is the only thing stored for logs made without signal.
 * Skipped in the Android app (it has its own shell) and in development (the preview pair must always load fresh code).
 */
export function registerOfflineShell(enabled: boolean): void {
  if (!enabled || typeof navigator === "undefined" || !("serviceWorker" in navigator)) return;
  void navigator.serviceWorker.register("/sw.js", { scope: "/" }).catch(() => undefined);
}
