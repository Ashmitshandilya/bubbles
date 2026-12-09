"""Calm tools: the session log, the evening it counts for, what Today may say, and what the association engine reads. Synthetic people only."""
from __future__ import annotations

from datetime import date, datetime, timedelta, timezone

import pytest
from fastapi import FastAPI, HTTPException
from fastapi.testclient import TestClient

import association_loader as AL
import calm_api
import doc_store
import wellness_api
import wellness_common as W
from tests.fake_db import FakeDB

U1, U2 = "00000000-0000-0000-0000-0000000000a1", "00000000-0000-0000-0000-0000000000a2"
H1, H2 = {"Authorization": "Bearer t1"}, {"Authorization": "Bearer t2"}
ID = "abcdefgh12345678"


@pytest.fixture()
def env(monkeypatch):
    monkeypatch.setenv("BUBBLES_DOC_SIGNING_KEY", "calm-test-key")
    monkeypatch.setattr(W, "request_tz", lambda: 330)   # India: UTC+5:30, the header every real request carries
    db = FakeDB({"t1": U1, "t2": U2})

    def get_user(authorization):
        if not authorization or not authorization.startswith("Bearer "):
            raise HTTPException(status_code=401, detail="Missing or invalid token")
        return db.auth.get_user(authorization[7:]).user

    app = FastAPI()
    app.include_router(calm_api.build_router(get_user, db))
    app.include_router(wellness_api.build_router(get_user, db))
    return TestClient(app, raise_server_exceptions=False), db


def body(**kw):
    return {"id": ID, "kind": "paced", "minutes": 5, **kw}


# --- the log ----------------------------------------------------------------------------------------------------------------------

def test_a_session_needs_a_token_and_belongs_to_one_person(env):
    client, db = env
    assert client.post("/calm/sessions", json=body()).status_code == 401
    assert client.get("/calm/overview").status_code == 401
    assert client.post("/calm/sessions", json=body(), headers=H1).status_code == 201
    assert client.get("/calm/overview", headers=H1).json()["summary"]["count"] == 1
    assert client.get("/calm/overview", headers=H2).json()["summary"]["count"] == 0


def test_the_same_id_again_is_one_session_not_two(env):
    client, _db = env
    for _ in range(3):
        assert client.post("/calm/sessions", json=body(mood_before=2, mood_after=4), headers=H1).status_code == 201
    out = client.get("/calm/overview", headers=H1).json()["summary"]
    assert out["count"] == 1 and out["rated"] == 1 and out["better"] == 1


@pytest.mark.parametrize("bad", [{"kind": "meditation"}, {"minutes": 0.1}, {"minutes": 500}, {"mood_before": 0}, {"mood_after": 6}, {"id": "short"}, {"id": "has spaces here!"}])
def test_bad_sessions_are_refused_with_a_plain_message(env, bad):
    client, _db = env
    assert client.post("/calm/sessions", json=body(**bad), headers=H1).status_code == 422


def test_only_a_fixed_set_of_fields_is_kept_so_no_words_can_be_stored(env):
    client, db = env
    client.post("/calm/sessions", json={**body(), "notes": "a private sentence", "text": "more words"}, headers=H1)
    doc = doc_store.get(db, U1, calm_api.KIND, ID)
    assert set(doc) == {"kind", "minutes", "date", "night", "mood_before", "mood_after"}
    assert "private" not in repr(doc)


def test_the_lowest_tap_after_a_session_gets_the_same_support_note_as_the_mood_log(env):
    import mind_checkins as Mind
    client, _db = env
    low = client.post("/calm/sessions", json=body(mood_after=1), headers=H1).json()
    assert low["support"] == Mind.ROUGH_DAY_NOTE
    assert "support" not in client.post("/calm/sessions", json=body(id="abcdefgh12345679", mood_after=2), headers=H1).json()


