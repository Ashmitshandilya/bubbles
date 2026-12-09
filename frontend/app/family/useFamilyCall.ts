"use client";

import { useCallback } from "react";
import { useApi } from "../../components/Providers";
import { readSave, type SaveResult } from "../lib/family";

/** One way to call the /family routes: JSON in, a SaveResult out. A network failure is a plain problem, never a thrown error. */
export function useFamilyCall() {
  const { fetchBubbles } = useApi();
  return useCallback(
    async (path: string, method: "GET" | "POST" | "PUT" | "DELETE" = "GET", body?: unknown): Promise<SaveResult> => {
      try {
        const res = await fetchBubbles(path, { method, ...(body === undefined ? {} : { body: JSON.stringify(body) }) });
        return await readSave(res);
      } catch {
        return { kind: "problem", message: "Bubbles could not be reached. Nothing changed. Please try again." };
      }
    },
    [fetchBubbles],
  );
}
