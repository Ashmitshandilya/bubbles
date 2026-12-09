"""Ranking and the daily budget for the "For you" inbox. Pure: candidates and a person's preferences in, the day's items out.

The rules, all pinned by tests:

* ``score = value x confidence x novelty x interest(kind, area)``. Value and confidence come from the step that made the candidate.
  Novelty falls for anything said in the last 14 days; interest is learned per person from Useful and Fewer like this (a Beta estimate).
* A ``care`` item always wins its day, whatever anything else scores.
* At most 3 items a day, at most 1 of them a question, at most 1 phone notification a day and 3 in any 7 days.
* After a positive check-in or a hard moment in Orbit, only support items are shown for 7 days (no playful item, milestone or nudge).
* "Not now" comes back no sooner than 3 days later. "Fewer like this" counts as two dismissals and hides that item for a month.
* The same thing is never said twice inside its quiet gap, and a one-time item (a milestone) is never repeated.
"""
from __future__ import annotations

from datetime import date, timedelta
from math import sqrt
from statistics import median
from typing import Any

import learning_pool

MAX_ITEMS = 3
MAX_QUESTIONS = 1
MAX_CARE = 2
PUSH_PER_DAY = 1
PUSH_PER_WEEK = 3
LATER_DAYS = 3
FEWER_DAYS = 30
NOVELTY_DAYS = 14
HOLD_DAYS = 7
EXPLORE = 0.15           # the small bonus that stops one bad day from silencing a kind for ever; it shrinks as answers arrive
KEEP_OPENS = 14
MIN_OPENS = 5
DEFAULT_MINUTE = 18 * 60  # when nothing is known about when this person opens the app
EARLY_MIN = 30            # the daily look starts this long before the person usually opens the app
LATE_MIN = 180            # ...and a phone notification is not sent later than this after it
KINDS = ("insight", "question", "nudge", "milestone", "care", "review")
# How long the same thing stays quiet after it was shown. A milestone is said once, a symptom that persists is mentioned weekly.
QUIET_DAYS = {"care": 7, "insight": 14, "question": 3, "nudge": 7, "milestone": 100_000, "review": 6}
SENSITIVE_AREAS = frozenset({"mind", "symptoms", "orbit", "cycle", "quit", "alcohol"})   # never named on a lock screen; a phone notification is generic anyway
ACTIONS = ("useful", "later", "fewer")
SKIP_LIMIT = 2            # a question skipped this many times is not asked again for SKIP_HOLD_DAYS (Phase L)
SKIP_HOLD_DAYS = 30


def default_prefs() -> dict[str, Any]:
    return {"enabled": True, "interest": {}, "seen": {}, "snooze": {}, "opens": [], "pushes": [], "tz": None, "last_open": None}


# --- learned interest -------------------------------------------------------------------------------------------------------------

def _mean(counts: dict[str, int] | None, prior: tuple[float, float] = (1.0, 1.0)) -> tuple[float, int]:
    u, d = int((counts or {}).get("useful", 0)), int((counts or {}).get("dismissed", 0))
    a, b = prior
    return (u + a) / (u + d + a + b), u + d


def interest(prefs: dict[str, Any], kind: str, area: str | None) -> float:
    """How much this person has found this kind (and area) useful: a Beta mean of their own answers, plus a bonus that shrinks with the count.
    The prior is Beta(1, 1), or the population prior for the kind when the nightly run has pooled enough people (``learning_pool``)."""
    table = prefs.get("interest") or {}
    mk, nk = _mean(table.get(f"kind:{kind}"), learning_pool.prior(kind))
    ma, _na = _mean(table.get(f"area:{area}")) if area else (0.5, 0)
    return 0.7 * mk + 0.3 * ma + EXPLORE / sqrt(1 + nk)


