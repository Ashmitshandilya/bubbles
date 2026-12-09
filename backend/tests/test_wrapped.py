"""Bubbles Wrapped: when it is open, what makes a page thin, held, unavailable or ready, the cache, and the route (plan Phase W)."""
from __future__ import annotations

import json
import sys
from datetime import date, datetime, timedelta, timezone
from pathlib import Path

import pytest

BACKEND = Path(__file__).resolve().parents[1]
for p in (str(BACKEND), str(BACKEND / "tests")):
    if p not in sys.path:
        sys.path.insert(0, p)

import doc_store  # noqa: E402
import wrapped  # noqa: E402
from fake_db import FakeDB, permission_denied  # noqa: E402
from health_logs import DOMAINS, delete_entry, save_domain  # noqa: E402
from test_chat_http_flow import H, USER, env  # noqa: E402,F401

U = "00000000-0000-0000-0000-000000000001"
NOW = datetime(2026, 12, 20, 9, 0, tzinfo=timezone.utc)
FIXTURE = Path(__file__).resolve().parents[2] / "frontend" / "app" / "wrapped" / "window.fixture.json"


@pytest.fixture()
def db(monkeypatch):
    monkeypatch.setenv("BUBBLES_DOC_SIGNING_KEY", "wrapped-test-key")
    monkeypatch.delenv("BUBBLES_WRAPPED_OPEN", raising=False)
    return FakeDB({"t1": U})


def log(db, slug, day, uid=U, **fields):
    save_domain(db, slug, DOMAINS[slug], uid, {**fields, "date": f"{day.isoformat()}T07:30:00+00:00"})


def days_of_mood(db, n, uid=U):
    for i in range(n):
        log(db, "mood", date(2026, 3, 1) + timedelta(days=i), uid, mood=6)


def page(db, uid=U, now=NOW, joined=date(2025, 6, 1)):
    return wrapped.page(db, uid, now=now, tz=0, joined=joined)


# --- when it is open ---------------------------------------------------------------------------------------------------------------------

def test_the_window_matches_the_shared_fixture_the_app_is_held_to():
    cases = json.loads(FIXTURE.read_text())["cases"]
    assert len(cases) >= 8
    for c in cases:
        w = wrapped.window(date.fromisoformat(c["today"]))
        assert (w["open"], w["year"]) == (c["open"], c["year"]), c


def test_the_preview_switch_opens_it_for_the_year_in_progress_or_just_ended():
    assert wrapped.window(date(2026, 12, 8), force=True)["year"] == 2026 and wrapped.window(date(2026, 12, 8), force=True)["open"]
    assert wrapped.window(date(2027, 3, 1), force=True)["year"] == 2026
    assert wrapped.window(date(2027, 8, 1), force=True)["year"] == 2027


def test_outside_the_window_the_page_says_when_it_opens_and_reads_nothing(db):
    db.failures = {t: AssertionError("nothing may be read while closed") for t in ("sleep_logs", "mood_logs", "chat_messages", "health_events")}
    out = wrapped.page(db, U, now=datetime(2026, 12, 8, 9, tzinfo=timezone.utc), tz=0)
    assert out == {"status": "success", "state": "closed", "year": 2026, "opens_on": "2026-12-15", "cards": [], "share": {}}


# --- thin, hold, unavailable, ready ----------------------------------------------------------------------------------------------------------

def test_thirteen_days_are_not_enough_and_fourteen_are(db):
    days_of_mood(db, 13)
    assert page(db)["state"] == "thin" and page(db)["cards"] == []
    log(db, "mood", date(2026, 3, 14), mood=5)
    assert page(db)["state"] == "ready"
    assert page(db)["cards"][0]["lead"]["number"] == 14


def test_a_hard_week_makes_wrapped_wait_instead_of_celebrate(db):
    days_of_mood(db, 40)
    assert page(db)["state"] == "ready"
    doc_store.put(db, U, "safety_pause", "last", {"since": "2026-12-19"})
    out = page(db)
    assert out["state"] == "hold" and out["cards"] == [] and out["share"] == {}
    old = wrapped.page(db, U, now=NOW + timedelta(days=8), tz=0)   # a week and a day later it is back
    assert old["state"] == "ready"


def test_a_check_in_that_could_not_be_read_is_never_a_smaller_number(db):
    days_of_mood(db, 20)
    db.failures["hydration_logs"] = RuntimeError("database down")
    assert page(db)["state"] == "unavailable"
    del db.failures["hydration_logs"]
    assert page(db)["state"] == "ready"   # the failure was not cached


def test_a_read_that_hit_its_cap_is_unavailable_not_short(db, monkeypatch):
    days_of_mood(db, 15)
    monkeypatch.setattr(wrapped, "PAGE", 5)
    monkeypatch.setattr(wrapped, "MAX_PAGES", 2)
    assert page(db)["state"] == "unavailable"


def test_entries_saved_while_the_tracker_tables_were_closed_still_count(db):
    db.failures["mood_logs"] = permission_denied("mood_logs")
    days_of_mood(db, 16)   # saved in the compatibility store, because the table refused
    assert db.rows("mood_logs") == []
    out = page(db)
    assert out["state"] == "ready" and out["cards"][0]["lead"]["number"] == 16


