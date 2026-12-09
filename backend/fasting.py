"""Fasting and festival mode: a person's own fasts, labelled as their own days, and a bundled 2027 calendar offered as suggestions.

A fast is one day, a range of days, or a weekly fast on one weekday, with a type: no food, fruit only, or no water until moonrise.
Fast days are a labelled series (``labelled_days``), so a pattern or baseline can treat them as their own days rather than as a drop.
Nothing is set automatically, and no fast is ever encouraged. People who logged diabetes medicines, a pregnancy or an eating-concern
flag see "talk to your doctor before fasting" once.

Pure functions plus two thin loaders. Storage needs no schema change: the fasts are one signed ``fasting`` document.
"""
from __future__ import annotations

import json
from datetime import date, timedelta
from pathlib import Path
from typing import Any

import doc_store
import wellness_common as W

TYPES = ("no_food", "fruit_only", "no_water_till_moonrise")
KINDS = ("day", "range", "weekly")
MAX_FASTS = 60
MAX_RANGE_DAYS = 45
CALENDAR_PATH = Path(__file__).resolve().parent / "data" / "fasting_calendar_2027.json"
SAFETY_LINE = "Talk to your doctor before fasting, especially with the medicines or conditions you have logged."


def _day(value: Any, label: str) -> date:
    return W.parse_date(value, label)


def normalize(item: Any) -> dict[str, Any]:
    """Validate one fast as the person entered it. Raises W.InputError with a message written for the user."""
    if not isinstance(item, dict):
        raise W.InputError("A fast needs a kind and a type.")
    kind = W.choice(item.get("kind"), KINDS, "kind")
    kind_type = W.choice(item.get("type"), TYPES, "type")
    out: dict[str, Any] = {"kind": kind, "type": kind_type}
    if kind == "weekly":
        weekday = item.get("weekday")
        if not isinstance(weekday, int) or isinstance(weekday, bool) or not 0 <= weekday <= 6:
            raise W.InputError("Choose the weekday for a weekly fast.")
        out["weekday"] = weekday
        return out
    start = _day(item.get("start"), "start date")
    end = start if kind == "day" else _day(item.get("end"), "end date")
    if end < start:
        raise W.InputError("The end date is before the start date.")
    if (end - start).days + 1 > MAX_RANGE_DAYS:
        raise W.InputError(f"A fast can be at most {MAX_RANGE_DAYS} days long.")
    out["start"] = start.isoformat()
    out["end"] = end.isoformat()
    return out


def normalize_all(items: Any) -> list[dict[str, Any]]:
    if not isinstance(items, list):
        raise W.InputError("Send the fasts as a list.")
    if len(items) > MAX_FASTS:
        raise W.InputError(f"Keep to {MAX_FASTS} fasts or fewer.")
    return [normalize(i) for i in items]


def labelled_days(fasts: list[dict[str, Any]], start: date, end: date) -> dict[str, str]:
    """Day (ISO) -> fast type for every day in [start, end] that a fast covers. A weekly fast covers each of its weekdays."""
    out: dict[str, str] = {}
    day = start
    while day <= end:
        for f in fasts:
            if f["kind"] == "weekly":
                if day.weekday() == f["weekday"]:
                    out[day.isoformat()] = f["type"]
            elif f["start"] <= day.isoformat() <= f["end"]:
                out[day.isoformat()] = f["type"]
        day += timedelta(days=1)
    return out


def calendar() -> list[dict[str, Any]]:
    """The bundled 2027 suggestions. Each carries its sources; they are offered, never set."""
    data = json.loads(CALENDAR_PATH.read_text(encoding="utf-8"))
    return [dict(f) for f in data["fasts"]]


def safety_flags(db: Any, uid: str, today: date) -> dict[str, bool]:
    """Diabetes medicines or conditions, a pregnancy, and a recent positive eating screen. Each is a yes or no; nothing else is kept."""
    flags = W.load_condition_flags(db, uid)
    eating = doc_store.get(db, uid, "eating_screen", "current") or {}
    until = eating.get("positive_until")
    return {
        "diabetes": bool(flags.get("diabetes")),
        "pregnancy": bool(flags.get("pregnancy_hint")),
        "eating_concern": bool(until) and str(until) >= today.isoformat(),
    }


def load(db: Any, uid: str) -> list[dict[str, Any]]:
    stored = (doc_store.get(db, uid, "fasting", "me") or {}).get("fasts")
    return [f for f in stored if isinstance(f, dict)] if isinstance(stored, list) else []


def save(db: Any, uid: str, items: Any) -> list[dict[str, Any]]:
    fasts = normalize_all(items)
    doc_store.put(db, uid, "fasting", "me", {"fasts": fasts})
    return fasts


def for_person(db: Any, uid: str, today: date) -> dict[str, Any]:
    """Everything the fasting page shows: the person's fasts, today's label, the next 60 days, the suggestions and the safety line."""
    fasts = load(db, uid)
    window = labelled_days(fasts, today, today + timedelta(days=60))
    flags = safety_flags(db, uid, today)
    return {
        "fasts": fasts,
        "today": {"date": today.isoformat(), "type": window.get(today.isoformat())},
        "upcoming": sorted(window.items())[:30],
        "suggestions": calendar(),
        "safety": {"show": any(flags.values()), "line": SAFETY_LINE if any(flags.values()) else None},
    }