def novelty(prefs: dict[str, Any], ref: str, today: date) -> float:
    seen = (prefs.get("seen") or {}).get(ref)
    if not seen:
        return 1.0
    days = max(0, (today - date.fromisoformat(seen)).days)
    return 0.25 + 0.75 * min(1.0, days / NOVELTY_DAYS)


def score(prefs: dict[str, Any], cand: dict[str, Any], today: date) -> float:
    return round(float(cand["value"]) * float(cand["confidence"]) * novelty(prefs, cand["ref"], today) * interest(prefs, cand["kind"], cand.get("area")), 6)


def feedback(prefs: dict[str, Any], item: dict[str, Any], action: str, today: date) -> dict[str, Any]:
    """Apply Useful / Not now / Fewer like this to the preferences (returns them). Useful counts as one yes, Fewer as two dismissals,
    Not now teaches nothing but waits 3 days."""
    if action not in ACTIONS:
        raise ValueError("action")
    table = prefs.setdefault("interest", {})
    keys = [f"kind:{item['kind']}"] + ([f"area:{item['area']}"] if item.get("area") else [])
    if action == "useful":
        for k in keys:
            table.setdefault(k, {"useful": 0, "dismissed": 0})["useful"] += 1
    elif action == "fewer":
        for k in keys:
            table.setdefault(k, {"useful": 0, "dismissed": 0})["dismissed"] += 2
        prefs.setdefault("snooze", {})[item["ref"]] = (today + timedelta(days=FEWER_DAYS)).isoformat()
    else:
        prefs.setdefault("snooze", {})[item["ref"]] = (today + timedelta(days=LATER_DAYS)).isoformat()
        if is_question(item):   # a skipped question counts against its kind (Phase L); a skip is not a dislike of the topic
            family = question_family(item)
            count = int(((prefs.setdefault("skips", {})).get(family) or {}).get("count", 0))
            prefs["skips"][family] = {"count": count + 1, "at": today.isoformat()}
    return prefs


# --- choosing the day --------------------------------------------------------------------------------------------------------------

def is_question(cand: dict[str, Any]) -> bool:
    """A question for the day's budget: a question, or any item that asks the person to answer (a daily step of a test, an offer to start one)."""
    return cand["kind"] == "question" or bool(cand["kind"] == "nudge" and (cand.get("ask") or {}).get("options"))


def question_family(cand: dict[str, Any]) -> str:
    """The kind of question, not the day it was asked: "context:2026-12-08" and "context:2026-12-09" are one family."""
    return str(cand["ref"]).split(":", 1)[0]


def eligible(prefs: dict[str, Any], cand: dict[str, Any], today: date, hold: bool) -> bool:
    if hold and not (cand["kind"] == "care" or cand.get("support")):
        return False
    if is_question(cand):
        skip = (prefs.get("skips") or {}).get(question_family(cand))
        if skip and skip["count"] >= SKIP_LIMIT and (today - date.fromisoformat(skip["at"])).days < SKIP_HOLD_DAYS:
            return False
    until = (prefs.get("snooze") or {}).get(cand["ref"])
    if until and date.fromisoformat(until) > today:
        return False
    seen = (prefs.get("seen") or {}).get(cand["ref"])
    gap = int(cand.get("quiet_days") or QUIET_DAYS.get(cand["kind"], 7))
    return not (seen and (today - date.fromisoformat(seen)).days < gap)