def test_a_calm_rating_never_reaches_the_mood_log(env):
    client, db = env
    client.post("/calm/sessions", json=body(mood_before=1, mood_after=5), headers=H1)
    assert not db.table("mood_logs").select("*").eq("user_id", U1).execute().data


# --- which evening a session counts for -------------------------------------------------------------------------------------------

@pytest.mark.parametrize("hour,expected", [(17, 0), (23, 0), (0, -1), (3, -1), (4, None), (12, None), (16, None)])
def test_a_session_counts_for_the_evening_it_belongs_to(hour, expected):
    local = datetime(2026, 12, 8, hour, 30)
    night = calm_api.night_of(local)
    assert night == (None if expected is None else local.date() + timedelta(days=expected))


def test_without_the_persons_clock_no_evening_is_guessed(env, monkeypatch):
    client, db = env
    monkeypatch.setattr(W, "request_tz", lambda: None)
    client.post("/calm/sessions", json=body(), headers=H1)
    assert doc_store.get(db, U1, calm_api.KIND, ID)["night"] is None


def test_summary_counts_only_what_was_rated_and_never_calls_it_a_cause():
    today = date(2026, 12, 8)
    items = [{"id": "a", "kind": "paced", "minutes": 5, "date": "2026-12-07", "mood_before": 2, "mood_after": 4},
             {"id": "b", "kind": "rain", "minutes": 20, "date": "2026-12-06", "mood_before": 3, "mood_after": 3},
             {"id": "c", "kind": "box", "minutes": 4, "date": "2026-12-05", "mood_before": 4, "mood_after": 3},
             {"id": "d", "kind": "sea", "minutes": 30, "date": "2026-12-04", "mood_before": None, "mood_after": 5},
             {"id": "e", "kind": "sea", "minutes": 30, "date": "2026-10-01", "mood_before": 1, "mood_after": 5}]
    s = calm_api.summarize(items, today)
    assert (s["count"], s["minutes"], s["days_used"]) == (4, 59.0, 4)
    assert (s["rated"], s["better"], s["same"], s["worse"]) == (3, 1, 1, 1)
    assert calm_api.summarize([], today)["rated"] == 0


# --- the evening line on Today -----------------------------------------------------------------------------------------------------

def _known_bedtime(db, hhmm="23:00"):
    doc_store.put(db, U1, "sleep_goal", "me", {"hours": 8, "bedtime": hhmm})


def test_the_evening_line_needs_a_known_bedtime_and_the_evening(env, monkeypatch):
    _client, db = env

    def at(hour, minute=0):
        class Fake(datetime):
            @classmethod
            def now(cls, tz=None):
                return datetime(2026, 12, 8, hour, minute, tzinfo=timezone.utc) - timedelta(minutes=330)
        monkeypatch.setattr(calm_api, "datetime", Fake)

    at(21)
    assert calm_api.evening_line(db, U1, 330) is None                       # nothing known about bedtime: no line, never a guess from a wake time
    _known_bedtime(db)
    for hour, shows in ((10, False), (15, False), (20, False), (22, True), (23, True), (1, True), (3, False), (5, False)):
        at(hour)
        assert (calm_api.evening_line(db, U1, 330) is not None) is shows, hour
    at(22)
    line = calm_api.evening_line(db, U1, 330)
    assert line["bedtime"] == "23:00" and line["basis"] == "your chosen bedtime"
    assert calm_api.evening_line(db, U1, None) is None                       # no clock from the browser: nothing


def test_three_logged_bedtimes_count_as_a_known_bedtime(env):
    _client, db = env
    for i, hhmm in enumerate(("23:10", "23:20", "23:00")):
        doc_store.put(db, U1, "sleep_tags", f"2026-12-0{i + 1}", {"bedtime": hhmm})
    assert calm_api.bedtime_known(db, U1)["basis"] == "your usual bedtime"
    assert calm_api.bedtime_known(FakeDB({}), U2) is None


