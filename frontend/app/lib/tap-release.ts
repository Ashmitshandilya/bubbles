/**
 * A tapped link to another screen leaves the page together with that screen. If it still has focus when it is removed, the browser
 * restyles the whole old screen first (about 100 ms on a slow phone), so it lets go at the tap. Keyboard users keep their focus
 * (a key press reports no clicks in `detail`), and so does a link to the page you are on or one that opens elsewhere.
 */
export function releaseTappedLink(event: MouseEvent) {
  if (event.detail === 0 || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
  const link = (event.target as Element | null)?.closest?.('a[href^="/"]:not([aria-current="page"]):not([target])');
  (link as HTMLElement | null | undefined)?.blur();
}
