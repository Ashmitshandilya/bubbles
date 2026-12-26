/** Changing the account password. The page draws the form; the rules and the order of the calls live here. */
import type { SupabaseClient } from "@supabase/supabase-js";
import { friendlyAuthError } from "./auth-errors";

const EMAIL_LINK_METHODS = new Set(["otp", "magiclink", "recovery"]);
const EMAIL_PROOF_SECONDS = 15 * 60;

/**
 * True when this session was opened from an emailed link a few minutes ago. The person has just proved the address is theirs, so the old
 * password (which they may have forgotten, or never had) is not asked for. `methods` is the session's `amr` list.
 */
export function recentEmailProof(methods: ReadonlyArray<unknown> | null | undefined, nowSeconds: number): boolean {
  return (methods ?? []).some((entry) => {
    const { method, timestamp } = (entry ?? {}) as { method?: unknown; timestamp?: unknown };
    return typeof method === "string" && EMAIL_LINK_METHODS.has(method) && typeof timestamp === "number" && nowSeconds - timestamp <= EMAIL_PROOF_SECONDS;
  });
}

export interface PasswordProblem {
  text: string;
  /** The way out is a fresh link by email, so the page points at it. */
  offerEmailLink: boolean;
}

export function passwordProblem(message: string | null | undefined, code?: string | null): PasswordProblem {
  const lower = String(message ?? "").toLowerCase();
  if (lower.includes("invalid login credentials")) return { text: "That isn't your current password.", offerEmailLink: true };
  if (code === "same_password" || lower.includes("different from the old"))
    return { text: "That's the password you already use. Choose a different one.", offerEmailLink: false };
  if (code === "reauthentication_needed") return { text: "For your security, use the email link below to change it.", offerEmailLink: true };
  if (code === "insufficient_aal") return { text: "Sign out, sign in again with your authenticator code, then change it.", offerEmailLink: false };
  if (code === "weak_password" && !lower.includes("at least"))
    return { text: "That password is too easy to guess. Choose a longer or less common one.", offerEmailLink: false };
  return { text: friendlyAuthError(message, code).text, offerEmailLink: false };
}

type Failure = { message: string; code?: string };

/**
 * Saves the new password. With `current` given, it is checked first on `checker`, a client that keeps no session: signing in on the main
 * client would replace the signed-in session and drop an account with two-step sign-in back to its first step.
 * Resolves to null when saved.
 */
export async function savePassword({ account, checker, email, current, next }: {
  account: SupabaseClient;
  checker: () => SupabaseClient;
  email: string;
  /** Null when the person arrived from an emailed link. */
  current: string | null;
  next: string;
}): Promise<PasswordProblem | null> {
  const problem = (error: Failure) => passwordProblem(error.message, error.code);
  if (current !== null) {
    const check = checker();
    const { error } = await check.auth.signInWithPassword({ email, password: current });
    if (error) return problem(error);
    // "local" ends only the session this check opened; the default would sign the person out everywhere.
    await check.auth.signOut({ scope: "local" });
  }
  // `current_password` is ignored by Supabase unless the project requires it, and needed if it does.
  const { error } = await account.auth.updateUser(current === null ? { password: next } : { password: next, current_password: current });
  return error ? problem(error) : null;
}
