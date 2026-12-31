"use client";

import Link from "next/link";
import { chartSummary, sparkSegments, type ReplyBlock } from "./blocks";
import { groupByMode } from "./history";
import { Fragment, useEffect, useId, useRef, useState } from "react";
import { BubblesMascot } from "../../components/BubblesMascot";
import { TONE, type Tone } from "../../components/hub/HubKit";
import {
  confidenceLabel,
  eventDayLabel,
  eventNote,
  isUrgentMessage,
  parseChatMarkdown,
  reasonSentence,
  retractionNote,
  splitBold,
  type CallLine,
  type EvidenceItem,
  type ExtractedHealthEvent,
  type ReplyKind,
  type SafetyLevel,
  type SafetyState,
} from "../lib/bubbles-events";
import { canUndo, cardView, eventState, type Decisions } from "./event-decisions";
import { pickSources } from "./evidence";
import { HarborChips, HarborHelp } from "./HarborReply";
import type { Harbor } from "../lib/safe-harbor";
import { openHelp, telLink } from "../lib/help-lines";
import { FEEDBACK_REASONS, isRatableId, type Feedback, type FeedbackReason, type Rating } from "./feedback";

export type { SafetyLevel };

export interface ChatMessage {
  id: string;
  /** The id the browser first gave this message. Keeps the React key stable when `id` becomes the server id. */
  clientId?: string;
  role: "user" | "assistant";
  content: string;
  /** When the server stored it (ISO). Used for the older-messages cursor and the "continuing" line. */
  createdAt?: string;
  /** Effective level: RED covers URGENT and EMERGENCY. Check `retracted` before treating it as an alert. */
  safetyLevel?: SafetyLevel;
  safetyState?: SafetyState | null;
  safetyReasons?: string[];
  /** Tap-to-call numbers the server sent with an urgent reply (empty outside India). */
  safetyCall?: CallLine[];
  /** The user corrected Bubbles and the warning was withdrawn. The original text is kept, collapsed. */
  retracted?: boolean;
  retractionConcepts?: string[];
  kind?: ReplyKind;
  evidence?: EvidenceItem[];
  confidence?: string | null;
  suggestions?: string[];
  healthEvents?: ExtractedHealthEvent[];
  /** Rich blocks the server built for this reply (chart, save chip, link, how sure). Old messages have none. */
  blocks?: ReplyBlock[];
  /** This reply is the question about using an outside AI model: the answer is waiting for a yes. */
  consentRequired?: boolean;
  /** A Safe Harbor reply (someone close to the person hurts or frightens them): drawn as plain text with its own help button and choices. */
  harbor?: Harbor;
}

export interface ConversationSummary {
  id: string;
  title: string;
  when: string;
  /** "orbit" for a Heart-to-heart thread. */
  mode?: "talk" | "orbit";
}

export const ICONS = {
  plus: "M12 5v14M5 12h14",
  send: "M12 19V5M5 12l7-7 7 7",
  warn: "M12 3 2 20h20zM12 10v4M12 17h.01",
  urgent: "M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM12 8v5M12 16.5v.01",
  book: "M4 5a2 2 0 0 1 2-2h13v16H6a2 2 0 0 0-2 2zM4 5v14",
  check: "M5 12l5 5 9-10",
  menu: "M4 6h16M4 12h16M4 18h10",
  close: "M6 6l12 12M18 6 6 18",
};

export function Icon({ d, size = 18, strokeWidth = 2.4 }: { d: string; size?: number; strokeWidth?: number }) {
  return (
    <svg
      viewBox="0 0 24 24"
      width={size}
      height={size}
      fill="none"
      stroke="currentColor"
      strokeWidth={strokeWidth}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
      className="shrink-0"
    >
      <path d={d} />
    </svg>
  );
}

function Inline({ text }: { text: string }) {
  return (
    <>
      {splitBold(text).map((part, i) =>
        part.bold ? (
          <strong key={i} className="font-extrabold">
            {part.text}
          </strong>
        ) : (
          <Fragment key={i}>{part.text}</Fragment>
        )
      )}
    </>
  );
}

