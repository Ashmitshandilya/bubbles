"""Live reply streaming that stays safe (Renovation 2, Phase 5).

The model answers with a JSON envelope (``response``, ``health_events``, ``sentiment``...). Three small parts turn that into text a person can
read while it is still being written, without one unchecked word reaching the screen:

* ``ResponseReader`` pulls the ``response`` string out of the JSON as it arrives (escapes, ``\\uXXXX`` pairs, a key that is not first).
* ``SentenceGuard`` holds the text until a sentence is finished, runs the per-sentence output checks (names restored, attribution, doses, Heart-to-heart
  verdicts, one question) and only then lets the sentence out. A sentence a check removes is never sent.
* ``ReplyStream`` is the object a provider feeds raw model output into; it owns both and hands finished sentences to whoever is listening.

The finished reply still goes through the same whole-reply checks as before; the ``done`` event carries it, and the client swaps it in when it
differs from what was streamed. Once text was sent, no other provider starts over (the screen would show two answers): a failure then ends in the
degraded reply in ``done``.
"""
from __future__ import annotations

import re
import threading
from typing import Any, Callable

import name_privacy
import response_quality
import scope_guard
import talk_plan
from response_quality import strip_attribution

_SENTENCE_END = re.compile(r"(?<=[.!?।])\s+|\n+")


class StreamCommitted(Exception):
    """A provider attempt wanted to start over after text had already been sent to the person."""


class ResponseReader:
    """Incremental reader for the top-level ``"response"`` string of a JSON object. ``feed(chunk)`` returns the newly decoded text (possibly ''), nothing for
    any other key, nothing for a value that is not a string. Never raises: bad input just ends the reading (``broken``)."""

    _ESCAPES = {'"': '"', "\\": "\\", "/": "/", "b": "\b", "f": "\f", "n": "\n", "r": "\r", "t": "\t"}

    def __init__(self, key: str = "response") -> None:
        self.key = key
        self.depth = 0
        self.mode = "idle"      # idle | key | after_key | value | target | skip_string | done
        self.expect_key = False
        self.key_chars: list[str] = []
        self.pending_key = ""
        self.escape = ""        # "" | "\\" | "\\u" plus hex digits
        self.high = ""          # a high surrogate waiting for its pair
        self.finished = False
        self.broken = False
        self.seen = False

    def feed(self, chunk: str) -> str:
        out: list[str] = []
        try:
            for ch in chunk or "":
                self._step(ch, out)
        except Exception:  # noqa: BLE001 - a reader must never take a reply down
            self.broken = True
        return "".join(out)

    # one character at a time keeps the escape and nesting rules in one place; replies are a few hundred characters
    def _step(self, ch: str, out: list[str]) -> None:
        mode = self.mode
        if mode == "target":
            self._target(ch, out)
        elif mode in ("key", "skip_string"):
            self._string(ch, mode)
        elif mode == "idle":
            if ch == "{" and self.depth == 0:
                self.depth, self.expect_key, self.mode = 1, True, "value_or_key"
        elif mode == "value_or_key":
            self._structure(ch)
        elif mode == "after_key":
            if ch == ":":
                self.mode = "value"
        elif mode == "value":
            if ch.isspace():
                return
            if ch == '"':
                self.mode = "target" if self.pending_key == self.key and not self.seen else "skip_string"
                if self.mode == "target":
                    self.seen = True
                return
            self.mode = "value_or_key"
            self.expect_key = False
            self._structure(ch)

    def _structure(self, ch: str) -> None:
        if ch == '"':
            if self.depth == 1 and self.expect_key:
                self.mode, self.key_chars = "key", []
            else:
                self.mode = "skip_string"
        elif ch in "{[":
            self.depth += 1
            self.expect_key = False
        elif ch in "}]":
            self.depth -= 1
            if self.depth <= 0:
                self.finished, self.mode = True, "done"
        elif ch == "," and self.depth == 1:
            self.expect_key = True

    def _string(self, ch: str, mode: str) -> None:
        # Inside a key or a skipped string: only escapes and the closing quote matter.
        if self.escape:
            self.escape = ""
            if mode == "key":
                self.key_chars.append(ch)
            return
        if ch == "\\":
            self.escape = "\\"
            return
        if ch == '"':
            if mode == "key":
                self.pending_key = "".join(self.key_chars)
                self.mode, self.expect_key = "after_key", False
            else:
                self.mode = "value_or_key"
            return
        if mode == "key":
            self.key_chars.append(ch)

    def _target(self, ch: str, out: list[str]) -> None:
        if self.escape:
            if self.escape == "\\":
                if ch == "u":
                    self.escape = "\\u"
                else:
                    self.escape = ""
                    out.append(self._ESCAPES.get(ch, ch))
                return
            self.escape += ch
            if len(self.escape) == 6:      # "\\u" + four hex digits
                code = int(self.escape[2:], 16)
                self.escape = ""
                if 0xD800 <= code < 0xDC00:
                    self.high = chr(code)
                    return
                if 0xDC00 <= code < 0xE000 and self.high:
                    out.append(chr(0x10000 + ((ord(self.high) - 0xD800) << 10) + (code - 0xDC00)))
                    self.high = ""
                    return
                self.high = ""
                out.append(chr(code) if not 0xD800 <= code < 0xE000 else "�")
            return
        if self.high and ch != "\\":
            out.append("�")
            self.high = ""
        if ch == "\\":
            self.escape = "\\"
        elif ch == '"':
            self.mode = "value_or_key"
            self.expect_key = False
        else:
            out.append(ch)


