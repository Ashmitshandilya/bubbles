"""Year focus map and week plan: the person's own words, safety-checked, a fresh week each Monday (year_plan.py)."""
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

import year_plan as P  # noqa: E402
from fake_db import FakeDB  # noqa: E402

U = "00000000-0000-0000-0000-000000000001"
OTHER = "00000000-0000-0000-0000-000000000002"
JUNE = date(2027, 6, 10)   # a Thursday


@pytest.fixture()
def db(monkeypatch):
    monkeypatch.setenv("BUBBLES_DOC_SIGNING_KEY", "year-plan-test-key")
    return FakeDB({"t1": U, "t2": OTHER})


def test_focus_saves_tidy_notes_for_the_year(db):
    out = P.save_focus(db, U, [{"area": "health", "notes": ["  Walk   after dinner ", ""]}, {"area": "learning"}], JUNE)
    assert out["year"] == 2027 and out["safety"] is None
    assert out["areas"] == [{"area": "health", "label": "Health", "notes": ["Walk after dinner"]}, {"area": "learning", "label": "Learning", "notes": []}]
    assert P.focus_page(db, OTHER, JUNE)["areas"] == []


def test_from_mid_december_the_map_is_next_years(db):
    out = P.save_focus(db, U, [{"area": "mind", "notes": ["Journal on Sundays"]}], date(2026, 12, 31))
    assert out["year"] == 2027 and out["starts_later"] is True
    assert P.focus_page(db, U, JUNE)["areas"][0]["notes"] == ["Journal on Sundays"]


def test_focus_limits_hold():
    for bad in ("health", [{"area": "space"}], [{"area": "health"}, {"area": "health"}], [{"area": "health", "notes": ["a"] * 4}],
                [{"area": "health", "notes": ["x" * (P.NOTE_MAX + 1)]}], [{"area": k} for k in list(P.AREAS)[:7]]):
        with pytest.raises(HTTPException):
            P.clean_focus(bad)


def test_crisis_wording_is_answered_and_nothing_is_kept(db):
    P.save_focus(db, U, [{"area": "health", "notes": ["Sleep by 11"]}], JUNE)
    out = P.save_focus(db, U, [{"area": "mind", "notes": ["I want to kill myself"]}], JUNE)
    assert out["safety"]["saved"] is False and out["areas"][0]["notes"] == ["Sleep by 11"]
    week = P.save_week(db, U, [{"text": "I want to kill myself"}], JUNE)
    assert week["safety"]["saved"] is False and week["items"] == []


def test_week_items_keep_their_ids_and_ticks(db):
    first = P.save_week(db, U, [{"text": "Call the dentist"}, {"text": "Two long walks"}], JUNE)
    assert first["words"] == "0 of 2 done" and first["week"] == "2027-W23" and first["starts"] == "2027-06-07"
    one = first["items"][0]
    ticked = P.save_week(db, U, [{**one, "done": True}, first["items"][1]], JUNE)
    assert ticked["items"][0]["id"] == one["id"] and ticked["items"][0]["done"] is True and ticked["words"] == "1 of 2 done"


def test_a_new_week_starts_empty(db):
    P.save_week(db, U, [{"text": "Call the dentist"}], JUNE)
    assert P.week_page(db, U, date(2027, 6, 13))["items"]   # Sunday, same week
    nxt = P.week_page(db, U, date(2027, 6, 14))              # Monday
    assert nxt["items"] == [] and nxt["words"] == "Nothing planned for this week yet"


def test_week_limits_hold():
    for bad in ("x", [{"text": "a"}] * 4, [{"text": "a", "done": "yes"}], [{"text": "x" * (P.WEEK_ITEM_MAX + 1)}], [5]):
        with pytest.raises(HTTPException):
            P.clean_week(bad, [])