def test_a_person_who_joined_after_september_gets_their_first_weeks(db):
    for i in range(30):
        log(db, "mood", date(2026, 11, 5) + timedelta(days=i), mood=6)
    out = page(db, joined=date(2026, 11, 4))
    assert out["kind"] == "first_weeks" and out["weeks"] == 6 and out["title"] == "Your first 6 weeks with Bubbles"
    assert out["cards"][0]["line"] == "You were here on 30 days, since 5 November."
    wrapped.CACHE.clear()
    late = page(db, joined=date(2026, 9, 30))
    assert late["kind"] == "year" and late["title"] == "Your 2026 with Bubbles"
    sparse = FakeDB({"t": U})
    for i in range(14):
        log(sparse, "mood", date(2026, 12, 7) + timedelta(days=i), mood=6)
    assert page(sparse, joined=date(2026, 12, 6))["state"] == "thin"   # 14 days, but not yet two weeks since the first one: too early


def test_a_january_view_shows_the_year_that_just_ended(db):
    for i in range(20):
        log(db, "mood", date(2026, 11, 1) + timedelta(days=i), mood=6)
        log(db, "mood", date(2027, 1, 2) + timedelta(days=i), mood=6)
    out = wrapped.page(db, U, now=datetime(2027, 1, 20, 9, tzinfo=timezone.utc), tz=0, joined=date(2025, 1, 1))
    assert out["year"] == 2026 and out["cards"][0]["lead"]["number"] == 20   # the new year's logs are not in it


def test_the_cycle_card_needs_cycle_features_on_and_a_mode_that_counts_cycles(db):
    days_of_mood(db, 20)
    for d in (date(2026, 1, 3), date(2026, 2, 1), date(2026, 3, 2), date(2026, 3, 30), date(2026, 4, 29)):
        log(db, "cycle", d, phase="period")
    assert not any(c["id"] == "cycle" for c in page(db)["cards"])   # no setup answers yet: nothing about cycles
    doc_store.put(db, U, "experience", "main", {"cycle": {"visible": True, "mode": "track"}})
    wrapped.CACHE.clear()
    cards = {c["id"]: c for c in page(db)["cards"]}
    assert cards["cycle"]["lead"]["number"] == 5 and cards["cycle"]["stats"][0]["text"] == "29 days"
    doc_store.put(db, U, "experience", "main", {"cycle": {"visible": True, "mode": "pregnancy"}})
    wrapped.CACHE.clear()
    assert not any(c["id"] == "cycle" for c in page(db)["cards"])
    doc_store.put(db, U, "experience", "main", {"cycle": {"visible": False, "mode": "track"}})
    wrapped.CACHE.clear()
    assert not any(c["id"] == "cycle" for c in page(db)["cards"])


# --- the cache ---------------------------------------------------------------------------------------------------------------------------

class Counting(FakeDB):
    queries = 0

    def table(self, name):
        Counting.queries += 1
        return super().table(name)


def test_the_page_is_cached_for_the_person_and_a_new_log_makes_it_true_again(monkeypatch):
    monkeypatch.setenv("BUBBLES_DOC_SIGNING_KEY", "wrapped-test-key")
    db = Counting({"t1": U})
    days_of_mood(db, 20)
    first = page(db)
    Counting.queries = 0
    assert page(db) == first
    held_reads = Counting.queries   # only the hold check (a few document reads), never the year again
    assert held_reads <= 4
    log(db, "mood", date(2026, 5, 1), mood=6)
    assert page(db)["cards"][0]["lead"]["number"] == 21
    entry = db.rows("mood_logs")[0]
    assert delete_entry(db, "mood", DOMAINS["mood"], U, entry["id"])
    assert page(db)["cards"][0]["lead"]["number"] == 20
    other = "00000000-0000-0000-0000-000000000009"
    days_of_mood(db, 14, other)
    assert page(db, other)["cards"][0]["lead"]["number"] == 14   # one person's page is never another's
    assert page(db)["cards"][0]["lead"]["number"] == 20


# --- the route ---------------------------------------------------------------------------------------------------------------------------

def test_the_route_needs_a_signed_in_person_and_answers_in_plain_states(env, monkeypatch):
    c = env.client
    assert c.get("/me/wrapped").status_code == 401
    monkeypatch.setenv("BUBBLES_WRAPPED_OPEN", "1")
    out = c.get("/me/wrapped", headers=H)
    assert out.status_code == 200 and out.json()["state"] == "thin" and out.json()["status"] == "success"
    for i in range(20):
        log(env.db, "mood", date(datetime.now(timezone.utc).year, 3, 1) + timedelta(days=i), USER, mood=6)
    ready = c.get("/me/wrapped", headers=H).json()
    assert ready["state"] == "ready" and ready["cards"][0]["id"] == "days"
    monkeypatch.delenv("BUBBLES_WRAPPED_OPEN")
    closed_or_open = c.get("/me/wrapped", headers=H).json()
    assert closed_or_open["state"] in ("closed", "ready", "thin", "hold")