/** Safe markdown-ish rendering: parsed blocks rendered as text nodes, never as HTML. */
export function MessageBody({ content }: { content: string }) {
  return (
    <div className="flex flex-col gap-3">
      {parseChatMarkdown(content).map((block, i) => {
        if (block.kind === "heading") {
          return (
            <h3 key={i} className="m-0 font-display text-h4 font-semibold">
              <Inline text={block.text} />
            </h3>
          );
        }
        if (block.kind === "list") {
          const List = block.ordered ? "ol" : "ul";
          return (
            <List
              key={i}
              start={block.ordered ? block.start : undefined}
              className={`m-0 flex flex-col gap-1.5 pl-5 ${block.ordered ? "list-decimal marker:font-extrabold" : "list-disc marker:text-ink-soft"}`}
            >
              {block.items.map((item, j) => (
                <li key={j} className="whitespace-pre-line">
                  <Inline text={item} />
                </li>
              ))}
            </List>
          );
        }
        return (
          <p key={i} className="m-0 whitespace-pre-line">
            <Inline text={block.text} />
          </p>
        );
      })}
    </div>
  );
}

/**
 * Bubbles is replying. The mascot only appears while nothing about safety is known or the gate said calm: a caution
 * or urgent message gets three plain dots and no mascot. One live region, no visible words.
 */
export function ThinkingBubble({ calm = true }: { calm?: boolean }) {
  return (
    <li
      role="status"
      aria-live="polite"
      className="bubbles-rise flex items-center gap-3 self-start rounded-[22px_22px_22px_8px] border border-bubbles-grape/15 bg-surface px-4 py-2.5"
    >
      <span className="sr-only">Bubbles is replying</span>
      {calm ? (
        <span className="bubbles-loader-bob inline-flex" aria-hidden="true">
          <BubblesMascot size={40} mood="thinking" animated />
        </span>
      ) : (
        <span className="inline-flex shrink-0 gap-1 py-3" aria-hidden="true">
          <span className="bubbles-thinking-dot" />
          <span className="bubbles-thinking-dot" />
          <span className="bubbles-thinking-dot" />
        </span>
      )}
    </li>
  );
}

/** The words of a calm reply as they arrive. Replaced by the real reply the moment it is complete. */
export function PartialReply({ text }: { text: string }) {
  return (
    <li className="flex w-full items-start gap-2.5 self-start sm:max-w-[min(92%,44rem)]">
      <span className="mt-1 w-9 shrink-0" aria-hidden="true" />
      <div data-private className="flex min-w-0 flex-1 flex-col gap-3 rounded-[20px_20px_20px_8px] border border-line bg-surface px-5 py-4 text-body leading-relaxed text-ink shadow-sm">
        <MessageBody content={text} />
      </div>
    </li>
  );
}

export interface PromptCard {
  tag: string;
  tone: Tone;
  text: string;
}

/** Empty-state starters. Each card sends its prompt as the user's first message. */
export function PromptCards({ cards, disabled, onPick }: { cards: PromptCard[]; disabled: boolean; onPick: (text: string) => void }) {
  return (
    <div role="group" aria-label="Ways to start" className="bubbles-stagger flex w-full max-w-xl flex-col gap-2.5">
      {cards.map((card) => (
        <button
          key={card.text}
          type="button"
          disabled={disabled}
          onClick={() => onPick(card.text)}
          className="bubbles-press flex min-h-[56px] items-center gap-3 rounded-full border border-line bg-surface py-2 pl-2.5 pr-5 text-left shadow-sm hover:border-bubbles-grape/40 disabled:cursor-not-allowed disabled:opacity-60"
        >
          <span className={`inline-flex shrink-0 items-center rounded-full px-3 py-1 text-[0.75rem] font-semibold ${TONE[card.tone].chip}`}>{card.tag}</span>
          <span className="text-body font-medium leading-snug text-ink">{card.text}</span>
        </button>
      ))}
    </div>
  );
}

