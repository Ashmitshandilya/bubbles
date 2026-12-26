"use client";

// Talk's tray: log in a tap without typing. Sleep, mood, water and movement save here; food, symptoms and the period need a form, so
// they open it. The person's own one-tap shortcuts stand at the end of the row, each saying what it will save before it is tapped.

import Link from "next/link";
import { useState } from "react";
import { useApi, useExperience } from "../../components/Providers";
import { useBubblesQuery } from "../../components/hub/HubKit";
import { TODAY_PATH, readBundle } from "../dashboard/dashboard/bundle";
import { CheckChoices, CheckStatus, useCheckSave } from "../dashboard/dashboard/CheckIn";
import { Icon } from "../dashboard/dashboard/Icon";
import { loggedLine, type Shortcut } from "../dashboard/dashboard/shortcuts";
import { CHECKS, todayValue, type CheckKind } from "../lib/check-in";

const QUICK: CheckKind[] = ["sleep", "mood", "hydration", "activity"];

export function Tray() {
  const { experience } = useExperience();
  const [today] = useBubblesQuery<unknown>(TODAY_PATH);
  const bundle = today.status === "ready" ? readBundle(today.data) : null;
  const check = useCheckSave();
  const shortcuts = useShortcuts(bundle?.shortcuts ?? []);
  const [open, setOpen] = useState<CheckKind | null>(null);
  const sleepDone = todayValue("sleep", bundle?.trackers.sleep?.entries ?? [], new Date()) !== null;
  const links = [
    { kind: "nutrition" as const, label: "Food", href: "/nutrition?log=1" },
    { kind: "symptom" as const, label: "Symptom", href: "/symptoms?log=1" },
    ...(experience?.cycleVisible !== false ? [{ kind: "cycle" as const, label: "Period", href: "/cycle" }] : []),
  ];

  return (
    <div className="tray">
      {open && <CheckChoices kind={open} done={sleepDone} check={check} onSaved={() => setOpen(null)} />}
      <CheckStatus check={check} />
      {shortcuts.line && <p role="status" className="checkin-note">{shortcuts.line}</p>}
      <ul className="tray-row" aria-label="Log something">
        {QUICK.map((kind) => (
          <li key={kind}>
            <button type="button" className="tray-chip bubbles-press" data-kind={kind} aria-expanded={open === kind} onClick={() => { setOpen(open === kind ? null : kind); check.setNote(null); }}>
              <Icon name={kind} size={16} />{CHECKS[kind].label}
            </button>
          </li>
        ))}
        {links.map((link) => (
          <li key={link.kind}>
            <Link href={link.href} className="tray-chip bubbles-press" data-kind={link.kind}><Icon name={link.kind} size={16} />{link.label}</Link>
          </li>
        ))}
        {shortcuts.items.map((item) => (
          <li key={item.id}>
            <button type="button" className="tray-chip tray-shortcut bubbles-press" disabled={shortcuts.busy === item.id} onClick={() => void shortcuts.tap(item)}>
              <span data-private><strong>{item.label}</strong><span>{item.detail}</span></span>
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}

/** A shortcut is a draft: nothing is saved until it is tapped, and the server rebuilds the entries from the person's own logs then. */
function useShortcuts(offered: Shortcut[]) {
  const { fetchBubbles } = useApi();
  const [used, setUsed] = useState<string[]>([]);
  const [busy, setBusy] = useState<string | null>(null);
  const [line, setLine] = useState<string | null>(null);

  async function tap(item: Shortcut) {
    setBusy(item.id);
    setLine(null);
    try {
      const response = await fetchBubbles(`/me/shortcuts/${encodeURIComponent(item.id)}`, { method: "POST" });
      if (response.status === 404) throw new Error("That one is no longer available. Today may have changed.");
      if (!response.ok) throw new Error("Couldn't save that. Please try again.");
      setLine(loggedLine(await response.json().catch(() => null)));
      setUsed((ids) => [...ids, item.id]);
    } catch (error) {
      setLine(error instanceof Error ? error.message : "Couldn't save that. Please try again.");
    } finally {
      setBusy(null);
    }
  }

  return { items: offered.filter((item) => !used.includes(item.id)), busy, line, tap };
}
