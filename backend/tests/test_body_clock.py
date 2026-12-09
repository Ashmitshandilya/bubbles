"""The body clock: the method by hand, the gate that keeps it from guessing, the words, and the two routes."""
from __future__ import annotations

import re
import sys
from datetime import date, datetime, timedelta, timezone
from pathlib import Path

import pytest
from fastapi import FastAPI, HTTPException
from fastapi.testclient import TestClient

BACKEND = Path(__file__).resolve().parents[1]
for p in (str(BACKEND), str(BACKEND / "tests")):
    if p not in sys.path:
        sys.path.insert(0, p)

import body_clock as B  # noqa: E402
import body_clock_api  # noqa: E402
import doc_store  # noqa: E402
import sleep_engine as S  # noqa: E402
from fake_db import FakeDB  # noqa: E402

TODAY = date(2026, 12, 3)   # a Thursday
SHAME = re.compile(r"\b(fail|failed|lazy|bad|guilt|ashamed|disorder|insomnia|diagnos\w*|should|must|score)\b", re.I)


def night(day: date, bed: str, wake: str, hours: float | None = None) -> dict:
    return {"date": day.isoformat(), "bedtime": bed, "wake": wake, "hours": hours or S.duration_hours(bed, wake), "quality": None, "tags": []}


def fortnight(free_bed="01:00", free_wake="09:00", work_bed="23:30", work_wake="07:00", weeks=3):
    """Nights that end on the days of the last `weeks` weeks (Saturday and Sunday are free)."""
    rows = []
    for i in range(weeks * 7):
        d = TODAY - timedelta(days=weeks * 7 - 1 - i)
        rows.append(night(d, free_bed, free_wake) if d.weekday() in (5, 6) else night(d, work_bed, work_wake))
    return rows


def test_usual_time_wraps_midnight():
    assert B.fmt_hhmm(B.usual([23 * 60 + 50, 5, 20])) == "00:05"
    assert B.fmt_hhmm(B.usual([22 * 60, 22 * 60 + 30])) == "22:15"


def test_a_night_needs_both_times_and_a_believable_length():
    rows = [night(TODAY, "23:00", "07:00"), {**night(TODAY - timedelta(days=1), "23:00", "07:00"), "bedtime": None},
            night(TODAY - timedelta(days=2), "06:00", "06:30", 0.5), night(TODAY - timedelta(days=3), "20:00", "13:30", 17.5)]
    got = B.timed_nights(rows)
    assert [n["date"] for n in got] == [TODAY.isoformat()]
    assert got[0]["length"] == 480 and got[0]["mid"] == 3 * 60


def test_mid_sleep_crosses_midnight():
    n = B.timed_nights([night(TODAY, "23:00", "05:00")])[0]
    assert n["mid"] == 2 * 60 and n["length"] == 360


def test_hand_worked_example_with_the_sleep_debt_correction():
    rows = fortnight()   # free 01:00 to 09:00 (8 h, mid 05:00); work 23:30 to 07:00 (7.5 h, mid 03:15)
    v = B.view(rows, off=[5, 6])
    # SDweek = (2*8 + 5*7.5)/7 = 7.643 h; SDf - SDweek = 0.357 h = 21.4 min; MSFsc = 05:00 - 10.7 min
    assert v["ready"] and v["chronotype"]["corrected"]
    assert v["chronotype"]["mid_sleep"] == "04:49"
    assert v["chronotype"]["word"] == "between"
    assert v["social_jet_lag"]["hours"] == 2.0 and v["social_jet_lag"]["direction"] == "later"   # 05:00 against 03:15 is 1 h 45 min


def test_no_correction_when_free_days_are_not_longer():
    v = B.view(fortnight(free_bed="02:00", free_wake="08:00", work_bed="23:30", work_wake="07:30"), off=[5, 6])
    assert not v["chronotype"]["corrected"] and v["chronotype"]["mid_sleep"] == "05:00"


