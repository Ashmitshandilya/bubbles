"use client";

import { useCallback } from "react";
import { useApi } from "../../components/Providers";
import { readAudit, readResult, type QuitResult } from "../lib/quit";

/** One way to call the /quit routes: JSON in, a QuitResult out. A network failure is a plain problem, never a thrown error. */
export function useQuitCall() {
  const { fetchBubbles } = useApi();
  return useCallback(
    async (path: string, method: "GET" | "POST" | "PUT" | "DELETE" = "GET", body?: unknown): Promise<QuitResult> => {
      try {
        const res = await fetchBubbles(path, { method, ...(body === undefined ? {} : { body: JSON.stringify(body) }) });
        return await readResult(res);
      } catch {
        return { kind: "problem", message: "Bubbles could not be reached. Nothing changed. Please try again." };
      }
    },
    [fetchBubbles],
  );
}

/** POST /quit/audit: what the three alcohol answers mean. Null when it could not be read (the form then shows nothing rather than a guess). */
export function useAuditCall() {
  const { fetchBubbles } = useApi();
  return useCallback(
    async (answers: (number | null)[], daily: boolean) => {
      try {
        const res = await fetchBubbles("/quit/audit", { method: "POST", body: JSON.stringify({ answers, daily }) });
        return res.ok ? readAudit(await res.json()) : null;
      } catch {
        return null;
      }
    },
    [fetchBubbles],
  );
}
