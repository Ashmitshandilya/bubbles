"use client";

import { useEffect, useState } from "react";
import { STATUS_WORDS, statusRows, type StatusRow } from "./status";

/** Public status page: three fixed rows from GET /health. Plain fetch on purpose: it is public, sends no token and carries no user data. */
export default function StatusPage() {
  const [rows, setRows] = useState<StatusRow[] | null>(null);
  const [checkedAt, setCheckedAt] = useState<string | null>(null);

  useEffect(() => {
    const api = process.env.NEXT_PUBLIC_API_URL?.replace(/\/$/, "") || "";
    const load = async () => {
      let health = null;
      if (api) {
        try {
          const res = await fetch(`${api}/health`, { cache: "no-store", signal: AbortSignal.timeout(15_000) });
          if (res.ok) health = await res.json();
        } catch {
          health = null;
        }
      }
      setRows(statusRows(health));
      setCheckedAt(new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }));
    };
    void load();
  }, []);

  return (
    <main className="mx-auto w-full max-w-[34rem] px-5 py-12 sm:py-20">
      <h1 className="text-h1 text-ink">Bubbles status</h1>
      <p className="mt-3 text-body text-ink-soft">
        Whether the parts of Bubbles are answering. No personal data is shown here.
      </p>
      {rows === null ? (
        <p className="mt-8 text-body-sm font-bold text-muted">Checking…</p>
      ) : (
        <ul className="mt-8 divide-y divide-line">
          {rows.map((row) => (
            <li key={row.label} className="flex items-start justify-between gap-4 py-4">
              <div>
                <p className="text-body font-extrabold text-ink">{row.label}</p>
                <p className="mt-1 text-body-sm text-muted">{row.note}</p>
              </div>
              <p className="shrink-0 text-body-sm font-extrabold text-ink">{STATUS_WORDS[row.state]}</p>
            </li>
          ))}
        </ul>
      )}
      {checkedAt && <p className="mt-6 text-body-sm font-bold text-muted">Checked at {checkedAt} on this device.</p>}
    </main>
  );
}