@pytest.mark.parametrize("mid_bed,word", [("21:30", "early"), ("22:30", "early"), ("23:00", "between"), ("00:30", "between"), ("01:00", "late"), ("03:30", "late")])   # 8 hours: mid-sleep is 4 hours after bedtime
def test_the_word_comes_from_the_corrected_mid_sleep(mid_bed, word):
    bed = B.W.parse_hhmm(mid_bed)
    wake = B.fmt_hhmm(bed + 480)
    v = B.view(fortnight(free_bed=mid_bed, free_wake=wake, work_bed=mid_bed, work_wake=wake), off=[5, 6])
    assert v["chronotype"]["word"] == word


def test_a_day_sleeper_is_late_not_early():
    v = B.view(fortnight(free_bed="08:00", free_wake="16:00", work_bed="08:00", work_wake="16:00"), off=[5, 6])
    assert v["chronotype"]["word"] == "late" and v["chronotype"]["mid_sleep"] == "12:00"


def test_social_jet_lag_is_spoken_only_over_an_hour():
    steady = B.view(fortnight(free_bed="23:30", free_wake="07:30", work_bed="23:00", work_wake="07:00"), off=[5, 6])
    assert steady["social_jet_lag"] is None
    shifted = B.view(fortnight(free_bed="01:30", free_wake="09:30"), off=[5, 6])   # mid 05:30 against 03:15
    assert shifted["social_jet_lag"]["hours"] == 2.0 and "social jet lag" in shifted["social_jet_lag"]["text"]


def test_free_days_are_the_persons_choice():
    rows = fortnight()
    v = B.view(rows, off=[0, 1])   # Monday and Tuesday are off: the weekend nights are now work nights
    assert v["ready"] and v["chronotype"]["free_nights"] == 6


def test_without_work_nights_there_is_no_jet_lag_and_no_correction():
    rows = [night(TODAY - timedelta(days=i), "01:00", "09:00") for i in range(21)]
    v = B.view(rows, off=[0, 1, 2, 3, 4, 5, 6])
    assert v["ready"] and not v["chronotype"]["corrected"] and v["social_jet_lag"] is None


def test_caffeine_and_light_come_from_the_usual_times():
    v = B.view(fortnight(free_bed="23:30", free_wake="07:30", work_bed="23:00", work_wake="07:00"), off=[5, 6])
    assert v["caffeine"]["bedtime"] == "23:00" and v["caffeine"]["cutoff"] == "15:00"
    assert "about 8 hours" in v["caffeine"]["text"] and v["light"]["time"] == "07:00"


def test_thin_data_is_a_gap_never_a_guess():
    rows = fortnight(weeks=1)   # 7 nights
    v = B.view(rows, off=[5, 6], prior="late_night")
    assert not v["ready"] and v["chronotype"] is None and v["caffeine"] is None and v["light"] is None and v["workouts"] is None
    assert v["gap"]["text"] == "7 more nights to go"
    assert v["prior"]["text"].startswith("You told Bubbles you feel most like yourself late at night.")


def test_the_gap_counts_down_and_says_one_night_in_the_singular():
    assert B.view(fortnight(weeks=2)[:-1] + [], off=[5, 6])["gap"]["text"] == "1 more night to go"
    assert B.view([], off=[5, 6])["gap"]["text"] == "14 more nights to go"
    assert "Log a bedtime and a wake time" in B.view([], off=[5, 6])["gap"]["detail"]


def test_enough_nights_but_too_few_free_ones_still_waits():
    rows = [night(TODAY - timedelta(days=i), "23:00", "07:00") for i in range(3, 20)]   # weekdays only would be odd; pick days that are not Sat/Sun
    rows = [r for r in rows if date.fromisoformat(r["date"]).weekday() not in (5, 6)]
    rows += [night(TODAY - timedelta(days=i), "23:00", "07:00") for i in range(0, 3)]
    rows = [r for r in rows if date.fromisoformat(r["date"]).weekday() not in (5, 6)]
    v = B.view(rows, off=[5, 6])
    assert len(rows) >= 11
    assert not v["ready"] and v["gap"]["free_nights_to_go"] == 4 and "end on a free day (Saturdays and Sundays)" in v["gap"]["detail"]


