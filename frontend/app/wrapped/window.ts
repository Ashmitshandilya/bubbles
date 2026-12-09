// When Bubbles Wrapped is open: 15 December to 31 January, for the year that is ending or just ended. The server (backend/wrapped.py window) decides
// for real; this only lets the Today line and the Me link stay hidden the rest of the year without a request. window.fixture.json holds the two together.

export interface WrappedWindow {
  open: boolean;
  year: number;
}

/** `preview` is the dev-only UI preview flag: open for the year in progress or just ended, so the screens can be looked at in any month. */
export function wrappedWindow(now: Date, preview = false): WrappedWindow {
  const month = now.getMonth() + 1;
  const day = now.getDate();
  const year = now.getFullYear();
  if (preview) return { open: true, year: month >= 7 ? year : year - 1 };
  if (month === 12 && day >= 15) return { open: true, year };
  if (month === 1) return { open: true, year: year - 1 };
  return { open: false, year };
}

/** The same switch the preview server uses, read where a screen needs it (folds away in a production build). */
export const WRAPPED_PREVIEW = process.env.NEXT_PUBLIC_UI_PREVIEW === "1";

const SEEN_KEY = (year: number) => `bubbles.wrapped.${year}.seen`;

/** Whether this browser already opened this year's Wrapped (the Today line then steps aside). */
export function wrappedSeen(storage: Pick<Storage, "getItem"> | null | undefined, year: number): boolean {
  try {
    return storage?.getItem(SEEN_KEY(year)) === "1";
  } catch {
    return false;
  }
}

export function markWrappedSeen(storage: Pick<Storage, "setItem"> | null | undefined, year: number) {
  try {
    storage?.setItem(SEEN_KEY(year), "1");
  } catch {
    // blocked storage: the line simply stays
  }
}