function EvidenceRow({ evidence, confidence }: { evidence: EvidenceItem[]; confidence?: string | null }) {
  const headingId = useId();
  const sources = pickSources(evidence);
  if (!sources.length && !confidence) return null;
  const chip =
    "inline-flex min-h-[44px] max-w-full items-center gap-1.5 rounded-full bg-tint-grape px-3 py-1.5 text-left text-chip font-extrabold leading-snug text-bubbles-grape-deep no-underline";
  return (
    <div className="flex flex-col gap-2 pt-1">
      {sources.length > 0 && (
        <details className="group">
          <summary className="inline-flex min-h-[44px] cursor-pointer list-none items-center text-body-sm font-extrabold text-bubbles-grape-deep [&::-webkit-details-marker]:hidden">
            Read more
          </summary>
          {/* Retrieved reading on the topic, not a statement about this person. Titles only: the app never names who wrote it. */}
          <div role="group" aria-labelledby={headingId} className="flex w-full flex-wrap gap-2 pb-1">
            <p id={headingId} className="m-0 w-full text-[0.75rem] font-extrabold text-ink-soft">
              General reading
            </p>
            {sources.map((ev, idx) => {
              const label = (
                <>
                  <Icon d={ICONS.book} size={14} />
                  <span className="line-clamp-2 min-w-0">{ev.title}</span>
                </>
              );
              return ev.sourceUrl ? (
                <a key={ev.chunkId ?? `${ev.title}-${idx}`} href={ev.sourceUrl} target="_blank" rel="noopener noreferrer" className={`${chip} hover:bg-bubbles-grape/15`}>
                  {label}
                  <span className="sr-only">(opens in a new tab)</span>
                </a>
              ) : (
                <span key={ev.chunkId ?? `${ev.title}-${idx}`} className={chip}>
                  {label}
                </span>
              );
            })}
          </div>
        </details>
      )}
      {confidence && (
        <span className="inline-flex min-h-[32px] w-fit items-center rounded-full bg-tint-mint px-3 py-1.5 text-chip font-extrabold text-bubbles-mint-deep">
          Confidence {confidence}
        </span>
      )}
    </div>
  );
}

function eventLabel(event: ExtractedHealthEvent) {
  const text = event.eventType.replace(/_/g, " ");
  return text.charAt(0).toUpperCase() + text.slice(1);
}