def test_nights_without_times_are_named_in_the_gap():
    rows = [{**night(TODAY - timedelta(days=i), "23:00", "07:00"), "bedtime": None, "wake": None} for i in range(10)]
    assert "0 of your 10 do" in B.view(rows, off=[5, 6])["gap"]["detail"]


def test_the_setup_answer_never_sets_the_word():
    rows = fortnight(free_bed="22:00", free_wake="06:00", work_bed="22:00", work_wake="06:00")
    words = {B.view(rows, off=[5, 6], prior=p)["chronotype"]["word"] for p in ("early_morning", "daytime", "evening", "late_night", None)}
    assert words == {"early"}
    assert B.view(rows, off=[5, 6], prior="late_night")["prior"] is None   # once the logs speak, the setup answer is not shown beside them


def test_free_days_choice_is_checked():
    assert B.normalize_off([6, 5, 5]) == [5, 6]
    for bad in ([], [7], [-1], ["5"], [True], "5", None, list(range(8))):
        with pytest.raises(B.W.InputError):
            B.normalize_off(bad)


# --- workouts ------------------------------------------------------------------------------------------------------------

def test_workouts_need_four_sessions():
    w = B.workouts([("2026-11-30", 18 * 60)] * 3, [])
    assert w["usual_time"] is None and w["gap"] == "1 more workout logged to see when you usually train."


def test_the_usual_workout_time_and_the_sleep_that_follows():
    sessions, rows = [], []
    for i in range(10):
        day = date(2026, 11, 10) + timedelta(days=i)
        evening = i % 2 == 0
        sessions.append((day.isoformat(), (19 if evening else 7) * 60 + 15))
        rows.append({"date": (day + timedelta(days=1)).isoformat(), "hours": 6.5 if evening else 7.5})
    w = B.workouts(sessions, rows)
    assert w["usual_time"] is None and "different times of day" in w["text"]   # a middle of 13:15 would describe nobody
    assert w["sleep_after"]["diff_minutes"] == -60 and "not proof of a cause" in w["sleep_after"]["text"]
    assert w["sleep_after"]["with_n"] == 5 and w["sleep_after"]["without_n"] == 5


def test_a_steady_workout_time_is_named():
    w = B.workouts([(f"2026-11-{10 + i}", 18 * 60 + (i % 3) * 20) for i in range(6)], [])
    assert w["usual_time"] == "18:20" and w["text"] == "You usually log a workout around 18:20."


def test_a_day_with_no_workout_logged_is_not_compared():
    sessions = [(f"2026-11-{10 + i}", 19 * 60) for i in range(6)]   # evening workouts only: there is nothing to compare them with
    rows = [{"date": f"2026-11-{11 + i}", "hours": 6.0} for i in range(6)] + [{"date": f"2026-11-{20 + i}", "hours": 8.0} for i in range(6)]
    w = B.workouts(sessions, rows)
    assert w["sleep_after"] is None and "different times of day" in w["gap"]


# --- the words -----------------------------------------------------------------------------------------------------------

def test_every_sentence_is_plain_and_never_a_diagnosis():
    texts = list(B.WORDS.values()) + [B.DISCLAIMER]
    v = B.view(fortnight(), off=[5, 6], sessions=[("2026-11-30", 18 * 60)] * 5)
    texts += [v["chronotype"]["text"], v["social_jet_lag"]["text"], v["caffeine"]["text"], v["light"]["text"], v["workouts"]["text"]]
    for t in texts:
        assert "—" not in t and "–" not in t, t
        assert not SHAME.search(t.replace("Bubbles can't detect sleep disorders", "")), t


# --- loading and the routes ----------------------------------------------------------------------------------------------

