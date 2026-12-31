"use client";

// One sentence, many logs (Life OS remake): "slept 7 hours, drank 500 ml, walked 20 minutes" goes to Bubbles as a message, and what it
// understood comes back here as chips. The chat's own rules decide (backend event_policy): plain everyday logs are saved at once and get
// Undo, anything it is not sure of (a symptom, a medicine, a second mood) waits as a dashed chip for Save or Skip, and what it would not
// save says why. Undo all takes back every chip it saved. A reply that needs care (urgent, caution, Safe Harbor) is shown whole, with
// Talk one tap away, never styled down. The talk is kept as one conversation per day, so Today's sentences don't fill the history.

import Link from "next/link";
import { useState, type FormEvent } from "react";
import { useApi, useAuth } from "../../../components/Providers";
import type { ExtractedHealthEvent } from "../../lib/bubbles-events";
import { dayKey } from "./today";

// The chat's own code (sending, reading what it understood, Undo, Save and Skip) loads on the first sentence, not with Today.
const chatCode = () => Promise.all([import("../../companion/stream"), import("../../companion/event-decisions"), import("../../lib/bubbles-events"), import("../../lib/chat-flow")])
  .then(([stream, decisions, events, flow]) => ({ ...stream, ...decisions, ...events, ...flow }));

type ChipState = "saved" | "ask" | "note" | "removed" | "skipped";
interface Chip { event: ExtractedHealthEvent; state: ChipState; note?: string; undoable?: boolean }
interface Answer { text: string; careful: boolean; chips: Chip[] }

const TALK_KEY = "bubbles.today-talk";
const MAX = 500;

/** Today's conversation id for this person (an id only, no words), so each sentence joins the same talk. */
function todayTalk(uid: string, day: string): string | null {
  try {
    const kept = JSON.parse(localStorage.getItem(TALK_KEY) ?? "null") as { uid?: string; day?: string; id?: string } | null;
    return kept?.uid === uid && kept.day === day && typeof kept.id === "string" ? kept.id : null;
  } catch {
    return null;
  }
}
function keepTalk(uid: string, day: string, id: string) {
  try { localStorage.setItem(TALK_KEY, JSON.stringify({ uid, day, id })); } catch { /* the next sentence starts its own talk */ }
}

const CHIP_LABEL: Record<ChipState, string> = { saved: "Saved", ask: "Save this?", note: "Not saved", removed: "Taken back", skipped: "Skipped" };