/** "Should I save these?": explicit user confirmation before AI-proposed events count. The card flips as soon as a button is pressed. */
function EventCard({
  events,
  decisions,
  error,
  onDecide,
  onUndo,
}: {
  events: ExtractedHealthEvent[];
  decisions: Decisions;
  error?: string;
  onDecide: (ids: string[], confirmed: boolean) => void;
  onUndo: (id: string) => Promise<void>;
}) {
  const resultRef = useRef<HTMLDivElement>(null);
  const [undoing, setUndoing] = useState<string | null>(null);
  const undo = async (id: string) => { setUndoing(id); await onUndo(id); setUndoing(null); };
  const view = cardView(events, decisions);
  const { pendingIds, saved, skipped, withdrawn, removed, checking, resolved, recordSaved, decidable } = view;

  // The buttons that had focus disappear on resolve; hand focus to the result so keyboard users aren't dropped.
  // A card that arrives already saved had no buttons, so it takes no focus.
  const wasResolved = useRef(resolved);
  useEffect(() => {
    if (resolved && !wasResolved.current && document.activeElement === document.body) resultRef.current?.focus();
    wasResolved.current = resolved;
  }, [resolved]);

  if (resolved) {
    if (saved.length) {
      return (
        <div ref={resultRef} tabIndex={-1} role="status" className="saved-chips bubbles-pop-in outline-offset-4">
          <p className="saved-head">
            <span aria-hidden="true" className="mr-1 inline-block align-[-3px]"><Icon d={ICONS.check} size={16} strokeWidth={3} /></span>
            {recordSaved ? "Saved to your health record" : "Saved"}
          </p>
          <ul>
            {saved.map((event) => (
              <li key={event.id} className="saved-chip">
                <span data-private>{event.description}</span>
                {canUndo(event) && (
                  <button type="button" disabled={undoing === event.id} aria-label={`Undo ${eventLabel(event)}`} onClick={() => undo(event.id!)}>Undo</button>
                )}
              </li>
            ))}
          </ul>
          {(skipped.length > 0 || removed.length > 0) && (
            <p className="pearl-note">{[skipped.length ? `Skipped ${skipped.length}` : "", removed.length ? `Removed ${removed.length}` : ""].filter(Boolean).join(" · ")}</p>
          )}
          {error && <p role="alert" className="m-0 text-body-sm font-bold text-bubbles-urgent">{error}</p>}
        </div>
      );
    }
    return (
      <div ref={resultRef} tabIndex={-1} role="status" className="pearl-note outline-offset-4" style={{ margin: 0 }}>
        {removed.length
          ? "Removed. Nothing from this message is saved."
          : withdrawn.length === decidable.length
            ? "This was taken back. Nothing from this message is saved."
            : "Okay, nothing from this message was saved."}
      </div>
    );
  }

  const many = decidable.length > 1;
  return (
    <section
      aria-label="Health details Bubbles noticed"
      className="flex flex-col gap-2 border-l-2 border-[color:var(--gold-line)] pl-4"
    >
      <h3 className="pearl-eyebrow">
        {decidable.length ? `Noted. Should I keep ${many ? "these" : "this"}?` : "Bubbles noticed"}
      </h3>
      <ul className="m-0 flex list-none flex-col gap-2 p-0">
        {events.map((event, idx) => {
          const state = eventState(event, decisions);
          const conf = confidenceLabel(event.confidence);
          const note = eventNote(event);
          const day = eventDayLabel(event.date);
          const denied = event.notPresent.length > 0;
          const struck = state === "retracted" ? "line-through" : "";
          return (
            <li key={event.id ?? `${event.eventType}-${idx}`} className="flex flex-wrap items-center justify-between gap-2 py-1">
              <div data-private className="min-w-0 text-body-sm">
                {denied ? (
                  <>
                    <strong className="font-extrabold">Not present</strong>
                    <span className="text-ink-soft"> · {event.notPresent.join(", ")}</span>
                  </>
                ) : (
                  <>
                    <strong className={`font-extrabold ${struck}`}>{eventLabel(event)}</strong>
                    <span className={`text-ink-soft ${struck}`}> · {event.description}</span>
                  </>
                )}
                {day && !denied && <span className={`block text-chip text-ink-soft ${struck}`}>For {day}</span>}
                {conf && !denied && <span className="block text-chip text-ink-soft">Bubbles&apos; confidence: {conf}</span>}
                {note && <span className="block text-chip text-ink-soft">{note}</span>}
              </div>
              {state === "saved" && (
                <span className="inline-flex items-center gap-1 text-body-sm font-extrabold text-bubbles-grape-deep">
                  <Icon d={ICONS.check} size={16} strokeWidth={3} />
                  Saved
                  {canUndo(event) && (
                    <button type="button" disabled={undoing === event.id} aria-label={`Undo ${eventLabel(event)}`} onClick={() => undo(event.id!)} className="pearl-link ml-2">Undo</button>
                  )}
                </span>
              )}
              {state === "dismissed" && <span className="text-body-sm font-extrabold text-ink-soft">Skipped</span>}
              {state === "retracted" && <span className="text-body-sm font-extrabold text-ink-soft">Withdrawn</span>}
              {state === "removed" && <span className="text-body-sm font-extrabold text-ink-soft">Removed</span>}
              {state === "checking" && <span className="text-body-sm font-extrabold text-ink-soft">Checking…</span>}
              {many && event.isConfirmable && event.id && !state && (
                <div className="flex gap-2">
                  <button type="button" onClick={() => onDecide([event.id!], true)} className="pearl-link" aria-label={`Keep ${eventLabel(event)}`}>
                    Keep
                  </button>
                  <button type="button" onClick={() => onDecide([event.id!], false)} className="pearl-link" style={{ color: "var(--ink-soft)" }} aria-label={`Not right: ${eventLabel(event)}`}>
                    Not right
                  </button>
                </div>
              )}
            </li>
          );
        })}
      </ul>
      {/* One thing left among several already has its own Keep and Not right; a second pair would be a duplicate. */}
      {pendingIds.length > (many ? 1 : 0) && (
        <div className="flex flex-wrap gap-2">
          <button type="button" onClick={() => onDecide(pendingIds, true)} className="pearl-link">
            {pendingIds.length === 1 ? "Keep" : "Keep all"}
          </button>
          <button type="button" onClick={() => onDecide(pendingIds, false)} className="pearl-link" style={{ color: "var(--ink-soft)" }}>
            Not right
          </button>
        </div>
      )}
      {checking && <p role="status" className="m-0 text-body-sm font-bold text-ink-soft">Saving, checking…</p>}
      {error && (
        <p role="alert" className="m-0 text-body-sm font-bold text-bubbles-urgent">
          {error}
        </p>
      )}
    </section>
  );
}

/**
 * The one question Bubbles asks before it sends a message to an outside AI model. The yes (or the no) is stored on the server and can be changed in Settings.
 * The card itself says what is sent: it can sit under a reply that does not (an urgent message from someone who has not said yes yet).
 * After a "No, not now" the card is replaced by one quiet line, so the question is not put again on every message.
 */
