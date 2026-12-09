"use client";

import { useEffect, useState } from "react";
import { useApi } from "../Providers";
import { BTN_PRIMARY, BTN_SECONDARY, SECTION } from "../hub/HubKit";
import { inviteUrl, joinedLine, saveMine, savedMine } from "../../app/lib/invite";

type State = { available: boolean; active: boolean; shows_name: boolean; joined: number; code?: string };

/** Me > "Invite a friend": one personal link, one number (how many joined), nothing about who. */
export function InviteSection() {
  const { fetchBubbles } = useApi();
  const [state, setState] = useState<State | null>(null);
  const [code, setCode] = useState<string | null>(null);
  const [showName, setShowName] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    setCode(savedMine(window.localStorage));
    let live = true;
    void (async () => {
      try {
        const res = await fetchBubbles("/me/invite");
        if (res.ok && live) {
          const data = (await res.json()) as State;
          setState(data);
          setShowName(data.shows_name);
          if (!data.active) {
            saveMine(window.localStorage, null);
            setCode(null);
          }
        }
      } catch {
        /* the section stays quiet until the server answers */
      }
    })();
    return () => {
      live = false;
    };
  }, [fetchBubbles]);

  if (!state || !state.available) return null;
  const link = code && state.active ? inviteUrl(window.location.origin, code) : null;

  /** Shared answer handling for the three calls below: a failed call says so; a good one replaces what the section shows. */
  async function finish(res: Response, after: (data: State) => void) {
    if (!res.ok) throw new Error("failed");
    const data = (await res.json()) as State;
    setState(data);
    after(data);
  }

  async function run(action: () => Promise<void>) {
    setBusy(true);
    setNote(null);
    try {
      await action();
    } catch {
      setNote("That did not work. Please try again.");
    } finally {
      setBusy(false);
    }
  }

  const makeLink = () =>
    run(async () => {
      const res = await fetchBubbles("/me/invite", { method: "POST", body: JSON.stringify({ show_name: showName }) });
      await finish(res, (data) => {
        if (data.code) {
          saveMine(window.localStorage, data.code);
          setCode(data.code);
        }
      });
    });

  const changeName = (next: boolean) =>
    run(async () => {
      const res = await fetchBubbles("/me/invite", { method: "PUT", body: JSON.stringify({ show_name: next }) });
      await finish(res, () => undefined);
    });

  const stopLink = () =>
    run(async () => {
      const res = await fetchBubbles("/me/invite", { method: "DELETE" });
      await finish(res, () => {
        saveMine(window.localStorage, null);
        setCode(null);
      });
    });

  async function share() {
    if (!link) return;
    try {
      if (navigator.share) {
        await navigator.share({ title: "Bubbles", text: "A calm health companion I use.", url: link });
        return;
      }
      await navigator.clipboard.writeText(link);
      setNote("Link copied.");
    } catch {
      setNote("Copy the link above instead.");
    }
  }

  return (
    <section aria-labelledby="invite-title" className={SECTION}>
      <h2 id="invite-title" className="text-h4 text-ink">Invite a friend</h2>
      <p className="mt-1 text-body-sm font-semibold text-muted">
        Your link is personal. You see only how many people joined, never who. Bubbles uses no outside tracking for this.
      </p>
      <label className="mt-3 flex min-h-[44px] items-center gap-3 text-body-sm font-semibold text-ink">
        <input
          type="checkbox"
          className="h-5 w-5"
          checked={showName}
          disabled={busy}
          onChange={(e) => {
            setShowName(e.target.checked);
            if (state.active) void changeName(e.target.checked);
          }}
        />
        Show my first name on the page my friend sees
      </label>
      {link ? (
        <div className="mt-3 flex flex-col gap-2">
          <input readOnly aria-label="Your invite link" value={link} onFocus={(e) => e.currentTarget.select()} className="w-full rounded-[14px] border border-[color:var(--hairline)] bg-transparent px-3 py-2 text-body-sm" />
          <div className="flex flex-wrap gap-2">
            <button type="button" className={BTN_PRIMARY} onClick={() => void share()}>Share or copy</button>
            <button type="button" className={BTN_SECONDARY} disabled={busy} onClick={() => void makeLink()}>Make a new link</button>
            <button type="button" className={BTN_SECONDARY} disabled={busy} onClick={() => void stopLink()}>Stop this link</button>
          </div>
        </div>
      ) : (
        <div className="mt-3">
          {state.active && <p className="mb-2 text-body-sm font-semibold text-muted">Your link was made on another device. A new link stops the old one.</p>}
          <button type="button" className={BTN_PRIMARY} disabled={busy} onClick={() => void makeLink()}>
            {state.active ? "Make a new link" : "Make my link"}
          </button>
        </div>
      )}
      <p className="mt-3 text-body-sm font-semibold text-muted" aria-live="polite">{note ?? joinedLine(state.joined)}</p>
    </section>
  );
}
