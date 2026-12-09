/**
 * Passkey sign-in rides on Supabase Auth's own passkeys (experimental at the time of writing). It is shown only when the owner has turned it on in the
 * Supabase dashboard (Authentication > Passkeys, relying party heybubbles.in) and set NEXT_PUBLIC_PASSKEYS=1, so a button never leads nowhere.
 * The session a passkey makes is an ordinary one: an account with two-step sign-in is still asked for its authenticator code, and the admin gate (aal2) is unchanged.
 */
export const passkeysEnabled = process.env.NEXT_PUBLIC_PASSKEYS === "1";

interface PasskeyFailure {
  name?: string;
  message?: string;
  code?: string;
  cause?: unknown;
}

/** Plain words for a passkey that did not work. Never the library's own message. */
export function friendlyPasskeyError(error: unknown): string {
  const e = (error ?? {}) as PasskeyFailure;
  const cause = (e.cause ?? {}) as PasskeyFailure;
  const names = [e.name, cause.name];
  const code = String(e.code ?? "");
  const lower = String(e.message ?? "").toLowerCase();
  if (code === "ERROR_CEREMONY_ABORTED" || names.includes("NotAllowedError") || names.includes("AbortError")) return "Passkey cancelled. You can try again.";
  if (code === "ERROR_AUTHENTICATOR_PREVIOUSLY_REGISTERED" || names.includes("InvalidStateError")) return "This device already has a passkey for Bubbles.";
  if (code === "too_many_passkeys") return "You already have the most passkeys. Remove one first.";
  if (lower.includes("failed to fetch") || lower.includes("network")) return "Bubbles couldn't reach the sign-in service. Check your connection and try again.";
  return "Passkeys aren't available right now. Use your email and password, or an email link.";
}