function ConsentCard({
  busy,
  declined,
  onAllow,
  onDecline,
  onReconsider,
}: {
  busy: boolean;
  declined: boolean;
  onAllow: () => void;
  onDecline: () => void;
  onReconsider: () => void;
}) {
  if (declined) {
    return (
      <div role="group" aria-label="AI replies are off" className="flex flex-wrap items-center gap-x-3 gap-y-1 rounded-[20px] bg-tint-sky px-4 py-2">
        <p className="m-0 text-body-sm font-bold text-bubbles-sky-deep">AI replies are off for now.</p>
        <button type="button" onClick={onReconsider} className="min-h-[44px] rounded-full px-2 text-body-sm font-extrabold text-bubbles-sky-deep underline">
          Turn on
        </button>
      </div>
    );
  }
  const same = "bubbles-press inline-flex min-h-[44px] w-full items-center justify-center rounded-full px-5 text-body-sm font-extrabold disabled:cursor-wait disabled:opacity-70 sm:w-auto";
  return (
    <div role="group" aria-label="Allow an outside AI model" className="flex flex-col gap-3 rounded-[20px] bg-tint-sky p-4">
      <p className="m-0 text-body-sm font-bold text-bubbles-sky-deep">
        If you say yes, this message, your recent messages here and a short summary of your profile and notes (such as your date of birth, gender and
        recent entries) go to an outside AI model.
      </p>
      <div className="flex flex-wrap gap-2">
        <button type="button" onClick={onAllow} disabled={busy} className={`${same} bg-bubbles-pink-ink text-on-brand`}>
          {busy ? "Saving..." : "Yes, allow and continue"}
        </button>
        <button type="button" onClick={onDecline} disabled={busy} className={`${same} border-2 border-bubbles-pink-ink bg-surface text-bubbles-pink-ink`}>
          No, not now
        </button>
      </div>
      <p className="m-0 text-caption font-semibold text-bubbles-sky-deep">You can change this any time in Settings.</p>
    </div>
  );
}

const THUMB_UP = "M7 11v9H4v-9zM7 11l4-8a2 2 0 0 1 2 2v4h6a2 2 0 0 1 2 2.3l-1.2 7a2 2 0 0 1-2 1.7H7";
const THUMB_DOWN = "M17 13V4h3v9zM17 13l-4 8a2 2 0 0 1-2-2v-4H5a2 2 0 0 1-2-2.3l1.2-7A2 2 0 0 1 6.2 5H17";

