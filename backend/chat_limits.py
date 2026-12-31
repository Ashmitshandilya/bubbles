"""How much one person may ask the chat for, so the shared free AI quota lasts for everyone.

Two limits, both per person: messages a minute (main._chat_limiter) and replies written by an outside AI model a day (``DailyQuota``).
Neither may ever hold back a safety reply, so both ask ``safety_comes_first`` before refusing anything: such a message is always answered,
and over the model's daily limit it is still answered at once, with the fixed safety copy where there is some.
"""
from __future__ import annotations

import os
import re
import threading
from datetime import datetime, timezone
from typing import Any

import doc_store
import locale_support
import safe_harbor
from chat_pipeline import Turn, standing_safety_reply
from safety_engine import assess_safety

KIND = "chat_quota"
KEY = "day"

DAILY = int(os.getenv("BUBBLES_AI_DAILY_LIMIT", "30"))
"""Model-written replies one person may have in a day (UTC)."""
SAFETY_DAILY = int(os.getenv("BUBBLES_AI_SAFETY_DAILY_LIMIT", "150"))
"""Where even safety-worded messages stop reaching a model. No real day comes near it; it stops the wording being used to empty the quota."""

SLOW_DOWN = ("You're sending messages very quickly. Please wait a minute and try again. If you are in danger or this is an emergency, "
             "call your local emergency number now.")
USED_UP = ("You've used today's AI replies, so I can't write a full answer to this one. They open again at midnight UTC (5:30 AM in India). "
           "Logging, your own numbers and the trackers still work. If something feels urgent, please call a doctor or your local emergency number.")


def reads_as_urgent(text: str) -> bool:
    """The same question from the words alone, for the address limits that run before anyone is signed in or anything is read."""
    return assess_safety(text).state != "NO_REDFLAG" or safe_harbor.assess(text, [], None).tier >= 1


def safety_comes_first(turn: Turn) -> bool:
    """True when this turn must never be limited or turned away: anything triage or Safe Harbor flagged, an answer to a safety question,
    or a message sent while a safety reply still stands."""
    return bool(turn.safety.state != "NO_REDFLAG" or turn.harbor.tier >= 1 or turn.harbor.deterministic or turn.follow.screen
                or standing_safety_reply(turn.last_reply))


_SELF_HARM = re.compile(r"\b(?:suicid\w*|self[- ]harm\w*|(?:want|wants|wanted|going|gonna|try|tried|trying|plan|planning)\s+(?:to\s+)?"
                        r"(?:die|kill\s+(?:myself|himself|herself|themselves|themself|someone)|end\s+(?:it|my\s+life|their\s+life|her\s+life|his\s+life)))\b", re.I)


def with_safety_numbers(turn: Turn, reply: str, message: str) -> str:
    """M-001: a reply written without a model (the daily limit, or fixed copy) still names 112 and Tele-MANAS when the message is about safety
    (a flagged turn, or a message that talks of wanting to die or self-harm, including about someone else). Only adds numbers, never routes."""
    if not (safety_comes_first(turn) or _SELF_HARM.search(message or "")):
        return reply
    line = locale_support.crisis_lines(turn.country)
    return reply if line in reply else f"{reply}\n\n{line}"


class DailyQuota:
    """Model replies used today, by person. The count is kept in memory and in a signed ``chat_quota`` document, so it survives a restart;
    the higher of the two is believed, so deleting one's data does not hand out a new day."""

    MAX_PEOPLE = 50_000

    def __init__(self) -> None:
        self._used: dict[tuple[str, str], int] = {}
        self._lock = threading.Lock()

    @staticmethod
    def _today() -> str:
        return datetime.now(timezone.utc).date().isoformat()

    def used(self, db: Any, uid: str) -> int:
        day = self._today()
        with self._lock:
            known = self._used.get((uid, day))
        if known is not None:
            return known
        try:
            doc = doc_store.get(db, uid, KIND, KEY) or {}
            stored = int(doc.get("used", 0)) if doc.get("day") == day else 0
        except Exception:  # noqa: BLE001 - a counter that cannot be read must never stop a reply
            stored = 0
        with self._lock:
            if len(self._used) >= self.MAX_PEOPLE:
                self._used = {k: v for k, v in self._used.items() if k[1] == day}
            return self._used.setdefault((uid, day), stored)

    def take(self, db: Any, uid: str, *, limit: int) -> bool:
        """Counts one model call if the person is under ``limit`` today. False: do not call the model."""
        self.used(db, uid)
        day = self._today()
        with self._lock:
            count = self._used.get((uid, day), 0)
            if count >= limit:
                return False
            self._used[(uid, day)] = count + 1
        return True

    def save(self, db: Any, uid: str) -> None:
        """Writes today's count down (run after the reply is out)."""
        day = self._today()
        with self._lock:
            count = self._used.get((uid, day))
        if count is None:
            return
        try:
            doc_store.put(db, uid, KIND, KEY, {"day": day, "used": count})
        except Exception:  # noqa: BLE001 - the in-memory count still stands
            pass


ai_quota = DailyQuota()