# --- Lights out: tonight's bedtime in the sleep log, saved only when asked --------------------------------------------------------

def test_lights_out_saves_tonights_bedtime_alone_and_the_morning_log_keeps_it(env):
    client, db = env
    day = W.local_now(datetime.now(timezone.utc), 330).date()
    tomorrow = (day + timedelta(days=1)).isoformat()
    r = client.post("/wellness/sleep/log", json={"bedtime": "23:05", "date": tomorrow}, headers=H1)   # tonight's night is dated by the morning it ends
    assert r.status_code == 201 and r.json()["entry"] is None and r.json()["details"] == {"bedtime": "23:05"}
    assert doc_store.get(db, U1, "sleep_tags", tomorrow) == {"bedtime": "23:05"}
    # the next morning that date is today: logging the night adds to what is kept instead of replacing it
    doc_store.put(db, U1, "sleep_tags", day.isoformat(), {"bedtime": "23:05"})
    morning = client.post("/wellness/sleep/log", json={"duration": 7.5, "date": day.isoformat(), "tags": ["caffeine"]}, headers=H1)
    assert morning.status_code == 201 and morning.json()["entry"]["duration"] == 7.5
    assert doc_store.get(db, U1, "sleep_tags", day.isoformat()) == {"bedtime": "23:05", "tags": ["caffeine"]}


def test_a_real_night_still_cannot_be_logged_for_tomorrow(env):
    client, _db = env
    tomorrow = (W.local_now(datetime.now(timezone.utc), 330).date() + timedelta(days=1)).isoformat()
    assert client.post("/wellness/sleep/log", json={"duration": 7, "date": tomorrow}, headers=H1).status_code == 422
    assert client.post("/wellness/sleep/log", json={"wake": "06:00", "date": tomorrow}, headers=H1).status_code == 422
    assert client.post("/wellness/sleep/log", json={"bedtime": "23:00", "date": (date.today() + timedelta(days=3)).isoformat()}, headers=H1).status_code == 422


# --- what the association engine reads ---------------------------------------------------------------------------------------------

def test_calm_minutes_are_per_evening_and_missing_before_the_first_session(env, monkeypatch):
    _client, db = env
    today = date(2026, 12, 8)
    for back, minutes, night in ((6, 5.0, 6), (6, 10.0, 6), (3, 20.0, 3)):
        doc_store.put(db, U1, calm_api.KIND, f"id{back}{int(minutes):04d}abcd", {"kind": "paced", "minutes": minutes, "date": (today - timedelta(days=back)).isoformat(),
                                                                         "night": (today - timedelta(days=night)).isoformat(), "mood_before": None, "mood_after": None})
    doc_store.put(db, U1, calm_api.KIND, "daytimesession1", {"kind": "rain", "minutes": 30, "date": today.isoformat(), "night": None})   # daytime: no evening
    late = datetime(2026, 12, 8, 22, 0)
    series = AL._calm_series(db, U1, late, 90)["calm_minutes"]
    assert min(series) == today - timedelta(days=6) and max(series) == today
    assert series[today - timedelta(days=6)] == 15.0 and series[today - timedelta(days=3)] == 20.0 and series[today - timedelta(days=5)] == 0.0
    early = AL._calm_series(db, U1, datetime(2026, 12, 8, 10, 0), 90)["calm_minutes"]
    assert max(early) == today - timedelta(days=1)                            # tonight has not happened yet: it is not compared
    assert AL._calm_series(db, U2, late, 90) == {}                           # no calm use, no series
    assert "daytime" not in repr(series)


def test_the_link_is_curated_and_labelled():
    import association_insights as ai
    import prediction_ledger as pl
    assert ("calm_minutes", "sleep_hours", 1) in [p[:3] for p in ai.PAIRS] and ai.TOPIC["calm_minutes"] == "calm time"
    assert ("calm_minutes", "sleep_hours", 1) in [p[:3] for p in pl.LINKS]
