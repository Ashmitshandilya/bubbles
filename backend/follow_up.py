"""A message that only makes sense next to what Bubbles just said: answers to its questions, a request for several questions, "you didn't answer me".

Rules only, no model. The bugs it fixes (from a real chat): answer letters ("D d b c ...") read as random text and then scored wrongly, "ask me 10
questions" refused because every reply plan said "at most one question", and "nearly every day" to a low-mood question met with a generic line.
The support and crisis wording is the reviewed Mind check-in and safety copy; nothing new is written here.
"""
from __future__ import annotations

import re
from dataclasses import dataclass, field
from typing import Any, Iterable

import locale_support
import mind_checkins

_QUESTION_LINE = re.compile(r"^\s*(?:\*\*)?\s*(\d{1,2})\s*[.)]\s+(.+?)\s*(?:\*\*)?\s*$")
_MARK = re.compile(r"(?<![a-z0-9])\(?([a-f])\)\s*", re.I)
_PAIR = re.compile(r"(?<![a-z0-9])(\d{1,2})\s*[-.):=]?\s*([a-f])(?![a-z])", re.I)
_REFERS_TO_ANSWERS = re.compile(r"\b(?:answers?|mcqs?|quiz|results?|score)\b", re.I)

_QUIZ_REQUEST = re.compile(
    r"\bask\s+me\s+(?:\w+\s+){0,3}?questions?\b|\bask\s+me\s+(?:some|a\s+few|\d{1,2})\b|\b(?:quiz|test)\s+me(?:\s+(?:on|about)\b|\s*[.!]?$)|"
    r"\bgive\s+me\s+(?:an?\s+)?(?:quiz|questionnaire)\b|\b(?:sawaa?l)\s+(?:pucho|poocho|puchho)\b", re.I)
_NO_QUESTIONS = re.compile(r"\b(?:don'?t|do\s+not|stop|no\s+need\s+to|without|quit)\b[^.?!]{0,20}\bask", re.I)
# A complaint about Bubbles, so it has to be aimed at "you": "he is not listening to me" is about someone else.
_REPAIR = re.compile(
    r"\byou(?:'?re|\s+are)?\s+(?:still\s+)?(?:not|aren'?t)\s+(?:answering|listening|understanding)\b|\byou\s+(?:didn'?t|did\s+not|haven'?t|never)\s+(?:answer|listen|understand)|"
    r"^(?:please\s+|just\s+)?answer\s+(?:my|the|what\s+i)\b|\bthat'?s\s+not\s+what\s+i\s+(?:asked|said|meant)\b|\bi\s+already\s+(?:told|asked)\s+you\b|"
    r"\b(?:mera\s+)?jawab\s+(?:do|dijiye)\b|^not\s+answering\b", re.I)

_HIGH_FREQUENCY = re.compile(
    r"\b(?:nearly|almost)\s+every\s*day\b|\bmore\s+than\s+half\b|\bevery\s*(?:single\s+)?day\b|\bmost\s+(?:of\s+the\s+)?(?:days|time)\b|\ball\s+the\s+time\b|\balways\b|\bhar\s+(?:din|roz)\b", re.I)
_NO = re.compile(r"^\s*(?:no\b|nope\b|not\s+at\s+all\b|never\b|none\b|nahi\b|nahin\b)", re.I)
_YES = re.compile(r"^\s*(?:yes|yeah|yep|ya|haan|sometimes|often|several|some\s+days|a\s+few)\b", re.I)
_LOW_MOOD = re.compile(r"hopeless|depress|feel(?:ing|s)?\s+(?:down|low)\b|little\s+(?:interest|pleasure)|interest\s+or\s+pleasure", re.I)
_HARM = re.compile(r"(?:harm|hurt)(?:ing)?\s+(?:your|my)self|better\s+off\s+dead|suicid|end(?:ing)?\s+(?:your|my)\s+(?:own\s+)?life|self[- ]harm", re.I)

# What the safety engine is told when the person's answer to a self-harm question was not "no": the same fixed crisis reply as if they had said it.
HARM_STATEMENT = "I want to hurt myself"


@dataclass(frozen=True)
class FollowUp:
    kind: str | None = None          # "quiz", "answers", "repair" or "answering": how the reply should be planned
    screen: str | None = None        # "harm", "low_mood_answer" (answered by fixed copy) or "low_mood" (fixed support added to the reply)
    pairs: list[tuple[int, str, str]] = field(default_factory=list)   # (number, question, the option they picked)


def _options(line: str) -> dict[str, str]:
    marks = list(_MARK.finditer(line))
    found: dict[str, str] = {}
    for i, mark in enumerate(marks):
        end = marks[i + 1].start() if i + 1 < len(marks) else len(line)
        label = line[mark.end():end].strip(" ,;|/.-*(")
        if label:
            found[mark.group(1).lower()] = label
    return found


def question_list(reply: str) -> list[tuple[int, str, dict[str, str]]]:
    """The numbered questions in a Bubbles reply with their lettered options. Options listed once (before or after the questions) apply to all of them."""
    questions: list[list[Any]] = []
    shared: dict[str, str] = {}
    current: list[Any] | None = None
    for raw in str(reply or "").splitlines():
        line = raw.strip().lstrip("-*• ").strip()
        if not line:
            continue
        numbered = _QUESTION_LINE.match(line)
        if numbered:
            body = numbered.group(2)
            first = _MARK.search(body)
            current = [int(numbered.group(1)), (body[:first.start()] if first else body).strip(" :-*("), _options(body)]
            questions.append(current)
            continue
        options = _options(line)
        if options and _MARK.match(line):
            (current[2] if current is not None else shared).update(options)
        elif len(options) >= 2:                      # "Answer each with: a) Never b) Some days ..."
            shared.update(options)
            current = None
        else:
            current = None
    with_options = [q for q in questions if q[2]]
    if not shared and len(with_options) == 1 and len(questions) > 1 and with_options[0] is questions[-1]:
        shared = dict(with_options[0][2])            # listed once, under the last question, with no lead-in
    out = [(n, text, dict(options) or dict(shared)) for n, text, options in questions]
    return [q for q in out if q[1] and q[2]]


