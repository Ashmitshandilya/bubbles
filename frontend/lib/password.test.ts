import { describe, expect, it, vi } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";
import { passwordProblem, recentEmailProof, savePassword } from "./password";

const NOW = 1_800_000_000;

describe("recentEmailProof", () => {
  it("accepts an emailed link from the last few minutes, also after the authenticator code", () => {
    expect(recentEmailProof([{ method: "otp", timestamp: NOW - 30 }], NOW)).toBe(true);
    expect(recentEmailProof([{ method: "totp", timestamp: NOW }, { method: "recovery", timestamp: NOW - 60 }], NOW)).toBe(true);
  });

  it("asks for the current password otherwise", () => {
    expect(recentEmailProof([{ method: "password", timestamp: NOW }], NOW)).toBe(false);
    expect(recentEmailProof([{ method: "otp", timestamp: NOW - 3600 }], NOW)).toBe(false);
    expect(recentEmailProof(["otp"], NOW)).toBe(false);
    expect(recentEmailProof(undefined, NOW)).toBe(false);
  });
});

describe("passwordProblem", () => {
  it("names a wrong current password and points at the email link", () => {
    expect(passwordProblem("Invalid login credentials")).toEqual({ text: "That isn't your current password.", offerEmailLink: true });
  });

  it("explains the other refusals in plain words", () => {
    expect(passwordProblem("New password should be different from the old password.", "same_password").text).toMatch(/already use/);
    expect(passwordProblem("Password update requires reauthentication", "reauthentication_needed").offerEmailLink).toBe(true);
    expect(passwordProblem("AAL2 session is required", "insufficient_aal").text).toMatch(/authenticator code/);
    expect(passwordProblem("Password is known to be weak", "weak_password").text).toMatch(/too easy to guess/);
    expect(passwordProblem("Password should be at least 6 characters.", "weak_password").text).toMatch(/at least 6/);
    expect(passwordProblem("Failed to fetch").text).toMatch(/couldn't reach/);
  });
});

function clients(signInError: { message: string } | null = null) {
  const signInWithPassword = vi.fn().mockResolvedValue({ error: signInError });
  const signOut = vi.fn().mockResolvedValue({ error: null });
  const updateUser = vi.fn().mockResolvedValue({ error: null });
  const signInOnAccount = vi.fn();
  return {
    signInWithPassword,
    signOut,
    updateUser,
    signInOnAccount,
    account: { auth: { updateUser, signInWithPassword: signInOnAccount } } as unknown as SupabaseClient,
    checker: () => ({ auth: { signInWithPassword, signOut } }) as unknown as SupabaseClient,
  };
}

const asked = { email: "a@example.com", current: "old-secret", next: "new-secret" };

describe("savePassword", () => {
  it("checks the current password apart from the signed-in session, then saves", async () => {
    const c = clients();
    await expect(savePassword({ ...c, ...asked })).resolves.toBeNull();
    expect(c.signInWithPassword).toHaveBeenCalledWith({ email: "a@example.com", password: "old-secret" });
    expect(c.signOut).toHaveBeenCalledWith({ scope: "local" });
    expect(c.signInOnAccount).not.toHaveBeenCalled();
    expect(c.updateUser).toHaveBeenCalledWith({ password: "new-secret", current_password: "old-secret" });
  });

  it("changes nothing when the current password is wrong", async () => {
    const c = clients({ message: "Invalid login credentials" });
    await expect(savePassword({ ...c, ...asked })).resolves.toMatchObject({ offerEmailLink: true });
    expect(c.updateUser).not.toHaveBeenCalled();
  });

  it("asks for no current password after an emailed link", async () => {
    const c = clients();
    await expect(savePassword({ ...c, ...asked, current: null })).resolves.toBeNull();
    expect(c.signInWithPassword).not.toHaveBeenCalled();
    expect(c.updateUser).toHaveBeenCalledWith({ password: "new-secret" });
  });
});
