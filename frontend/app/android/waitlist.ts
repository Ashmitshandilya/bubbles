import fixture from "./waitlist.fixture.json";

// The Android waitlist (Phase N). The consent words and their version come from one file that the server's tests also read, so the page can
// never show words the server does not know. The server checks the version and refuses a page that is out of date.
export const CONSENT_VERSION: string = fixture.version;
export const CONSENT_TEXT: string = fixture.text;

const EMAIL = /^[^\s@]{1,64}@[^\s@.]+(\.[^\s@.]+)+$/;

/** A quick check before sending; the server checks again and has the last word. */
export function looksLikeEmail(raw: string): boolean {
  const value = raw.trim();
  return value.length <= 254 && EMAIL.test(value);
}

/** What the page says after the server answers. The same words for a new address and one already on the list. */
export function waitlistReply(status: number, saved?: boolean): { ok: boolean; text: string } {
  if (status === 200) {
    return saved === false
      ? { ok: false, text: "We could not save your address just now. Please try again later." }
      : { ok: true, text: "Thank you. We will email you once, when the app is on Google Play." };
  }
  if (status === 409) return { ok: false, text: "This page is out of date. Please reload it and try again." };
  if (status === 429) return { ok: false, text: "That was a lot of tries. Please wait a little and try again." };
  if (status === 422) return { ok: false, text: "That does not look like an email address, or the box is not ticked." };
  return { ok: false, text: "That did not work. Please try again." };
}
