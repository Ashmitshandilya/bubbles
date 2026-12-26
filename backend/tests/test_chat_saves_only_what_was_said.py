"""What chat saves must be what the person told it, and it must show up where the person looks for it.

* a question ("should I walk 10000 steps?") states nothing, so nothing is logged from it;
* a meal, a step count or a workout told in chat reaches the Food and Activity trackers, not only the chat;
* a day without a date is the person's own day, not UTC's;
* "I've logged" is never said about something still waiting for an OK.
"""
from __future__ import annotations

import sys
from datetime import datetime, timezone
from pathlib import Path

import pytest

BACKEND = Path(__file__).resolve().parents[1]
for path in (BACKEND, BACKEND / "tests"):
    if str(path) not in sys.path:
        sys.path.insert(0, str(path))

import chat_pipeline as cp  # noqa: E402
import daily_log_parser as dlp  # noqa: E402
import health_logs  # noqa: E402
from fake_db import FakeDB  # noqa: E402
from health_event_projection import project_confirmed_event  # noqa: E402
from health_semantics import analyze  # noqa: E402
from wellness_common import REQUEST_TZ  # noqa: E402

UID = "u1"


def _metrics(text: str) -> dict:
    return dlp.parse_daily_log(text, analyze(text)).metrics


@pytest.mark.parametrize("text", [
    "when is my next period?", "am I on my period?", "am i on my period", "is my period late?", "when did my period start?",
    "did I sleep 8 hours last night?", "is 2 litres of water enough?", "should I walk 10000 steps today?", "should i walk 10000 steps today",
    "hey bubbles, should I walk 10000 steps?", "can I drink 4 cups of coffee a day?", "do i weigh 70 kg", "have I had 2 litres of water today?",
    "what is a good weight if I am 80 kg?", "kya 2 litre water enough hai?",
])
def test_a_question_logs_nothing(text):
    assert _metrics(text) == {}
    assert cp.analyze_turn(text, []).route != "daily_log"


@pytest.mark.parametrize("text, key, value", [
    ("I slept 5 hours, is that bad?", "sleep_minutes", 300),
    ("slept 6 hours. should I nap?", "sleep_minutes", 360),
    ("is it ok that I slept only 4 hours?", "sleep_minutes", 240),
    ("I drank 2 litres of water today, enough?", "water_ml", 2000),
    ("can you log 2 glasses of water?", "water_ml", 500),
    ("when I woke up I had 2 glasses of water", "water_ml", 500),
    ("did 30 minutes of yoga", "exercise_minutes", 30),
    ("what a day, walked 12,000 steps", "steps", 12000),
    ("my period started today, is that early?", "period_active", True),
])
def test_what_was_told_beside_a_question_is_still_logged(text, key, value):
    assert _metrics(text)[key] == value


def test_a_multi_line_log_keeps_its_lines_around_a_question():
    assert dlp._told("Slept 5h\nBreakfast: poha\nis that ok?\nSteps: 2,100") == "Slept 5h\nBreakfast: poha\n\nSteps: 2,100"


def test_a_model_proposal_from_a_bare_question_is_dropped():
    class Event:
        event_type, confidence, extracted_data = "hydration", 0.9, {"name": "water", "amount_ml": 2000}

    assert cp.reconcile_ai_events([Event()], cp.analyze_turn("is 2 litres of water enough?", []), [], "m1") == []


def _confirm(db: FakeDB, event_type: str, data: dict, event_id: str) -> None:
    db.table("extracted_health_events").insert({"id": event_id, "user_id": UID, "event_type": event_type, "extracted_data": data,
                                                "extraction_status": "confirmed"}).execute()
    project_confirmed_event(db=db, user_id=UID, event_id=event_id, event_type=event_type, extracted_data=data, confidence=0.9)


def _entries(db: FakeDB, slug: str) -> list[dict]:
    return health_logs.list_domain(db, slug, health_logs.DOMAINS[slug], UID, 14)["entries"]


