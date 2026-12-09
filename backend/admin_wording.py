"""Every fixed wording key the daily look can say, and the kill switch for each (plan, Phase A "Wording").

A wording key is the family of an item's ``ref`` ("sleep drops", "a gap in water logs", "a symptom that keeps coming back"). The text of an item is fixed in
code and reviewed there (copy rules and clinical review apply), so the console never edits text: it can only pause a whole kind or one key, with a
reason that is audited, and it shows where each key is used and how useful people find it. A paused key is dropped from the day's candidates
(``inspector.inspect`` calls ``filter_paused``). The care item for a symptom that keeps coming back is the safety net and cannot be paused here.
"""
from __future__ import annotations

from typing import Any

import baselines
import inbox_rank as rank

# (key, kind, area, where it is used, a short label). One row per fixed wording the inspector can write today. Quit, the weekly review and other
# kinds are added by the phase that adds their builders; ``tests/test_admin_wording.py`` fails when a ref the inspector can make has no key here.
_ROWS: list[tuple[str, str, str | None, str, str]] = [
    ("link", "insight", None, "The Today inbox and the daily push check", "A link between two things you log (earned and checked twice)"),
    *[(f"baseline.{s}.{d}", "insight", meta["area"], "The Today inbox", f"Your {s.replace('_', ' ')} sits {d} of your usual for several days")
      for s, meta in baselines.SERIES.items() for d in ("low", "high")],
    ("gap.sleep_hours", "question", "sleep", "The Today inbox", "A quiet stretch in sleep logs"),
    ("gap.mood", "question", "mind", "The Today inbox", "A quiet stretch in mood logs (a one-tap face question)"),
    ("gap.activity_minutes", "question", "move", "The Today inbox", "A quiet stretch in movement logs"),
    ("gap.hydration_ml", "question", "water", "The Today inbox", "A quiet stretch in drink logs"),
    ("care.symptom", "care", "symptoms", "The Today inbox, always first", "A symptom that keeps coming back (points to the care page)"),
    ("follow", "question", "symptoms", "The Today inbox", "A follow-up on something you mentioned in a chat"),
    ("milestone.first_week", "milestone", None, "The Today inbox, once", "A first week of logging"),
    # Phase I2 (ask, review, experiments, automation)
    ("guess", "question", "mind", "The Today inbox", "One more logged day would let Bubbles judge one of its own guesses"),
    ("context", "question", "mind", "The Today inbox", "Was yesterday a busier day than usual (kept as a note about that day)"),
    ("experiment.propose", "nudge", None, "The Today inbox", "An offer to try a small test on yourself"),
    ("experiment.step", "nudge", None, "The Today inbox", "The day's step of a running test"),
    ("milestone.experiment", "milestone", None, "The Today inbox, once", "A small test has finished"),
    ("review", "review", None, "The Today inbox", "Your weekly review or monthly letter is ready"),
    ("reminder.water", "question", "water", "The Today inbox", "Water reminders went unopened: keep them coming?"),
    ("reminder.winddown", "question", "sleep", "The Today inbox", "Wind-down reminders went unopened: keep them coming?"),
]
SAFETY_NET_KIND = "care"
KEYS: dict[str, dict[str, Any]] = {k: {"key": k, "kind": kind, "area": area, "where": where, "label": label, "pausable": kind != SAFETY_NET_KIND}
                                   for k, kind, area, where, label in _ROWS}
KINDS = tuple(k for k in rank.KINDS if k != SAFETY_NET_KIND and any(r["kind"] == k for r in KEYS.values()))


def key_of(ref: str) -> str:
    """The wording key of an item's ref ("baseline:sleep_hours:low" is "baseline.sleep_hours.low")."""
    head, _, rest = str(ref).partition(":")
    if head == "link":
        return "link"
    if head == "baseline":
        return f"baseline.{rest.replace(':', '.')}"
    if head == "gap":
        return f"gap.{rest}"
    if head == "care":
        return "care.symptom"
    if head == "follow":
        return "follow"
    if head == "test":
        return "guess"                                  # test:<x>-><y>:<day>
    if head == "context":
        return "context"                                # context:<day>
    if head == "exp":
        return "experiment.step"                        # exp:<id>:<day>
    if head == "experiment":
        return "experiment.propose"                     # experiment:propose:<cat>
    if head == "review":
        return "review"                                 # review:<id>
    if head == "milestone" and rest.startswith("exp:"):
        return "milestone.experiment"
    return f"{head}.{rest}".rstrip(".") if rest else head


def paused(cand: dict[str, Any]) -> bool:
    """True when the kind or the key of this candidate is paused in the console. Memory only; any problem means "not paused"."""
    import admin_settings
    if cand["kind"] == SAFETY_NET_KIND:
        return False
    try:
        return bool(admin_settings.get(f"kind_paused.{cand['kind']}") is True or admin_settings.get(f"wording_paused.{key_of(cand['ref'])}") is True)
    except Exception:  # noqa: BLE001
        return False


def filter_paused(cands: list[dict[str, Any]]) -> list[dict[str, Any]]:
    return [c for c in cands if not paused(c)]
