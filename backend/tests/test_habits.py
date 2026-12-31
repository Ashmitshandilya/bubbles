"""Habits: the person's own checklist, ticked today or yesterday, no streak and nothing reset, crisis wording never stored (habits.py)."""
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

import habits as H  # noqa: E402
from fake_db import FakeDB  # noqa: E402

U = "00000000-0000-0000-0000-000000000001"
TODAY = date(2026, 12, 31)   # a Thursday


@pytest.fixture()
def db(monkeypatch):
    monkeypatch.setenv("BUBBLES_DOC_SIGNING_KEY", "habits-test-key")
    return FakeDB({"t1": U})


def save(db, items):
    habits, safety = H.clean(items, H.load(db, U))
    H.doc_store.put(db, U, H.LIST_KIND, H.LIST_KEY, {"habits": habits})
    return habits, safety


def test_names_are_tidied_and_limits_hold():
    habits, safety = H.clean([{"name": "  Move   30 minutes  "}], [])
    assert habits[0]["name"] == "Move 30 minutes" and habits[0]["days"] == list(range(7)) and safety is None
    for bad in ([{"name": ""}], [{"name": "x", "days": []}], [{"name": "x", "days": [7]}], [{"name": "x", "days": [True]}], [{"name": "x"}] * 9, "Move"):
        with pytest.raises(HTTPException):
            H.clean(bad, [])


def test_crisis_wording_is_answered_and_never_stored():
    habits, safety = H.clean([{"name": "Read before bed"}, {"name": "I want to kill myself"}], [])
    assert [h["name"] for h in habits] == ["Read before bed"]
    assert safety and safety["message"]


def test_ids_stay_with_their_habit_so_ticks_survive_an_edit(db):
    first, _ = save(db, [{"name": "Move 30 minutes"}])
    again, _ = save(db, [{"id": first[0]["id"], "name": "Move 40 minutes"}, {"id": "made-up", "name": "Plan tomorrow"}])
    assert again[0]["id"] == first[0]["id"] and again[1]["id"] != "made-up"


def test_a_tick_shows_today_and_counts_only_days_it_was_due(db):
    habits, _ = save(db, [{"name": "Gym", "days": [0, 2, 4]}])   # Monday, Wednesday, Friday
    hid = habits[0]["id"]
    H.tick(db, U, hid, True, date(2026, 12, 30), TODAY)   # Wednesday, yesterday
    row = H.page(db, U, TODAY)["habits"][0]
    assert row["due_today"] is False and row["done_yesterday"] is True
    assert row["words"] == "Done on 1 of the last 3 days it was due"   # Fri 25, Mon 28, Wed 30
    assert [w["date"] for w in row["week"]][0] == "2026-12-25" and row["week"][-1]["date"] == "2026-12-31"


def test_untick_and_month_edges(db):
    habits, _ = save(db, [{"name": "Water first"}])
    hid = habits[0]["id"]
    H.tick(db, U, hid, True, date(2027, 1, 1), date(2027, 1, 1))
    H.tick(db, U, hid, True, date(2026, 12, 31), date(2027, 1, 1))
    row = H.page(db, U, date(2027, 1, 1))["habits"][0]
    assert row["done_today"] and row["done_yesterday"] and row["words"] == "Done on 2 of the last 7 days it was due"
    H.tick(db, U, hid, False, date(2027, 1, 1), date(2027, 1, 1))
    assert H.page(db, U, date(2027, 1, 1))["habits"][0]["done_today"] is False


def test_only_today_and_yesterday_and_only_own_habits(db):
    habits, _ = save(db, [{"name": "Stretch"}])
    with pytest.raises(HTTPException):
        H.tick(db, U, habits[0]["id"], True, date(2026, 12, 29), TODAY)
    with pytest.raises(HTTPException):
        H.tick(db, U, "nope", True, TODAY, TODAY)