def test_meals_steps_and_workouts_told_in_chat_reach_their_trackers():
    db, today = FakeDB({}), datetime.now(timezone.utc).date().isoformat()
    _confirm(db, "food", {"name": "dal", "meal": "lunch", "calories": 250, "date": today}, "e1")
    _confirm(db, "activity", {"name": "walking", "steps": 6000, "date": today}, "e2")
    _confirm(db, "exercise", {"name": "yoga", "duration_minutes": 30, "date": today}, "e3")
    meal = _entries(db, "nutrition")[0]
    assert (meal["description"], meal["meal_type"], meal["calories"]) == ("dal", "lunch", 250)
    moved = {e["type"]: e for e in _entries(db, "activity")}
    assert moved["walking"]["steps"] == 6000 and moved["walking"].get("duration") is None
    assert moved["yoga"]["duration"] == 30


def test_removing_a_meal_told_in_chat_also_retracts_the_chat_event():
    db = FakeDB({})
    _confirm(db, "food", {"name": "dal", "meal": "lunch", "date": datetime.now(timezone.utc).date().isoformat()}, "e1")
    assert health_logs.delete_entry(db, "nutrition", health_logs.DOMAINS["nutrition"], UID, _entries(db, "nutrition")[0]["id"])
    assert db.tables["extracted_health_events"][0]["extraction_status"] == "retracted"


def test_a_skipped_meal_is_not_a_meal_eaten():
    db = FakeDB({})
    _confirm(db, "food", {"name": "skipped lunch", "meal": "lunch", "skipped": True, "date": datetime.now(timezone.utc).date().isoformat()}, "e1")
    assert _entries(db, "nutrition") == []


@pytest.mark.parametrize("given, day", [
    ("2026-12-25T21:00:00.000Z", "2026-12-26"),   # 02:30 in India: already tomorrow there
    ("2026-12-25", "2026-12-25"),                 # a plain date is kept as picked
    ("2026-12-25T23:30:00+05:30", "2026-12-25"),
])
def test_sleep_and_period_days_are_the_persons_own(given, day):
    token = REQUEST_TZ.set(330)
    try:
        assert health_logs._sleep_row({"duration": 7, "date": given})["sleep_date"] == day
        assert health_logs._cycle_row({"date": given})["start_date"] == day
    finally:
        REQUEST_TZ.reset(token)


def test_something_waiting_for_an_ok_is_not_called_logged():
    turn = cp.analyze_turn("my period started today", [])
    note = "Menstrual flow needs your OK before I save it: tap Save or Skip below."
    reply = cp.ai_failed_reply(turn, name="Riya", saved_events=0, status_note=note)
    assert "I've logged" not in reply and "I've saved" not in reply and reply.endswith(note)


def test_a_period_told_as_started_reaches_the_cycle_page():
    events = cp.build_rule_events(cp.analyze_turn("my period started today", []), "m1")
    start = next(e for e in events if e["event_type"] == "menstrual_symptom")
    assert start["extracted_data"]["is_start"] is True
    db = FakeDB({})
    _confirm(db, "menstrual_symptom", start["extracted_data"], "e1")
    assert [r["start_date"] for r in db.tables["menstrual_cycles"]] == [start["extracted_data"]["date"]]
    assert not db.tables.get("symptoms")


@pytest.mark.parametrize("text", ["I am on my period", "my period started last week"])
def test_no_start_day_is_invented(text):
    events = cp.build_rule_events(cp.analyze_turn(text, []), "m1")
    assert all(e["extracted_data"].get("is_start") is not True for e in events)


def test_a_period_question_is_answered_from_the_cycle_estimate_and_admits_a_gap():
    from data_answers import answer_cycle, detect_cycle
    assert detect_cycle("hey bubbles, when is my next period?") == {"topic": "cycle", "kind": "next"}
    assert detect_cycle("when is my next period, I have bad pain") is None
    assert "can't say" in answer_cycle("next", {})
    known = {"last_period_start": "2026-12-01", "cycle_day": 26, "confidence": "learning",
             "next_period": {"date": "2026-12-29", "earliest": "2026-12-25", "latest": "2027-01-02", "status": "upcoming"}}
    said = answer_cycle("next", known)
    assert "estimated around 29 December" in said and "25 December" in said and "rough guess" in said
    assert answer_cycle("day", known).startswith("Today is day 26 of your cycle")
    assert "2 days later than expected" in answer_cycle("late", {**known, "next_period": {"status": "late", "late_by_days": 2}})
