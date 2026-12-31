"""One line a day: today's line only, the same date in earlier years, crisis wording answered and never kept (day_line.py)."""
from __future__ import annotations

import sys
from datetime import date
from pathlib import Path

import pytest
from fastapi import HTTPException

BACKEND = Path(__file__).resolve().parents[1]
for p in (str(BACKEND), str(BACKEND / "tests")):
    if p not in sys.path:
        sys.path.insert(0, p)

import day_line as L  # noqa: E402
from fake_db import FakeDB  # noqa: E402

U = "00000000-0000-0000-0000-000000000001"
OTHER = "00000000-0000-0000-0000-000000000002"
TODAY = date(2026, 12, 31)


@pytest.fixture()
def db(monkeypatch):
    monkeypatch.setenv("BUBBLES_DOC_SIGNING_KEY", "day-line-test-key")
    return FakeDB({"t1": U, "t2": OTHER})


def test_a_line_is_tidied_saved_and_replaced(db):
    out = L.write(db, U, "  Long walk   by the lake.  ", TODAY)
    assert out["line"] == "Long walk by the lake." and out["safety"] is None and out["date"] == "2026-12-31"
    assert L.write(db, U, "Rain all day, read instead.", TODAY)["line"] == "Rain all day, read instead."
    assert L.page(db, OTHER, TODAY)["line"] is None


def test_an_empty_line_clears_today(db):
    L.write(db, U, "Something", TODAY)
    assert L.write(db, U, "   ", TODAY)["line"] is None
    assert L.page(db, U, TODAY)["line"] is None


def test_limits_hold():
    for bad in (None, 5, ["x"], "x" * (L.LINE_MAX + 1)):
        with pytest.raises(HTTPException):
            L.clean(bad)


def test_crisis_wording_is_answered_and_not_kept(db):
    L.write(db, U, "A calm morning.", TODAY)
    out = L.write(db, U, "I want to kill myself", TODAY)
    assert out["safety"] and out["safety"]["saved"] is False and out["safety"]["message"]
    assert out["line"] == "A calm morning."


def test_the_same_date_in_earlier_years_shows(db):
    L.write(db, U, "First snow.", date(2025, 12, 31))
    L.write(db, U, "Moved flats.", date(2023, 12, 31))
    L.write(db, U, "Not the same day.", date(2025, 12, 30))
    assert L.page(db, U, TODAY)["before"] == [{"date": "2025-12-31", "years_ago": 1, "text": "First snow."},
                                              {"date": "2023-12-31", "years_ago": 3, "text": "Moved flats."}]


def test_leap_day_has_no_twin_in_plain_years(db):
    L.write(db, U, "Leap day walk.", date(2028, 2, 29))
    assert L.page(db, U, date(2032, 2, 29))["before"] == [{"date": "2028-02-29", "years_ago": 4, "text": "Leap day walk."}]
    assert L._same_day(date(2028, 2, 29), 1) is None
