"""Year goals: counts of days with a log, no streak, no reset, fixed words, and a tracker change recounts (year_goals.py)."""
from __future__ import annotations

import sys
from datetime import date, datetime, timedelta, timezone
from pathlib import Path

import pytest
from fastapi import HTTPException

BACKEND = Path(__file__).resolve().parents[1]
for p in (str(BACKEND), str(BACKEND / "tests")):
    if p not in sys.path:
        sys.path.insert(0, p)

import year_goals as G  # noqa: E402
from fake_db import FakeDB  # noqa: E402
from health_logs import DOMAINS, save_domain  # noqa: E402

U = "00000000-0000-0000-0000-000000000001"
NOW = datetime(2026, 12, 10, 9, 0, tzinfo=timezone.utc)


@pytest.fixture()
def db(monkeypatch):
    monkeypatch.setenv("BUBBLES_DOC_SIGNING_KEY", "goals-test-key")
    G.CACHE.invalidate(U)
    return FakeDB({"t1": U})


def log(db, slug, day, **fields):
    save_domain(db, slug, DOMAINS[slug], U, {**fields, "date": f"{day.isoformat()}T07:30:00+00:00"})


def test_only_four_kinds_with_whole_targets_can_be_set():
    assert G.clean([{"kind": "move", "target": 150}]) == [{"kind": "move", "target": 150}]
    for bad in ([{"kind": "weight", "target": 10}], [{"kind": "move", "target": 0}], [{"kind": "move", "target": 400}],
                [{"kind": "move", "target": True}], [{"kind": "move", "target": 5}, {"kind": "move", "target": 6}],
                [{"kind": k, "target": 1} for k in ("move", "sleep", "water", "mood", "move")], "move"):
        with pytest.raises(HTTPException):
            G.clean(bad)


def test_progress_is_a_count_with_its_share_and_never_more_than_all():
    rows = G.progress([{"kind": "move", "target": 100}, {"kind": "water", "target": 10}], {"move": 37, "water": 12})
    assert rows[0] == {"kind": "move", "label": "Days I moved", "target": 100, "done": 37, "percent": 37, "words": "37 of 100 days"}
    assert rows[1]["percent"] == 100 and rows[1]["words"] == "10 days reached"


def test_no_goals_offers_the_kinds_and_reads_nothing(db):
    called = []
    out = G.page(db, U, now=NOW, tz=0, counter=lambda *a: called.append(a) or {})
    assert out["goals"] == [] and {o["kind"] for o in out["offered"]} == {"move", "sleep", "water", "mood"} and not called


def test_counts_distinct_days_in_this_year_only(db):
    G.doc_store.put(db, U, G.DOC_KIND, "2026", {"goals": [{"kind": "move", "target": 10}]})
    for i in range(3):
        log(db, "activity", date(2026, 6, 1) + timedelta(days=i), type="Walk", duration=20)
    log(db, "activity", date(2026, 6, 1), type="Run", duration=10)   # a second log the same day is still one day
    log(db, "activity", date(2025, 12, 30), type="Walk", duration=20)   # last year
    out = G.page(db, U, now=NOW, tz=0)
    assert out["year"] == 2026
    assert out["goals"][0]["done"] == 3 and out["goals"][0]["words"] == "3 of 10 days"


def test_a_new_log_is_counted_on_the_next_read(db):
    G.doc_store.put(db, U, G.DOC_KIND, "2026", {"goals": [{"kind": "mood", "target": 5}]})
    assert G.page(db, U, now=NOW, tz=0)["goals"][0]["done"] == 0
    log(db, "mood", date(2026, 12, 9), mood=8)
    assert G.page(db, U, now=NOW, tz=0)["goals"][0]["done"] == 1


def test_from_mid_december_the_goals_are_next_years_and_start_at_zero(db):
    G.doc_store.put(db, U, G.DOC_KIND, "2027", {"goals": [{"kind": "move", "target": 150}]})
    log(db, "activity", date(2026, 12, 20), type="Walk", duration=20)
    out = G.page(db, U, now=datetime(2026, 12, 31, 9, 0, tzinfo=timezone.utc), tz=0, counter=lambda *a: pytest.fail("nothing to count yet"))
    assert out["year"] == 2027 and out["starts_later"] is True
    assert out["goals"][0]["done"] == 0 and out["goals"][0]["words"] == "0 of 150 days"
    assert G.page(db, U, now=datetime(2027, 1, 2, 9, 0, tzinfo=timezone.utc), tz=0)["starts_later"] is False


def test_india_evening_of_31_december_is_still_planning_and_1_january_is_the_new_year():
    assert G.goal_year(date(2026, 12, 31)) == (2027, True)
    assert G.goal_year(date(2027, 1, 1)) == (2027, False)
    assert G.goal_year(date(2027, 12, 14)) == (2027, False)
