// Invite links (Phase N). Pure rules and the two small stores; the words and the network live in the components.
// A code is 10 letters and digits with no 0, 1, i, l or o, the same alphabet as backend/launch_kit.py (a test holds the two together).

export const CODE_ALPHABET = "23456789abcdefghjkmnpqrstuvwxyz";
export const CODE_LENGTH = 10;
/** The code of a link someone opened, waiting for the account to be made. Removed as soon as the server has answered. */
export const PENDING_KEY = "bubbles.invite.pending";
/** The code of the link this person made, kept on this device only (the server keeps just a hash), so the link can be shown again here. */
export const MINE_KEY = "bubbles.invite.mine";

const CODE = new RegExp(`^[${CODE_ALPHABET}]{${CODE_LENGTH}}$`);

/** The stored form of what someone typed or pasted (spaces and dashes removed, lower case), or null when it cannot be a code. */
export function normalCode(raw: string | null | undefined): string | null {
  const code = String(raw ?? "").replace(/[\s-]+/g, "").toLowerCase();
  return CODE.test(code) ? code : null;
}

/** The address a friend opens. */
export function inviteUrl(origin: string, code: string): string {
  return `${origin.replace(/\/+$/, "")}/i/${code}`;
}

type Store = Pick<Storage, "getItem" | "setItem" | "removeItem">;

function safe<T>(fn: () => T, fallback: T): T {
  try {
    return fn();
  } catch {
    return fallback;
  }
}

export function rememberPending(store: Store, raw: string): boolean {
  const code = normalCode(raw);
  if (!code) return false;
  return safe(() => (store.setItem(PENDING_KEY, code), true), false);
}

/** Tell the server about a link opened before sign-up, once there is an account. Kept when the server could not be reached, dropped otherwise. */
export async function redeemPending(store: Store, post: (code: string) => Promise<Response>): Promise<"none" | "sent" | "kept"> {
  const code = normalCode(safe(() => store.getItem(PENDING_KEY), null));
  if (!code) {
    safe(() => store.removeItem(PENDING_KEY), undefined);
    return "none";
  }
  try {
    const response = await post(code);
    if (response.status === 429 || response.status >= 500) return "kept";
    safe(() => store.removeItem(PENDING_KEY), undefined);
    return "sent";
  } catch {
    return "kept";
  }
}

export function savedMine(store: Store): string | null {
  return normalCode(safe(() => store.getItem(MINE_KEY), null));
}

export function saveMine(store: Store, code: string | null): void {
  safe(() => (code ? store.setItem(MINE_KEY, code) : store.removeItem(MINE_KEY)), undefined);
}

/** "No one has joined yet" is a plain fact, not a zero to be sad about. */
export function joinedLine(count: number): string {
  if (count <= 0) return "No one has joined from your link yet.";
  return count === 1 ? "1 person joined from your link." : `${count} people joined from your link.`;
}

export type InviteAnswer = { valid: boolean; name: string | null };

/** What the page says, from the server's answer. Before the answer, and for any link that does not work, it says the same neutral thing. */
export function inviteWords(answer: InviteAnswer | null): { title: string; lede: string } {
  if (answer?.valid) {
    return {
      title: answer.name ? `${answer.name} invited you.` : "A friend invited you.",
      lede: "Bubbles is a calm health companion. You log what you want, it shows what your own entries say, and it never diagnoses.",
    };
  }
  return {
    title: answer ? "This link is no longer active." : "A friend invited you.",
    lede: answer
      ? "Bubbles is still here for you. It is a calm health companion that shows what your own entries say and never diagnoses."
      : "Bubbles is a calm health companion. You log what you want, it shows what your own entries say, and it never diagnoses.",
  };
}
