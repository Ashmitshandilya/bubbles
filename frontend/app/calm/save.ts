"use client";

// Saving a finished session: POST /calm/sessions, one signed document per session (see backend/calm_api.py). The same id again replaces it, so a retry
// or a second tap (a mood added afterwards) never counts twice. A failure is said plainly and can be tried again; the session itself is never lost.

import { useCallback, useState } from "react";
import { useWellnessSend } from "../../components/wellness/useWellness";
import type { SessionBody } from "../lib/calm-session";

export type Saved = { status: "idle" } | { status: "saving" } | { status: "saved"; support?: string } | { status: "error"; message: string };

export function useSessionLog(onSaved?: () => void) {
  const send = useWellnessSend();
  const [saved, setSaved] = useState<Saved>({ status: "idle" });
  const save = useCallback(
    async (body: SessionBody) => {
      setSaved({ status: "saving" });
      const result = await send<{ support?: string }>("/calm/sessions", "POST", body, { tz: false });
      if (!result.ok) {
        setSaved({ status: "error", message: result.message });
        return false;
      }
      setSaved({ status: "saved", support: typeof result.data.support === "string" ? result.data.support : undefined });
      onSaved?.();
      return true;
    },
    [send, onSaved],
  );
  const reset = useCallback(() => setSaved({ status: "idle" }), []);
  return { saved, save, reset };
}
