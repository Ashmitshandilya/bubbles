"use client";

// Settings > Account > Passkey sign-in: add a passkey (Supabase Auth) so the login page can offer "Sign in with a passkey", and remove ones
// you no longer use. Only shown when the owner turned passkeys on (lib/passkey.ts). Not the app lock: that one only opens Bubbles on a device
// that is already signed in.

import { useCallback, useEffect, useState } from "react";
import { supabase } from "../../lib/supabase";
import { friendlyPasskeyError, passkeysEnabled } from "../../lib/passkey";
import { isNativeApp } from "../../lib/native";
import { BTN_SECONDARY } from "../hub/HubKit";

interface Passkey {
  id: string;
  name: string;
}

export function PasskeyRow({ rowClass }: { rowClass: string }) {
  const [keys, setKeys] = useState<Passkey[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    try {
      const { data } = await supabase.auth.passkey.list();
      setKeys((data ?? []).map((k) => ({ id: k.id, name: k.friendly_name || "Passkey" })));
    } catch {
      /* the list stays empty; adding one still works */
    }
  }, []);

  useEffect(() => {
    if (passkeysEnabled && !isNativeApp) void load();
  }, [load]);

  if (!passkeysEnabled || isNativeApp) return null;

  async function add() {
    setBusy(true);
    setError("");
    try {
      const { error: failure } = await supabase.auth.registerPasskey();
      if (failure) setError(friendlyPasskeyError(failure));
      else await load();
    } catch (e) {
      setError(friendlyPasskeyError(e));
    } finally {
      setBusy(false);
    }
  }

  async function remove(id: string) {
    setBusy(true);
    setError("");
    try {
      const { error: failure } = await supabase.auth.passkey.delete({ passkeyId: id });
      if (failure) setError(friendlyPasskeyError(failure));
      else await load();
    } catch (e) {
      setError(friendlyPasskeyError(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className={rowClass}>
      <dt className="min-w-0 max-w-[26rem] font-bold text-ink">
        <span id="passkey-label">Passkey sign-in</span>
        <span id="passkey-hint" className="block text-body-sm font-normal text-muted">
          Sign in with your fingerprint, face or screen PIN instead of typing a password. If you use two-step sign-in, you are still asked for your code.
        </span>
        {error && <span role="alert" className="block text-body-sm font-bold text-bubbles-pink-deep">{error}</span>}
      </dt>
      <dd className="m-0 flex w-full flex-col items-start gap-2 sm:w-auto sm:items-end">
        {keys.length > 0 && (
          <ul aria-labelledby="passkey-label" className="m-0 flex list-none flex-col gap-2 p-0">
            {keys.map((k) => (
              <li key={k.id} className="flex flex-wrap items-center justify-between gap-3">
                <span className="text-body-sm font-extrabold text-ink">{k.name}</span>
                <button type="button" disabled={busy} onClick={() => void remove(k.id)} aria-label={`Remove the passkey ${k.name}`} className={BTN_SECONDARY}>
                  Remove
                </button>
              </li>
            ))}
          </ul>
        )}
        <button type="button" disabled={busy} onClick={() => void add()} aria-describedby="passkey-hint" className={BTN_SECONDARY}>
          {busy ? "Checking…" : "Add a passkey"}
        </button>
      </dd>
    </div>
  );
}