def select(prefs: dict[str, Any], cands: list[dict[str, Any]], today: date, *, hold: bool = False,
           pinned: list[dict[str, Any]] | None = None, limit: int = MAX_ITEMS) -> list[dict[str, Any]]:
    """The day's items, in the order shown. ``pinned`` are items already answered today: they keep their place and use up the budget.
    ``limit`` is the number of items a day (at most 3: an administrator can only lower it)."""
    limit = max(1, min(MAX_ITEMS, int(limit)))
    chosen: list[dict[str, Any]] = list(pinned or [])
    have = {c["ref"] for c in chosen}
    pool = [c for c in cands if c["ref"] not in have and eligible(prefs, c, today, hold)]
    ranked = sorted(pool, key=lambda c: (-score(prefs, c, today), not c.get("closes_loop"), c["ref"]))
    care = sum(1 for c in chosen if c["kind"] == "care")
    questions = sum(1 for c in chosen if is_question(c))
    for cand in [c for c in ranked if c["kind"] == "care"]:   # a care item always wins its day
        if len(chosen) < limit and care < MAX_CARE:
            chosen.append(cand)
            care += 1
    for cand in ranked:
        if len(chosen) >= limit:
            break
        if cand["kind"] == "care" or cand in chosen:
            continue
        if is_question(cand):
            if questions >= MAX_QUESTIONS:
                continue
            questions += 1
        chosen.append(cand)
    chosen.sort(key=lambda c: (c["kind"] != "care",))   # care first; the rest keep their ranked order (the sort is stable)
    return chosen


def mark_shown(prefs: dict[str, Any], items: list[dict[str, Any]], today: date) -> None:
    seen = prefs.setdefault("seen", {})
    for it in items:
        seen[it["ref"]] = today.isoformat()


def prune(prefs: dict[str, Any], today: date) -> dict[str, Any]:
    """Keep the preferences small: forget old sightings (but never a one-time item's), passed snoozes, old opens and old pushes."""
    prefs["seen"] = {r: d for r, d in (prefs.get("seen") or {}).items()
                     if r.startswith("milestone:") or (today - date.fromisoformat(d)).days <= 60}
    prefs["snooze"] = {r: d for r, d in (prefs.get("snooze") or {}).items() if date.fromisoformat(d) > today}
    prefs["opens"] = (prefs.get("opens") or [])[-KEEP_OPENS:]
    prefs["pushes"] = [d for d in (prefs.get("pushes") or []) if (today - date.fromisoformat(d)).days < 14]
    return prefs


# --- timing and the one phone notification -------------------------------------------------------------------------------------------

def record_open(prefs: dict[str, Any], day: str, minute: int) -> bool:
    """Remember the first time this person opened Today on a day (minutes since local midnight). Returns whether anything changed."""
    opens = prefs.setdefault("opens", [])
    if any(o.get("d") == day for o in opens):
        return False
    opens.append({"d": day, "m": int(minute)})
    del opens[:-KEEP_OPENS]
    return True


def usual_minute(prefs: dict[str, Any]) -> int:
    """When this person usually opens the app: the median of their last 14 opens, or a fixed evening time while it is not known yet."""
    mins = [int(o["m"]) for o in (prefs.get("opens") or []) if isinstance(o, dict) and isinstance(o.get("m"), int)]
    return int(median(mins)) if len(mins) >= MIN_OPENS else DEFAULT_MINUTE


def due_window(prefs: dict[str, Any]) -> tuple[int, int]:
    """(first, last) minute of the local day in which the daily look runs and a phone notification may go out."""
    usual = usual_minute(prefs)
    return max(0, usual - EARLY_MIN), min(24 * 60 - 1, usual + LATE_MIN)


def push_allowed(prefs: dict[str, Any], today: date, per_week: int = PUSH_PER_WEEK) -> bool:
    days = [date.fromisoformat(d) for d in prefs.get("pushes") or []]
    return not any(d == today for d in days) and sum(1 for d in days if 0 <= (today - d).days < 7) < min(PUSH_PER_WEEK, per_week)


def pick_push(prefs: dict[str, Any], items: list[dict[str, Any]], today: date, per_week: int = PUSH_PER_WEEK) -> dict[str, Any] | None:
    """The one item the phone notification is for, or None. Items about the mind, symptoms, Orbit, the cycle or Quit are never the reason for one."""
    if not push_allowed(prefs, today, per_week):
        return None
    return next((it for it in items if not it.get("sensitive") and it.get("area") not in SENSITIVE_AREAS), None)
