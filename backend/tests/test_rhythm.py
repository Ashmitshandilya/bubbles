"""Rhythm (plan Phase L, layer 1): usual values and weekday patterns from a person's own logs; gaps stay gaps."""
from __future__ import annotations

import sys
from datetime import date, timedelta
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

import rhythm as R  # noqa: E402

TODAY = date(2026, 12, 9)


def test_too_few_days_is_a_gap_not_a_guess():
    series = {TODAY - timedelta(days=1): 7.0, TODAY - timedelta(days=2): 6.5}
    assert R.usual(series, TODAY) is None


def test_missing_days_are_not_counted_as_zero():
    series = {TODAY - timedelta(days=i): (None if i % 2 else 8.0) for i in range(1, 15)}
    u = R.usual(series, TODAY)
    assert u["value"] == 8.0 and u["days"] == 7 and u["suggested"] is True


def test_only_the_last_fourteen_days_count():
    old = {TODAY - timedelta(days=30 + i): 2.0 for i in range(5)}
    recent = {TODAY - timedelta(days=i): 7.0 for i in range(1, 4)}
    assert R.usual({**old, **recent}, TODAY)["value"] == 7.0


def test_weekday_needs_three_days():
    mondays = [date(2026, 11, 2) + timedelta(weeks=i) for i in range(4)]   # Mondays before TODAY
    series = {d: 10.0 for d in mondays[:2]}
    assert R.weekday_pattern(series, TODAY) == {}
    series[mondays[2]] = 12.0
    assert R.weekday_pattern(series, TODAY)[0] == {"value": 10.0, "days": 3, "suggested": True}


def test_suggestion_prefers_the_weekday_and_is_always_marked():
    mondays = [date(2026, 11, 2) + timedelta(weeks=i) for i in range(4)]
    series = {d: 10.0 for d in mondays}
    s = R.suggestion_for(series, date(2026, 12, 14), TODAY)   # a Monday
    assert s["from"] == "weekday" and s["suggested"] is True
    assert R.suggestion_for({}, TODAY, TODAY) is None


def test_summary_leaves_out_series_without_enough_logs():
    s = {"sleep_hours": {TODAY - timedelta(days=i): 7.0 for i in range(1, 6)}, "water": {}}
    out = R.summary(s, TODAY)
    assert set(out) == {"sleep_hours"}