export function QuickAdd() {
  const { fetchBubbles } = useApi();
  const { user } = useAuth();
  const uid = (user as { id?: string } | null)?.id ?? "";
  const [text, setText] = useState("");
  const [sending, setSending] = useState(false);
  const [answer, setAnswer] = useState<Answer | null>(null);
  const [problem, setProblem] = useState<string | null>(null);

  const setChip = (id: string, state: ChipState, note?: string) =>
    setAnswer((a) => (a ? { ...a, chips: a.chips.map((c) => (c.event.id === id ? { ...c, state, note } : c)) } : a));

  async function send(event: FormEvent) {
    event.preventDefault();
    const message = text.trim();
    if (!message || sending) return;
    setSending(true);
    setProblem(null);
    const day = dayKey(new Date());
    const chat = await chatCode().catch(() => null);
    if (!chat) { setSending(false); setProblem("Bubbles couldn't be reached. Please try again."); return; }
    const { ChatHttpError, adaptHealthEvents, adaptReplySafety, chatErrorMessage, eventNote, requestChat, settledState } = chat;
    try {
      const { payload } = await requestChat({
        fetcher: fetchBubbles,
        body: JSON.stringify({ conversation_id: uid ? todayTalk(uid, day) : null, message, message_id: crypto.randomUUID() }),
      });
      const body = (payload ?? {}) as Record<string, unknown>;
      if (uid && typeof body.conversation_id === "string") keepTalk(uid, day, body.conversation_id);
      const safety = adaptReplySafety(body.safety, undefined, body.kind);
      const careful = safety.safetyLevel !== "GREEN" || Boolean(body.harbor);
      const chips = adaptHealthEvents(body.health_events, body.health_event_ids).flatMap((e): Chip[] => {
        const settled = settledState(e);
        if (settled === "saved") return [{ event: e, state: "saved", undoable: chat.canUndo(e) }];
        if (settled) return [];
        if (e.isConfirmable) return [{ event: e, state: "ask" }];
        return [{ event: e, state: "note", note: eventNote(e) ?? undefined }];
      });
      setAnswer({ text: typeof body.response === "string" ? body.response.trim() : "", careful, chips });
      setText("");
    } catch (error) {
      setProblem(error instanceof ChatHttpError ? chatErrorMessage(error.status, error.timedOut) : chatErrorMessage(null));
    } finally {
      setSending(false);
    }
  }

  async function undo(id: string) {
    setChip(id, "removed");
    const { undoSaved } = await chatCode();
    const failed = await undoSaved(fetchBubbles, id);
    if (failed) setChip(id, "saved", failed);
  }

  async function decide(id: string, confirmed: boolean) {
    setChip(id, confirmed ? "saved" : "skipped");
    const [{ submitDecisions, settleFromServer }, { supabase }] = await Promise.all([chatCode(), import("../../../lib/supabase")]);
    const sent = await submitDecisions(fetchBubbles, [id], confirmed, async () => (await supabase.auth.refreshSession()).data.session?.access_token ?? null);
    const settled = settleFromServer({}, sent.results, sent.unanswered.includes(id) ? [] : [id], confirmed);
    const status = settled.state[id]?.status;
    if (!status) setChip(id, "ask", "That didn't go through. Please try again.");
    else if (status === "retracted") setChip(id, "note", "This was withdrawn, so it isn't saved.");
    else if (status === "dismissed") setChip(id, "skipped");
    else setChip(id, "saved");
  }

  const undoable = answer?.chips.filter((c) => c.state === "saved" && c.event.id && c.undoable) ?? [];

  return (
    <section aria-labelledby="quick-add-title" className="quick-add">
      <h2 id="quick-add-title" className="sr-only">Tell Bubbles about your day</h2>
      <form className="quick-add-bar" onSubmit={send}>
        <input value={text} onChange={(e) => setText(e.target.value.slice(0, MAX))} maxLength={MAX} enterKeyHint="send" autoComplete="off"
          placeholder="Type your day in one sentence…" aria-label="Tell Bubbles about your day, in one sentence" className="quick-add-input" />
        <button type="submit" className="quick-add-send bubbles-press" disabled={sending || !text.trim()} aria-label={sending ? "Sending" : "Send"}>
          <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false"><path d="M5 12h14M13 6l6 6-6 6" /></svg>
        </button>
      </form>
      <div role="status" aria-live="polite" className="quick-add-result">
        {sending && <p className="quick-add-line">Reading that…</p>}
        {problem && <p className="quick-add-line" data-tone="error">{problem}</p>}
        {answer && !sending && (
          <>
            {answer.chips.length > 0 && (
              <ul className="quick-add-chips" aria-label="What Bubbles understood" data-private>
                {answer.chips.map((chip, i) => (
                  <li key={chip.event.id ?? `n${i}`} className="quick-add-chip" data-state={chip.state}>
                    <span className="quick-add-chip-text">
                      <span className="quick-add-chip-kind">{CHIP_LABEL[chip.state]}</span>
                      {chip.event.description}
                    </span>
                    {chip.note && <span className="quick-add-chip-note">{chip.note}</span>}
                    {chip.state === "saved" && chip.event.id && chip.undoable && <button type="button" className="pearl-link" onClick={() => void undo(chip.event.id!)}>Undo</button>}
                    {chip.state === "ask" && chip.event.id && (
                      <span className="quick-add-chip-actions">
                        <button type="button" className="pearl-link" onClick={() => void decide(chip.event.id!, true)}>Save</button>
                        <button type="button" className="pearl-link" onClick={() => void decide(chip.event.id!, false)}>Skip</button>
                      </span>
                    )}
                  </li>
                ))}
              </ul>
            )}
            {undoable.length > 1 && (
              <button type="button" className="quick-add-undo-all pearl-link" onClick={() => undoable.forEach((c) => void undo(c.event.id!))}>Undo all {undoable.length}</button>
            )}
            {answer.text && (answer.careful ? (
              <div role="alert" className="quick-add-careful">
                <p className="m-0 whitespace-pre-line">{answer.text}</p>
                <Link href="/companion" className="pearl-link">Open in Talk</Link>
              </div>
            ) : (
              <p className="quick-add-line whitespace-pre-line">{answer.chips.length ? null : answer.text} <Link href="/companion" className="pearl-link">Open in Talk</Link></p>
            ))}
          </>
        )}
      </div>
    </section>
  );
}
