"use client";

// What Heart-to-heart shows about how Bubbles is listening: the three chips ("Just listen", "Help me think", "Help me say it"), the one quiet line under a reply,
// and "What Bubbles remembers from this talk" with Edit and Forget (plan 7.7). The server decides all of it; the pure reading lives in ../orbit/thread.ts.

import { useCallback, useEffect, useRef, useState } from "react";
import { Field, InlineNote, Sheet } from "../../components/pearl";
import { DraftStudio } from "../orbit/DraftStudio";
import { useOrbitCall } from "../orbit/OrbitKit";
import { NEED_CHIPS, listeningLine, readThread, type NeedChip, type ReplyPlan, type ThreadState } from "../orbit/thread";

/** Three chips above the composer. A chip sticks until it is tapped again; "Help me say it" also opens the draft studio. */
export function NeedChips({ value, onChange, onSay, disabled }: { value: NeedChip | null; onChange: (next: NeedChip | null) => void; onSay: () => void; disabled?: boolean }) {
  return (
    <div role="group" aria-label="How can I help right now?" className="pearl-chips" style={{ marginTop: 0 }}>
      {NEED_CHIPS.map((chip) => (
        <button
          key={chip.id}
          type="button"
          className="pearl-chip"
          aria-pressed={value === chip.id}
          title={chip.hint}
          disabled={disabled}
          onClick={() => {
            if (chip.id === "say") {
              onChange("say");
              onSay();
              return;
            }
            onChange(value === chip.id ? null : chip.id);
          }}
        >
          {chip.label}
        </button>
      ))}
    </div>
  );
}

/** How Bubbles read the moment, said once, under the newest reply. */
export function ListeningLine({ plan }: { plan: ReplyPlan | null }) {
  const line = listeningLine(plan);
  if (!line) return null;
  return (
    <p className="m-0 px-1 text-chip font-semibold text-ink-soft" data-testid="listening-line">
      {line}
    </p>
  );
}

/** "Help me say it" opens the draft studio in a sheet. Nothing is sent from it. */
export function SayItSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  return (
    <Sheet open={open} onClose={onClose} title="Help me say it">
      {open && <DraftStudio />}
    </Sheet>
  );
}

/** The short note Bubbles keeps about this one talk. Read it, correct it, or forget it. `refresh` changes after each reply so the note is read again. */
export function ThreadMemory({ conversationId, refresh, onRestore }: { conversationId: string | undefined; refresh: number; onRestore: (chip: NeedChip | null) => void }) {
  const call = useOrbitCall();
  const restored = useRef<string | undefined>(undefined);
  const [state, setState] = useState<ThreadState | null>(null);
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState("");
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);

  useEffect(() => {
    let alive = true;
    setEditing(false);
    setProblem(null);
    if (!conversationId) {
      setState(null);
      return;
    }
    call(`/me/talk/${encodeURIComponent(conversationId)}`)
      .then(({ json }) => {
        if (!alive) return;
        const next = readThread(json);
        setState(next);
        if (restored.current !== conversationId) {   // a talk opened again keeps the chip chosen for it; later reads never override a tap
          restored.current = conversationId;
          onRestore(next?.needHint ?? null);
        }
      })
      .catch(() => {
        if (alive) setState(null);   // the note is an extra: the talk goes on without it
      });
    return () => {
      alive = false;
    };
  }, [conversationId, refresh, call, onRestore]);

  const save = useCallback(async () => {
    if (!conversationId || !draft.trim()) return;
    setBusy(true);
    setProblem(null);
    try {
      const { status, json } = await call(`/me/talk/${encodeURIComponent(conversationId)}/note`, "PUT", { text: draft });
      const next = readThread(json);
      if (status === 200 && next) {
        setState(next);
        setEditing(false);
      } else {
        setProblem("Bubbles could not keep that note. If it names something unsafe, please reach someone you trust or a helpline first.");
      }
    } catch {
      setProblem("Bubbles could not reach the server. Try again in a moment.");
    } finally {
      setBusy(false);
    }
  }, [call, conversationId, draft]);

  const forget = useCallback(async () => {
    if (!conversationId) return;
    setBusy(true);
    setProblem(null);
    try {
      const { status, json } = await call(`/me/talk/${encodeURIComponent(conversationId)}/note`, "DELETE");
      const next = readThread(json);
      if (status === 200 && next) {
        setState(next);
        setEditing(false);
      } else setProblem("Bubbles could not forget that just now. Try again.");
    } catch {
      setProblem("Bubbles could not reach the server. Try again in a moment.");
    } finally {
      setBusy(false);
    }
  }, [call, conversationId]);

  if (!conversationId || !state) return null;
  const has = state.note.trim() !== "";
  if (!has && !state.paused && !editing) return null;

  return (
    <details className="rounded-2xl border border-line bg-surface px-4" data-private>
      <summary className="min-h-[44px] cursor-pointer py-2 text-body-sm font-extrabold text-ink">What Bubbles remembers from this talk</summary>
      <div className="flex flex-col gap-2 pb-2">
        {editing ? (
          <>
            <Field id="thread-note" label="What should Bubbles keep in mind?" value={draft} onChange={setDraft} rows={3} maxLength={600} />
            <p className="m-0 flex flex-wrap gap-2">
              <button type="button" className="pearl-btn primary" disabled={busy || !draft.trim()} onClick={() => void save()}>
                Keep this note
              </button>
              <button type="button" className="pearl-btn" disabled={busy} onClick={() => setEditing(false)}>
                Cancel
              </button>
            </p>
          </>
        ) : has ? (
          <>
            <p className="m-0 text-body text-ink">{state.note}</p>
            <p className="m-0 flex flex-wrap gap-4">
              <button type="button" className="pearl-link" disabled={busy} onClick={() => { setDraft(state.note); setEditing(true); }}>
                Edit
              </button>
              <button type="button" className="pearl-link" disabled={busy} onClick={() => void forget()}>
                Forget this talk&apos;s note
              </button>
            </p>
          </>
        ) : (
          <>
            <InlineNote>Bubbles is not keeping a note for this talk. It will not start one unless you write it.</InlineNote>
            <p className="m-0">
              <button type="button" className="pearl-link" onClick={() => { setDraft(""); setEditing(true); }}>
                Write a note
              </button>
            </p>
          </>
        )}
        {problem && (
          <p role="alert" className="m-0 text-body-sm font-bold text-bubbles-urgent">
            {problem}
          </p>
        )}
      </div>
    </details>
  );
}