class SentenceGuard:
    """Holds text until a sentence ends, checks it, and releases it. ``push`` returns the pieces that may be shown now; ``flush`` the last one.

    The checks are the sentence-level ones the finished reply goes through (``main._chat_respond``): names put back, attribution rewritten, a medicine with an
    amount dropped, a Heart-to-heart verdict or stereotype dropped, a second question dropped when the plan allows one. The whole-reply decisions (the pharmacist
    note, the neutral line, the fallback line) belong to ``done``."""

    def __init__(self, *, people: dict | None = None, user_message: str = "", orbit: bool = False, one_question: bool = False, instructions: str = "") -> None:
        self.instructions = instructions
        self.stopped = False   # set once a sentence held code or the instructions: nothing after it is streamed, and ``done`` carries the fixed reply
        self.people = people or {}
        self.orbit = orbit
        self.ask_astro = response_quality.asks_astrology(user_message)
        self.one_question = one_question
        self.buf = ""
        self.asked = False
        self.sent = False
        self.removed: list[str] = []

    def push(self, text: str) -> list[str]:
        self.buf += text
        out: list[str] = []
        while True:
            m = _SENTENCE_END.search(self.buf)
            if not m:
                break
            sentence, sep = self.buf[: m.start()], self.buf[m.start(): m.end()]
            self.buf = self.buf[m.end():]
            piece = self._check(sentence)
            if piece:
                out.append(piece + sep)
        return out

    def flush(self) -> list[str]:
        sentence, self.buf = self.buf, ""
        piece = self._check(sentence)
        return [piece] if piece else []

    def _check(self, sentence: str) -> str:
        if not sentence.strip():
            return ""
        if self.stopped or scope_guard.leaked(sentence, self.instructions):
            self.stopped = True
            return ""
        if self.people:
            sentence = name_privacy.unmask(sentence, self.people)
        sentence = strip_attribution(sentence)
        if response_quality.is_dose_sentence(sentence):
            self.removed.append("dose")
            return ""
        if self.orbit:
            code = response_quality.orbit_sentence_code(sentence, self.ask_astro)
            if code:
                self.removed.append(code)
                return ""
        if self.one_question and sentence.rstrip().endswith("?"):
            if self.asked:
                self.removed.append("second_question")
                return ""
            self.asked = True
        if not self.sent:
            sentence = sentence.lstrip()
        self.sent = True
        return sentence


def can_stream(plan: Any) -> bool:
    """A plan that puts a fixed line first or filters claims about the other person needs the whole reply: those replies are sent whole."""
    return plan is None or not (getattr(plan, "label", None) or (getattr(plan, "extra", None) or {}).get("guard"))


class ReplyStream:
    """What a provider feeds raw model output into. ``on_piece`` receives each checked piece (called from the provider's thread). Not configured, it does nothing."""

    def __init__(self, on_piece: Callable[[str], None]) -> None:
        self.on_piece = on_piece
        self.guard: SentenceGuard | None = None
        self.reader = ResponseReader()
        self.lock = threading.Lock()
        self.sent_text = ""
        self.attempts = 0
        self.first_piece_at: float | None = None
        self._clock: Callable[[], float] = __import__("time").perf_counter
        self.started_at = self._clock()

    def configure(self, guard: SentenceGuard) -> None:
        self.guard = guard

    @property
    def active(self) -> bool:
        return self.guard is not None

    @property
    def committed(self) -> bool:
        return bool(self.sent_text)

    def begin(self) -> None:
        """A provider attempt starts. Allowed again only while nothing was sent."""
        with self.lock:
            if self.committed:
                raise StreamCommitted("text was already sent")
            self.attempts += 1
            self.reader = ResponseReader()
            if self.guard is not None:
                old = self.guard
                self.guard = SentenceGuard(people=old.people, orbit=old.orbit, one_question=old.one_question)
                self.guard.ask_astro = old.ask_astro

    def feed(self, raw: str) -> None:
        if self.guard is None or not raw:
            return
        with self.lock:
            text = self.reader.feed(raw)
            if text:
                self._send(self.guard.push(text))

    def end(self) -> None:
        """The provider's answer parsed as a whole: release the last, unfinished sentence."""
        if self.guard is None:
            return
        with self.lock:
            self._send(self.guard.flush())

    def _send(self, pieces: list[str]) -> None:
        for piece in pieces:
            if self.first_piece_at is None:
                self.first_piece_at = self._clock() - self.started_at
            self.sent_text += piece
            self.on_piece(piece)

    def matches(self, final_text: str) -> bool:
        """True when the reply that was finally saved says what was streamed (whitespace aside). Measured, not enforced: ``done`` always replaces."""
        squash = lambda s: re.sub(r"\s+", " ", s or "").strip()   # noqa: E731
        return bool(self.sent_text) and squash(final_text).startswith(squash(self.sent_text))


def plan_allows_questions(plan: Any) -> bool:
    return plan is not None and plan.need in talk_plan.RELATIONSHIP_NEEDS
