"use client";

// The Launch tab (Phase N): the evidence pages (mark one reviewed to open it to search engines) and the Android waitlist (a count, and the one
// "the app is live" email). It shows counts and source addresses only, never an email address.

import { useState } from "react";
import { BTN_SECONDARY } from "../../components/hub/HubKit";
import { responseFailure } from "../../lib/api";
import { storeWord } from "./format";
import { Empty, LoadState, Panel, Pill, useAdmin, useAdminQuery } from "./kit";

type PageRow = { slug: string; title: string; reviewed: boolean; can_review: boolean; sources: { url: string; in_store: boolean | null }[] };
type Launch = { waitlist: number | null; play_url_set: boolean; email_ready: boolean; pages: PageRow[] };

const ACT = "bubbles-press min-h-[44px] rounded-full border px-4 text-body-sm font-extrabold";

function PageItem({ page, onDone }: { page: PageRow; onDone: () => void }) {
  const { adminFetch } = useAdmin();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const send = async (reviewed: boolean) => {
    setBusy(true);
    setError("");
    try {
      const res = await adminFetch("/admin/launch/learn", { method: "POST", body: JSON.stringify({ slug: page.slug, reviewed }) });
      if (!res.ok) setError((await responseFailure(res)).message);
      else onDone();
    } finally {
      setBusy(false);
    }
  };
  return (
    <li className="flex flex-col gap-2 border-b border-[color:var(--hairline)] pb-4">
      <div className="flex flex-wrap items-center gap-2 text-body-sm">
        <Pill tone={page.reviewed ? "mint" : "sun"}>{page.reviewed ? "Reviewed, open to search" : "Not reviewed, hidden from search"}</Pill>
        <a href={`/learn/${page.slug}`} className="font-extrabold underline" target="_blank" rel="noopener noreferrer">{page.title}</a>
      </div>
      <ul className="m-0 list-none p-0 text-body-sm text-muted">
        {page.sources.map((s) => <li key={s.url} className="break-all">{s.url}: {storeWord(s.in_store)}</li>)}
      </ul>
      {error && <p role="alert" className="m-0 text-body-sm font-bold text-bubbles-urgent">{error}</p>}
      <div className="flex flex-wrap gap-2">
        {page.reviewed ? (
          <button type="button" disabled={busy} onClick={() => void send(false)} className={`${ACT} border-line-strong bg-surface`}>Hide from search</button>
        ) : (
          <button type="button" disabled={busy || !page.can_review} onClick={() => void send(true)} className={`${ACT} border-bubbles-pink-ink bg-bubbles-pink-ink text-on-brand`}>Mark reviewed</button>
        )}
        {!page.reviewed && !page.can_review && <span className="self-center text-body-sm text-muted">Every source must be in the evidence store first.</span>}
      </div>
    </li>
  );
}

function Waitlist({ launch, onDone }: { launch: Launch; onDone: () => void }) {
  const { adminFetch } = useAdmin();
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const ready = launch.play_url_set && launch.email_ready && (launch.waitlist ?? 0) > 0;
  const send = async () => {
    setBusy(true);
    setMessage("");
    try {
      const res = await adminFetch("/admin/launch/waitlist/send", { method: "POST", body: JSON.stringify({ confirm: true }) });
      if (!res.ok) setMessage((await responseFailure(res)).message);
      else {
        const d = (await res.json()) as { sent: number; failed: number; left: number | null };
        setMessage(`Sent ${d.sent}${d.failed ? `, ${d.failed} failed (kept, press again)` : ""}. ${d.left ?? 0} left on the list.`);
        onDone();
      }
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="flex flex-col gap-2">
      <p className="m-0 text-body">{launch.waitlist === null ? "The waitlist table is not there yet. Apply the launch kit migration." : `${launch.waitlist} on the Android waitlist.`}</p>
      <p className="m-0 text-body-sm text-muted">
        One email each, only when the app is on Google Play. Each address is deleted as soon as its email has gone, and an address older than 18 months is deleted anyway.
        {!launch.play_url_set && " Set PLAY_STORE_URL on the server first."}
        {!launch.email_ready && " Set SMTP_HOST on the server first."}
      </p>
      <div>
        <button type="button" disabled={busy || !ready} onClick={() => { if (window.confirm(`Send the Google Play email to ${launch.waitlist} people now? Each address is deleted after its email.`)) void send(); }} className={`${ACT} border-bubbles-pink-ink bg-bubbles-pink-ink text-on-brand`}>
          Send the app-is-live email
        </button>
      </div>
      {message && <p role="status" className="m-0 text-body-sm font-bold text-ink-soft">{message}</p>}
    </div>
  );
}

export function LaunchPanel() {
  const [state, reload] = useAdminQuery<Launch>("/admin/launch");
  return (
    <Panel title="Launch" id="launch" action={<button type="button" className={BTN_SECONDARY} onClick={reload}>Refresh</button>}>
      <LoadState state={state} title="the launch kit" retry={reload}>
        {(d) => (
          <div className="flex flex-col gap-6">
            <section aria-labelledby="launch-waitlist" className="flex flex-col gap-2">
              <h3 id="launch-waitlist" className="m-0 text-h4">Android waitlist</h3>
              <Waitlist launch={d} onDone={reload} />
            </section>
            <section aria-labelledby="launch-learn" className="flex flex-col gap-3">
              <h3 id="launch-learn" className="m-0 text-h4">Evidence pages</h3>
              <p className="m-0 text-body-sm text-muted">
                Each page is written only from the sources it cites and is in the clinical packet. It stays hidden from search engines until you mark it reviewed.
              </p>
              {d.pages.length === 0 ? <Empty>No pages.</Empty> : <ul className="m-0 flex list-none flex-col gap-4 p-0">{d.pages.map((p) => <PageItem key={p.slug} page={p} onDone={reload} />)}</ul>}
            </section>
          </div>
        )}
      </LoadState>
    </Panel>
  );
}
