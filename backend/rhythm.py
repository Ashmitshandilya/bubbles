"""Rhythm (plan Phase L, layer 1): a person's usual value for each daily log and their usual weekday pattern.

Built from the person's own logs only. Two outputs:

* ``usual``: the median of the last 14 logged days, with how many days it rests on;
* ``weekday``: the median for each weekday, shown only when that weekday has at least 3 logged days.

These are SUGGESTIONS. A pre-filled quick log is marked as one and is never saved without a tap. A missing day is never counted as zero, and
nothing here is a norm: "usual" means what this person has done, not what is healthy.
"""
from __future__ import annotations

from datetime import date
from statistics import median
from typing import Any

WINDOW_DAYS = 14
MIN_WEEKDAY_DAYS = 3
MIN_USUAL_DAYS = 3


def _logged(series: dict[date, float | None]) -> dict[date, float]:
    return {d: float(v) for d, v in series.items() if v is not None}


def usual(series: dict[date, float | None], today: date) -> dict[str, Any] | None:
    """The usual value over the last 14 days before ``today``. None when fewer than 3 days were logged (a gap, not a guess)."""
    recent = [v for d, v in sorted(_logged(series).items()) if 0 <= (today - d).days <= WINDOW_DAYS]
    if len(recent) < MIN_USUAL_DAYS:
        return None
    return {"value": round(median(recent), 2), "days": len(recent), "suggested": True}


def weekday_pattern(series: dict[date, float | None], today: date) -> dict[int, dict[str, Any]]:
    """Usual value per weekday (0 = Monday). Only weekdays with at least 3 logged days appear."""
    by_day: dict[int, list[float]] = {}
    for d, v in _logged(series).items():
        if (today - d).days >= 0:
            by_day.setdefault(d.weekday(), []).append(v)
    return {wd: {"value": round(median(vs), 2), "days": len(vs), "suggested": True} for wd, vs in sorted(by_day.items()) if len(vs) >= MIN_WEEKDAY_DAYS}


def suggestion_for(series: dict[date, float | None], day: date, today: date) -> dict[str, Any] | None:
    """The pre-filled value for ``day`` (its weekday's usual, else the overall usual). Always marked as a suggestion."""
    pattern = weekday_pattern(series, today).get(day.weekday())
    if pattern:
        return {**pattern, "from": "weekday"}
    overall = usual(series, today)
    return {**overall, "from": "usual"} if overall else None


def summary(series_by_name: dict[str, dict[date, float | None]], today: date) -> dict[str, Any]:
    """For the Today bundle: one block per series that has enough logs. Series with too few logs are left out (a gap)."""
    out: dict[str, Any] = {}
    for name, series in series_by_name.items():
        u = usual(series, today)
        if u:
            out[name] = {"usual": u, "weekday": weekday_pattern(series, today)}
    return out