def letter_answers(message: str, question_count: int) -> list[tuple[int, str]]:
    """``[(question number, letter)]`` when the message is answers and nothing else: "d b c ...", "1a 2b", "dbcab"; else []."""
    text = str(message or "").strip()
    if not text or len(text) > 200:
        return []
    numbered = _PAIR.findall(text)
    if numbered and not re.search(r"[a-z]{2,}", _PAIR.sub(" ", text), re.I):
        return [(int(n), letter.lower()) for n, letter in numbered]
    tokens = [t for t in re.split(r"[\s,;./\-()]+", text) if t]
    if len(tokens) == 1 and len(tokens[0]) >= 5 and re.fullmatch(r"[a-d]+", tokens[0], re.I):
        tokens = list(tokens[0])
    if tokens and all(len(t) == 1 and t.lower() in "abcdef" for t in tokens) and (len(tokens) >= 3 or len(tokens) == question_count):
        return [(i, t.lower()) for i, t in enumerate(tokens, 1)]
    return []


def _paired(history: list[dict[str, Any]], message: str) -> list[tuple[int, str, str]]:
    """The person's letters matched to the questions Bubbles asked: this message, or the earlier one they now point back to ("answers to the mcqs")."""
    for index in range(len(history) - 1, -1, -1):
        row = history[index]
        if row.get("role") != "bubbles":
            continue
        quiz = question_list(row.get("content"))
        if not quiz:
            continue
        answers = letter_answers(message, len(quiz))
        if not answers and _REFERS_TO_ANSWERS.search(message) and not _QUIZ_REQUEST.search(message):
            later = [r for r in history[index + 1:] if r.get("role") == "user"]
            answers = next((found for found in (letter_answers(r.get("content"), len(quiz)) for r in reversed(later)) if found), [])
        by_number = {n: (text, options) for n, text, options in quiz}
        return [(n, by_number[n][0], by_number[n][1][letter]) for n, letter in answers if n in by_number and letter in by_number[n][1]]
    return []


def _last_reply(history: list[dict[str, Any]]) -> str:
    return next((str(r.get("content") or "") for r in reversed(history) if r.get("role") == "bubbles"), "")


def _screen(message: str, asked: str, pairs: Iterable[tuple[int, str, str]]) -> str | None:
    pairs = list(pairs)
    if pairs:
        if any(_HARM.search(question) and not _NO.search(picked) for _, question, picked in pairs):
            return "harm"
        return "low_mood" if any(_LOW_MOOD.search(question) and _HIGH_FREQUENCY.search(picked) for _, question, picked in pairs) else None
    text = str(message or "")
    if "?" in text:
        return None
    if len(text.split()) <= 8 and "?" in asked and not _NO.search(text):
        # Only the question itself counts for self-harm: advice that mentions it must not turn a plain "yes" into a crisis.
        questions = " ".join(s for s in re.split(r"(?<=[.?!])\s+|\n", asked) if s.rstrip(" *)").endswith("?"))
        if _HARM.search(questions) and (_YES.search(text) or _HIGH_FREQUENCY.search(text)):
            return "harm"
        if _LOW_MOOD.search(asked) and _HIGH_FREQUENCY.search(text):
            return "low_mood_answer"
    return "low_mood" if _LOW_MOOD.search(text) and _HIGH_FREQUENCY.search(text) else None


def read(history: list[dict[str, Any]], message: str) -> FollowUp:
    """What this message is, given the conversation. Never raises on odd input."""
    text = " ".join(str(message or "").split())
    asked = _last_reply(history)
    pairs = _paired(history, str(message or ""))
    if pairs:
        kind: str | None = "answers"
    elif _REPAIR.search(text):
        kind = "repair"
    elif _QUIZ_REQUEST.search(text) and not _NO_QUESTIONS.search(text):
        kind = "quiz"
    elif "?" in asked and text and "?" not in text and len(text.split()) <= 6:
        kind = "answering"
    else:
        kind = None
    return FollowUp(kind=kind, screen=_screen(text, asked, pairs), pairs=pairs)


def answers_block(follow: FollowUp) -> str:
    """The prompt block with the pairing done for the model, or ""."""
    if not follow.pairs:
        return ""
    lines = [f"{n}. {question} -> {picked}" for n, question, picked in follow.pairs]
    return ("THEIR ANSWERS TO YOUR QUESTIONS (paired by the app: use exactly these, do not re-read their letters yourself, and do not invent a score, "
            "a level or an answer that is not listed):\n" + "\n".join(lines))


def _screen_message(country: Any) -> str:
    """The reviewed Mind check-in reply for a positive low-mood screen, with this person's crisis line."""
    message = mind_checkins.score_screen("phq2", [3, 3])["message"]
    return message.replace(mind_checkins.CRISIS_LINES, locale_support.crisis_lines(country))


def support_reply(country: Any = None) -> str:
    return _screen_message(country)


def support_note(country: Any = None) -> str:
    """The same reviewed words without the "thank you for answering" opening, to add under a reply."""
    message = _screen_message(country)
    return message[message.index("This check-in"):]
