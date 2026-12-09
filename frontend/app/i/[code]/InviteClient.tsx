"use client";

import { useEffect, useState } from "react";
import { PublicPage } from "../../landing/PublicPage";
import { ScanHeader } from "../../../components/scan/Layout";
import { Panel } from "../../../components/scan/Surfaces";
import { ScanLink } from "../../../components/scan/Controls";
import { publicFetch } from "../../../lib/public-api";
import { inviteWords, normalCode, rememberPending, type InviteAnswer } from "../../lib/invite";

export function InviteClient({ code }: { code: string }) {
  const [answer, setAnswer] = useState<InviteAnswer | null>(null);
  const clean = normalCode(code);

  useEffect(() => {
    if (!clean) {
      setAnswer({ valid: false, name: null });
      return;
    }
    let live = true;
    void (async () => {
      try {
        const res = await publicFetch(`/invite/${clean}`);
        const data = (await res.json()) as Partial<InviteAnswer>;
        if (!live) return;
        const valid = res.ok && data.valid === true;
        if (valid) rememberPending(window.localStorage, clean);
        setAnswer({ valid, name: valid && typeof data.name === "string" ? data.name : null });
      } catch {
        if (live) setAnswer({ valid: false, name: null });
      }
    })();
    return () => {
      live = false;
    };
  }, [clean]);

  const words = inviteWords(answer);
  return (
    <PublicPage>
      <ScanHeader eyebrow="You are invited" title={words.title} neon dot lede={words.lede} />
      <Panel label="What to expect">
        <ul className="m-0 flex list-disc flex-col gap-2 pl-5" style={{ color: "var(--scan-muted)" }}>
          <li>Nothing is shared unless you say so. Every choice starts off.</li>
          <li>A day with no log is shown as missing, never as healthy.</li>
          <li>Bubbles is not a medical device and does not replace a doctor.</li>
        </ul>
      </Panel>
      <div className="mt-8 flex flex-wrap gap-3">
        <ScanLink href="/login?mode=signup" variant="primary">Start with Bubbles</ScanLink>
        <ScanLink href="/safety">How it stays safe</ScanLink>
      </div>
    </PublicPage>
  );
}