/** "Was this helpful?" under a calm reply. The server stores a rating and one fixed reason, never the text. */
function ReplyFeedback({
  feedback,
  busy,
  failed,
  onRate,
}: {
  feedback?: Feedback;
  busy: boolean;
  failed: boolean;
  onRate: (rating: Rating, reason?: FeedbackReason) => void;
}) {
  const labelId = useId();
  const rated = feedback?.rating;
  const button = (rating: Rating, label: string, d: string) => (
    <button
      type="button"
      aria-pressed={rated === rating}
      aria-label={label}
      disabled={busy}
      onClick={() => onRate(rating)}
      className={`bubbles-press inline-flex h-11 w-11 items-center justify-center rounded-full border disabled:cursor-not-allowed disabled:opacity-60 ${
        rated === rating ? "border-bubbles-grape bg-tint-grape text-bubbles-grape-deep" : "border-line bg-surface text-muted hover:border-line-strong hover:text-ink"
      }`}
    >
      <Icon d={d} size={18} strokeWidth={2} />
    </button>
  );
  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
      <span className="text-body-sm font-bold text-muted" id={labelId}>Was this helpful?</span>
      <div role="group" aria-labelledby={labelId} className="flex gap-1.5">
        {button("up", "Yes, this helped", THUMB_UP)}
        {button("down", "No, this did not help", THUMB_DOWN)}
      </div>
      {rated === "up" && <span role="status" className="text-body-sm font-bold text-muted">Thanks, noted.</span>}
      {failed && <span role="alert" className="text-body-sm font-bold text-bubbles-urgent">Couldn&apos;t save that. Try again.</span>}
      {rated === "down" && (
        <div role="group" aria-label="What went wrong?" className="flex w-full flex-wrap gap-2 pt-1">
          {FEEDBACK_REASONS.map((r) => (
            <button
              key={r.id}
              type="button"
              aria-pressed={feedback?.reason === r.id}
              disabled={busy}
              onClick={() => onRate("down", r.id)}
              className={`bubbles-press min-h-[44px] rounded-full border px-4 text-body-sm font-extrabold disabled:opacity-60 ${
                feedback?.reason === r.id ? "border-bubbles-grape bg-tint-grape text-bubbles-grape-deep" : "border-line bg-surface text-ink-soft hover:border-line-strong"
              }`}
            >
              {r.label}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

/** One Bubbles reply: safety banner, the answer, sources, and the save-to-record card. */
/** The small things under a reply. Each is a plain list item; a chart has a text summary for screen readers, never colour alone. */
function ReplyBlocks({ blocks, onSave }: { blocks: ReplyBlock[]; onSave: (eventId: string) => void }) {
  return (
    <ul aria-label="About this reply" className="m-0 flex list-none flex-col gap-2 p-0">
      {blocks.map((b, i) => {
        if (b.type === "chart") {
          const segments = sparkSegments(b);
          return (
            <li key={i} className="rounded-2xl border border-line bg-surface px-4 py-3">
              <p className="m-0 text-body-sm font-extrabold text-ink">{b.label} · last {b.days} days</p>
              <svg viewBox="0 0 100 40" role="img" aria-label={chartSummary(b)} className="mt-2 h-12 w-full overflow-visible">
                {segments.map((seg, j) => (
                  <polyline key={j} points={seg.map(([x, y]) => `${x},${y}`).join(" ")} fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" className="text-bubbles-grape" />
                ))}
              </svg>
              <p className="m-0 text-chip text-ink-soft">{b.logged} of {b.days} days logged. Gaps are days with nothing logged.</p>
            </li>
          );
        }
        if (b.type === "save") {
          return (
            <li key={i}>
              <button type="button" onClick={() => onSave(b.eventId)} className="bubbles-press min-h-[44px] rounded-full border border-bubbles-pink-ink px-4 text-body-sm font-extrabold text-bubbles-pink-ink">
                Save this: {b.label}
              </button>
            </li>
          );
        }
        if (b.type === "link") {
          return (
            <li key={i}>
              <Link href={b.href} className="inline-flex min-h-[44px] items-center text-body-sm font-extrabold text-bubbles-grape-deep underline-offset-4 hover:underline">
                {b.label}
              </Link>
            </li>
          );
        }
        return (
          <li key={i} className="text-chip text-ink-soft">
            {b.text}
          </li>
        );
      })}
    </ul>
  );
}

export function BubblesReply({
  message,
  decisions,
  eventError,
  onDecide,
  onUndo,
  showAvatar = false,
  chips = [],
  onChip,
  chipsDisabled = false,
  feedback,
  feedbackBusy = false,
  feedbackFailed = false,
  onRate,
  onConsent,
  onDeclineConsent,
  onReconsider,
  consentDeclined = false,
  consentBusy = false,
}: {
  message: ChatMessage;
  decisions: Decisions;
  eventError?: string;
  onDecide: (ids: string[], confirmed: boolean) => void;
  onUndo: (id: string) => Promise<void>;
  /** First reply of a run: show the small Bubbles avatar. Urgent and withdrawn replies never show it. */
  showAvatar?: boolean;
  /** Follow-up chips for the newest reply only. Never passed for urgent replies. */
  chips?: string[];
  onChip?: (text: string) => void;
  chipsDisabled?: boolean;
  /** Thumbs: shown only on calm replies the server has saved. */
  feedback?: Feedback;
  feedbackBusy?: boolean;
  feedbackFailed?: boolean;
  onRate?: (rating: Rating, reason?: FeedbackReason) => void;
  /** Shown under the reply that asks for the yes. */
  onConsent?: () => void;
  onDeclineConsent?: () => void;
  onReconsider?: () => void;
  /** The person said "No, not now": show the quiet line instead of the question. */
  consentDeclined?: boolean;
  consentBusy?: boolean;
}) {
  if (message.retracted) {
    // The user corrected Bubbles: a calm card, no alert role, no red, no events or sources. The original text stays
    // available behind a disclosure so nothing is silently erased.
    return (
      <li data-kind={message.kind} className="flex w-full flex-col gap-3 self-start sm:max-w-[88%]">
        <div className="flex flex-col gap-2 rounded-[20px] border border-line bg-surface px-5 py-4 text-ink">
          <div role="status" className="flex flex-col gap-1.5">
            <h3 className="m-0 font-display text-h4 font-semibold">Earlier warning withdrawn</h3>
            <p className="m-0 text-body-sm text-ink-soft">{retractionNote(message.retractionConcepts)}</p>
          </div>
          <details className="text-body-sm text-ink-soft">
            <summary className="flex min-h-[44px] cursor-pointer items-center font-extrabold">Show the original message</summary>
            <div data-private className="pt-2 text-body leading-relaxed opacity-80">
              <MessageBody content={message.content} />
            </div>
          </details>
        </div>
      </li>
    );
  }

  if (isUrgentMessage(message)) {
    // Plain and unmistakable: no mascot, no motion, no playful styling, nothing else competing.
    const today = message.safetyState === "URGENT";
    const call = message.safetyCall ?? [];
    const emergency = call[0]?.number ?? "your local emergency number";
    return (
      <li data-kind={message.kind} data-safety="urgent" className="flex w-full flex-col gap-3 self-start sm:max-w-[88%]">
        <div role="alert" className="bg-bubbles-urgent px-5 py-5 text-white sm:px-6">
          <h3 className="m-0 flex items-center gap-2 font-sans text-[1.125rem] leading-snug text-white">
            <Icon d={ICONS.urgent} size={22} />
            {today ? "Please get medical care today" : "Get urgent help now"}
          </h3>
          <p className="m-0 mt-1.5 text-body font-medium">
            {reasonSentence(message.safetyReasons, message.safetyState)}
            {today
              ? `Please contact a clinician or urgent care today. If it gets worse or you feel unsafe, call ${emergency}.`
              : `If this is happening now or feels severe, call ${emergency} or go to the nearest emergency department.`}
          </p>
          <CallRow lines={call} />
        </div>
        <div className="border border-line bg-surface px-5 py-4 text-body leading-relaxed text-ink sm:px-6">
          <MessageBody content={message.content} />
        </div>
        {message.harbor && <HarborHelp harbor={message.harbor} />}
      </li>
    );
  }

  if (message.harbor) {
    // Safe Harbor: plain text, no mascot, no tint, no card. The same text a person would get from a calm friend, and the ways to reach people.
    return (
      <li data-kind="safe_harbor" className="flex w-full flex-col gap-4 self-start sm:max-w-[min(92%,44rem)]">
        <div data-private className="border-l-2 border-line-strong py-1 pl-4 text-body leading-relaxed text-ink [overflow-wrap:anywhere]">
          <MessageBody content={message.content} />
        </div>
        <HarborHelp harbor={message.harbor} />
        {onChip && <HarborChips labels={chips} disabled={chipsDisabled} onPick={onChip} />}
      </li>
    );
  }

  const unsure = message.safetyState === "POTENTIAL_REDFLAG_NEEDS_CLARIFICATION";
  return (
    <li data-kind={message.kind} className="bubbles-rise flex w-full items-start gap-2.5 self-start sm:max-w-[min(92%,44rem)]">
      {/* Fixed gutter so consecutive replies line up; only the first reply of a run shows Bubbles. */}
      {/* Never beside a caution banner (DESIGN.md: no mascot near urgent or caution states). */}
      <span className="mt-1 flex w-9 shrink-0 justify-center">{showAvatar && message.safetyLevel !== "AMBER" && <BubblesMascot size={36} animated={false} />}</span>
      <div className="flex min-w-0 flex-1 flex-col gap-3">
      {message.safetyLevel === "AMBER" && (
        <div data-safety="caution" className="flex items-start gap-2.5 bg-bubbles-caution px-4 py-3.5 text-body-sm font-medium text-white">
          <span className="mt-0.5">
            <Icon d={ICONS.warn} size={20} />
          </span>
          {unsure ? (
            <p className="m-0">
              <span className="sr-only">Caution. </span>
              <span className="block font-semibold">Bubbles isn&apos;t sure whether this is happening right now</span>
              {reasonSentence(message.safetyReasons, message.safetyState)}If it is happening now or feels severe, call your local emergency number.
            </p>
          ) : (
            <p className="m-0">
              <span className="sr-only">Caution. </span>
              Take care. {reasonSentence(message.safetyReasons, message.safetyState)}If it gets worse, feels severe or doesn&apos;t settle, contact a clinician or urgent care.
            </p>
          )}
        </div>
      )}
      <div data-private className="flex flex-col gap-3 py-1 text-body leading-relaxed text-ink [overflow-wrap:anywhere]">
        <MessageBody content={message.content} />
        <EvidenceRow evidence={message.evidence ?? []} confidence={message.confidence} />
      </div>
      {message.blocks && message.blocks.length > 0 && <ReplyBlocks blocks={message.blocks} onSave={(id) => onDecide([id], true)} />}
      {message.healthEvents && message.healthEvents.length > 0 && (
        <EventCard events={message.healthEvents} decisions={decisions} error={eventError} onDecide={onDecide} onUndo={onUndo} />
      )}
      {message.consentRequired && onConsent && onDeclineConsent && onReconsider && (
        <ConsentCard busy={consentBusy} declined={consentDeclined} onAllow={onConsent} onDecline={onDeclineConsent} onReconsider={onReconsider} />
      )}
      {onRate && message.role === "assistant" && !message.consentRequired && isRatableId(message.id) && (
        <ReplyFeedback feedback={feedback} busy={feedbackBusy} failed={feedbackFailed} onRate={onRate} />
      )}
      {chips.length > 0 && onChip && (
        <div role="group" aria-label="Suggested follow-ups" className="flex flex-wrap gap-x-5 gap-y-0.5">
          {chips.map((chip, i) => (
            <button
              key={`${i}-${chip}`}
              type="button"
              disabled={chipsDisabled}
              onClick={() => onChip(chip)}
              className="pearl-suggest text-left disabled:cursor-not-allowed disabled:opacity-60"
            >
              {chip}
            </button>
          ))}
        </div>
      )}
      </div>
    </li>
  );
}

export function ConversationList({
  items,
  state,
  activeId,
  onSelect,
  onNew,
  onRetry,
  heading = true,
}: {
  items: ConversationSummary[];
  state: "loading" | "error" | "ready";
  activeId?: string;
  onSelect: (id: string) => void;
  onNew: () => void;
  onRetry: () => void;
  /** The drawer already has its own "History" title. */
  heading?: boolean;
}) {
  return (
    <div className="flex flex-col gap-2.5">
      <button
        type="button"
        onClick={onNew}
        className="bubbles-press flex min-h-[48px] items-center justify-center gap-2 rounded-full bg-bubbles-pink-ink px-4 text-body font-extrabold text-on-brand bubbles-glow"
      >
        <Icon d={ICONS.plus} strokeWidth={2.6} />
        New chat
      </button>
      {heading && <h2 className="m-0 px-1.5 pb-0.5 pt-3 text-label font-extrabold uppercase tracking-wide text-ink-soft">History</h2>}
      {state === "loading" && (
        <div role="status" aria-label="Loading history" className="flex flex-col gap-2">
          {[0, 1, 2].map((i) => (
            <span key={i} className="bubbles-skeleton block h-14 rounded-2xl" />
          ))}
        </div>
      )}
      {state === "error" && (
        <div role="alert" className="flex flex-col items-start gap-2 rounded-2xl bg-tint-pink px-3.5 py-3 text-body-sm text-ink">
          Bubbles couldn&apos;t load your history.
          <button type="button" onClick={onRetry} className="min-h-[44px] rounded-full border border-line-strong bg-surface px-4 text-body-sm font-extrabold">
            Try again
          </button>
        </div>
      )}
      {state === "ready" && items.length === 0 && (
        <p className="m-0 px-1.5 text-body-sm text-ink-soft">No chats yet. Your chats with Bubbles will appear here.</p>
      )}
      {state !== "loading" && items.length > 0 && (
        <>
          {groupByMode(items).map((group) => (
            <section key={group.label ?? "all"} aria-label={group.label ?? "Chats"}>
              {group.label && <h3 className="m-0 px-1.5 pb-1 pt-3 text-label font-extrabold uppercase tracking-wide text-ink-soft">{group.label}</h3>}
              <ul className="m-0 flex list-none flex-col gap-1 p-0">
                {group.items.map((c) => {
                  const active = c.id === activeId;
                  return (
                    <li key={c.id}>
                      <button
                        type="button"
                        onClick={() => onSelect(c.id)}
                        aria-current={active ? "true" : undefined}
                        className={`flex min-h-[48px] w-full flex-col gap-0.5 rounded-2xl px-3.5 py-2.5 text-left transition-colors ${
                          active ? "bg-surface shadow-[inset_3px_0_0_var(--brand)]" : "hover:bg-surface"
                        }`}
                      >
                        <strong className="block w-full truncate text-body-sm font-extrabold text-ink">{c.title}</strong>
                        <span className="text-chip text-ink-soft">{c.when}</span>
                      </button>
                    </li>
                  );
                })}
              </ul>
            </section>
          ))}
        </>
      )}
    </div>
  );
}

/** Tap-to-call buttons on an urgent card. A link only: the phone asks before it dials. "More numbers" opens the Help now sheet. */
function CallRow({ lines }: { lines: CallLine[] }) {
  return (
    <div className="mt-3 flex flex-wrap gap-2">
      {lines.map((line) => (
        <a
          key={line.number}
          href={telLink(line.number)}
          className="inline-flex min-h-11 items-center rounded-full bg-white px-4 font-bold text-bubbles-urgent no-underline"
        >
          Call {line.number}
          <span className="sr-only">, {line.name}</span>
        </a>
      ))}
      <button
        type="button"
        onClick={openHelp}
        className="inline-flex min-h-11 items-center rounded-full border border-white/70 px-4 font-bold text-white"
      >
        {lines.length ? "More numbers" : "Help numbers"}
      </button>
    </div>
  );
}
