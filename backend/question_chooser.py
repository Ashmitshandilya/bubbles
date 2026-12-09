"""Choosing the one question (plan 5.4). A question is worth asking when its answer moves something forward, so each kind has a weight, and the inbox's
budget (``inbox_rank.select``: at most one question a day, learned interest per kind and area) picks the day's one.

Four kinds, in the order of how much an answer helps:

* **Closes a test.** A guess Bubbles made about this person has been scored 4 or 5 times and needs 6 to be judged. One more logged day settles it.
* **Follows up** something the person raised (a symptom, a running experiment). Built in ``inspector``; its weight lives here.
* **Fills a gap** in a series the person usually logs. Built in ``inspector``; its weight lives here.
* **Checks a guess about the day.** "Yesterday your sleep and mood were both below your usual. Was it a busy day?" Only gentle, non-health facts
  (a busy day, travel, a late night), kept as a note about that day and used to explain it. Never a health event, never free text.

A question is never asked about something the person does not use: ``allowed`` drops cycle questions for someone whose profile has no cycle features
and Quit questions unless Quit is on. Pure: lists in, candidates out.
"""
from __future__ import annotations

from datetime import date, timedelta
from typing import Any

import baselines
import mind_checkins as Mind
import prediction_ledger as pl

VALUE = {"closes_test": 0.8, "follow_up": 0.65, "fill_gap": 0.4, "check_guess": 0.3}
CONTEXT_KIND = "day_context"
CONTEXT_OPTIONS = [{"id": "ctx:busy", "label": "A busy day"}, {"id": "ctx:travel", "label": "Travelling"}, {"id": "ctx:late", "label": "A late night"},
                   {"id": "ctx:usual", "label": "Nothing special"}]
CONTEXT_WORDS = {"busy": "a busy day", "travel": "travelling", "late": "a late night", "usual": "nothing special"}
CONTEXT_REPLY = "Thanks. I will keep that in mind when I look at those days."
LABEL = {"mood": "mood", "sleep_hours": "sleep", "activity_minutes": "movement"}
LOG_HREF = {"mood": "/mood?log=1", "sleep_hours": "/sleep?log=1", "activity_minutes": "/activity?log=1"}
GUESS_SPREADS = 1.5      # how far below their own usual both sleep and mood must sit for Bubbles to ask about the day
GUESS_BASE_DAYS = 14     # logged days needed in each series to know what is usual
QUIET = {"id": "quiet", "label": "Quiet on purpose"}


def allowed(area: str | None, experience: dict[str, Any] | None) -> bool:
    """Whether a question about this area may be asked of this person. Unknown profile: only areas everyone has."""
    if area == "cycle":
        return bool(((experience or {}).get("cycle") or {}).get("visible"))
    if area == "quit":
        return bool(((experience or {}).get("quit") or {}).get("on"))
    return True


def test_candidates(ledger: dict[str, Any], series: dict[str, baselines.Series], today: date) -> list[dict[str, Any]]:
    """One question per guess that is one logged day away from being judged."""
    out = []
    for x, y, _lag, _ylabel, _low, _high in pl.LINKS:
        trust = pl.trust(ledger, x, y)
        if trust["status"] != "learning" or trust["of"] not in range(pl.MIN_SCORED - 2, pl.MIN_SCORED):
            continue
        waiting = sorted(date.fromisoformat(e["target"]) for e in ledger.get("entries", [])
                         if e["link"] == [x, y] and e.get("scored") is None and date.fromisoformat(e["target"]) <= today
                         and (series.get(y) or {}).get(date.fromisoformat(e["target"])) is None)
        if not waiting or y not in LABEL:
            continue
        target = waiting[-1]
        label = LABEL[y]
        if y == "mood" and target == today:
            text = "One more day of mood would let Bubbles judge one of its own guesses about you. How are you feeling today?"
            options = [{"id": f"face:{f['face']}", "label": f["label"]} for f in Mind.FACES] + [QUIET]
        else:
            text = f"One more logged day of {label} would let Bubbles judge one of its own guesses about you."
            options = [{"id": "open", "label": "Log it now", "href": LOG_HREF[y]}, QUIET]
        out.append({
            "ref": f"test:{x}->{y}:{target.isoformat()}", "kind": "question", "area": {"mood": "mind", "sleep_hours": "sleep", "activity_minutes": "move"}[y],
            "sensitive": y == "mood", "text": text, "value": VALUE["closes_test"], "confidence": 0.9, "closes_loop": True, "ask": {"options": options},
            "why": {"evidence": f"Bubbles has checked this guess against your logs {trust['of']} times and needs {pl.MIN_SCORED} to know whether it holds for you.",
                    "sure": "This is a count of Bubbles' own guesses.", "note": "A guess is not a finding. It only gets said once it has held up.", "sources": []}})
    return out


def _below_usual(values: baselines.Series, day: date, floor: float) -> float | None:
    """How many of the person's own spreads below their usual this day sits, or None when there is not enough to say."""
    base = [float(v) for d, v in values.items() if v is not None and day - timedelta(days=28 + 1) <= d < day]
    now = values.get(day)
    if now is None or len(base) < GUESS_BASE_DAYS:
        return None
    mid, spread = baselines.usual(base)
    return (mid - float(now)) / max(spread, floor, 1e-9)


def guess_candidates(series: dict[str, baselines.Series], answered: set[str], today: date) -> list[dict[str, Any]]:
    """Yesterday's sleep and mood were both well below the person's own usual: ask, gently, whether it was an ordinary day. One question about one day,
    never repeated for a day already answered. The answer is a note about that day, never a health event."""
    day = today - timedelta(days=1)
    if day.isoformat() in answered:
        return []
    sleep = _below_usual(series.get("sleep_hours") or {}, day, baselines.SERIES["sleep_hours"]["floor"])
    mood = _below_usual(series.get("mood") or {}, day, baselines.SERIES["mood"]["floor"])
    if sleep is None or mood is None or sleep < GUESS_SPREADS or mood < GUESS_SPREADS:
        return []
    return [{
        "ref": f"context:{day.isoformat()}", "kind": "question", "area": "mind", "sensitive": True, "quiet_days": 7, "text": "Yesterday your sleep and your mood were both below your usual. Was it a busier day than usual?",
        "value": VALUE["check_guess"], "confidence": 0.7, "ask": {"options": [*CONTEXT_OPTIONS, QUIET]},
        "why": {"evidence": "From your sleep and mood logs for yesterday, compared with your usual over the weeks before.", "sure": "This is a question, not a finding.",
                "note": "Your answer is kept as a note about that day so Bubbles can explain it. It is never saved as a health record.", "sources": []}}]
