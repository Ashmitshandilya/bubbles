"""A drafted note for a doctor's visit about a symptom that keeps coming back (plan 5.7).

When the inspector sees the same symptom on 3 of the last 7 days (or on and off for two weeks) it shows a care item. This module drafts the facts a
clinician usually asks for, from the person's own symptom log only: what, since when, how often, how strong. "What helped" is not recorded anywhere, so
the note says so instead of guessing. It names no cause and gives no advice; the person reads it, copies it if they want it, and nothing is sent anywhere.
Pure: log rows in, lines out.
"""
from __future__ import annotations

from datetime import date
from typing import Any

import wellness_common as W

WINDOW_DAYS = 30


def _name(entry: dict[str, Any]) -> str:
    return " ".join(str(entry.get("symptom") or "").lower().split())[:40]


def _day(d: date) -> str:
    return f"{d.day} {d.strftime('%b')}"


def note(symptom: str, entries: list[dict[str, Any]], today: date, off: int = 0) -> dict[str, Any] | None:
    """The drafted note for one symptom, or None when the log holds nothing for it in the last 30 days."""
    days: set[date] = set()
    strengths: list[int] = []
    for e in entries:
        if _name(e) != symptom:
            continue
        raw = W.local_date_of(e.get("date"), off)
        try:
            d = date.fromisoformat(str(raw)[:10])
        except ValueError:
            continue
        if not 0 <= (today - d).days < WINDOW_DAYS:
            continue
        days.add(d)
        if isinstance(e.get("severity"), (int, float)) and not isinstance(e.get("severity"), bool):
            strengths.append(int(e["severity"]))
    if not days:
        return None
    week = sum(1 for d in days if (today - d).days < 7)
    lines = [f"What: {symptom}.",
             f"Since: first logged on {_day(min(days))}, looking back {WINDOW_DAYS} days.",
             f"How often: on {len(days)} of the last {WINDOW_DAYS} days, and on {week} of the last 7."]
    if strengths:
        lo, hi = min(strengths), max(strengths)
        lines.append(f"How strong: you rated it {lo} out of 10." if lo == hi else f"How strong: you rated it between {lo} and {hi} out of 10.")
    lines.append("What helped: Bubbles has not recorded anything. Add what you tried before the visit.")
    return {"title": f"A note for your visit about {symptom}", "lines": lines}


def drafts(entries: list[dict[str, Any]], symptoms: list[str], today: date, off: int = 0) -> dict[str, dict[str, Any]]:
    """{symptom: note} for the symptoms that persist."""
    return {s: n for s in symptoms if (n := note(s, entries, today, off))}