A, Z = "00000000-0000-0000-0000-00000000000a", "00000000-0000-0000-0000-00000000000b"
HA, HZ = {"Authorization": "Bearer ta"}, {"Authorization": "Bearer tz"}


@pytest.fixture()
def env(monkeypatch):
    db = FakeDB({"ta": A, "tz": Z})
    app = FastAPI()

    def get_user(authorization):
        uid = db.auth.tokens.get((authorization or "").removeprefix("Bearer ").strip())
        if not uid:
            raise HTTPException(status_code=401, detail="Not authenticated")
        return type("U", (), {"id": uid})()

    app.include_router(body_clock_api.build_router(get_user, db))
    today = datetime.now(timezone.utc).date()
    monkeypatch.setattr(B.S, "load_entries", lambda _db, uid, days: [
        {"date": (today - timedelta(days=i)).isoformat(), "duration": 8.0} for i in range(30)] if uid == A else [])
    monkeypatch.setattr(B.S, "load_details", lambda _db, uid, limit=400: {
        (today - timedelta(days=i)).isoformat(): {"bedtime": "23:00", "wake": "07:00"} for i in range(30)} if uid == A else {})
    return TestClient(app, raise_server_exceptions=False), db


def test_the_routes_need_a_sign_in(env):
    client, _ = env
    assert client.get("/me/body-clock").status_code == 401
    assert client.put("/me/body-clock/prefs", json={"off_weekdays": [5]}).status_code == 401


def test_a_person_with_logs_gets_the_answer_and_another_gets_a_gap(env):
    client, _ = env
    mine = client.get("/me/body-clock?tz_offset_minutes=330", headers=HA).json()
    assert mine["status"] == "success" and mine["ready"] and mine["chronotype"]["word"] == "between" and mine["off_weekdays"] == [5, 6]
    theirs = client.get("/me/body-clock", headers=HZ).json()
    assert not theirs["ready"] and theirs["gap"]["text"] == "14 more nights to go" and theirs["counts"]["logged"] == 0


def test_free_days_are_saved_per_person_and_checked(env):
    client, db = env
    r = client.put("/me/body-clock/prefs", json={"off_weekdays": [4, 5]}, headers=HA)
    assert r.status_code == 200 and r.json()["off_weekdays"] == [4, 5]
    assert doc_store.get(db, A, "body_clock_prefs", "me") == {"off_weekdays": [4, 5]}
    assert client.get("/me/body-clock", headers=HZ).json()["off_weekdays"] == [5, 6]
    for bad in ({"off_weekdays": []}, {"off_weekdays": [9]}, {"off_weekdays": "5"}, {}):
        assert client.put("/me/body-clock/prefs", json=bad, headers=HA).status_code == 422
    assert client.get("/me/body-clock?tz_offset_minutes=99999", headers=HA).status_code == 422


def test_a_hand_edited_free_days_document_never_breaks_the_page(env):
    client, db = env
    doc_store.put(db, A, "body_clock_prefs", "me", {"off_weekdays": "everyday"})
    assert client.get("/me/body-clock", headers=HA).json()["off_weekdays"] == [5, 6]


def test_workouts_are_read_in_the_persons_own_time_and_late_entries_are_left_out(env):
    client, db = env
    today = datetime.now(timezone.utc).date()
    # logged at 12:30 UTC = 18:00 in India, for the same local day: counts. Logged today for an older day: left out.
    for i in range(1, 6):
        day = today - timedelta(days=i)
        doc_store.put(db, A, "workout_log", day.isoformat(), {"sessions": [{"ts": f"{day.isoformat()}T12:30:00+00:00"}]})
    doc_store.put(db, A, "workout_log", (today - timedelta(days=9)).isoformat(), {"sessions": [{"ts": f"{today.isoformat()}T01:00:00+00:00"}]})
    out = client.get("/me/body-clock?tz_offset_minutes=330", headers=HA).json()["workouts"]
    assert out["sessions"] == 5 and out["usual_time"] == "18:00"
