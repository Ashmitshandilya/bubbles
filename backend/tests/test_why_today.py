""""Why do I feel like this today?": today against the person's usual, what went with it before with day counts, gaps, one step; safety first."""
from __future__ import annotations

import random
from datetime import date, datetime, timedelta, timezone

import why_today
from test_chat_http_flow import H, USER, env, send  # noqa: F401  (stateful app, fake database, stub model)

TODAY = date(2026, 12, 25)
_ago = lambda n: TODAY - timedelta(days=n)   # noqa: E731


def _headache_person() -> why_today.Logs:
    """40 days: short sleep and little water on most headache days, rarely otherwise. Today is short and dry too."""
    headache = {_ago(n) for n in (3, 8, 12, 17, 22, 27, 31, 36)}
    bad = headache - {_ago(36), _ago(31)} | {_ago(5), _ago(19)}   # 6 of 8 headache days, 2 others
    sleep = {_ago(n): (5.0 if _ago(n) in bad else 7.0) for n in range(1, 41)}
    water = {_ago(n): (500.0 if _ago(n) in bad else 1800.0) for n in range(1, 41)}
    logs = why_today.Logs(today=TODAY, hour=16, headache=headache | {TODAY})
    logs.series = {"sleep_hours": {**sleep, TODAY: 5.2}, "hydration_ml": {**water, TODAY: 250.0}}
    logs.water_by_now = {**{d: v * 0.6 for d, v in water.items()}, TODAY: 250.0}
    return logs


def test_today_is_compared_with_the_persons_own_usual_and_the_past_is_counted():
    out = why_today.build(_headache_person(), "headache")
    assert out["state"] == "ready" and out["headline"] == "2 things are different from your usual today."
    sleep = out["changed"][0]
    assert (sleep["key"], sleep["today"], sleep["usual"], sleep["level"]) == ("sleep", "5 h 12 min", "7 h", "low")
    assert sleep["at"] < 0.5
    texts = {b["key"]: b["text"] for b in out["before"]}
    assert texts["sleep"] == "On 6 of your last 8 headache days, you had slept less than your usual. That was so on 2 of 32 other days."
    assert "water" in texts
    assert out["step"]["log"] == "sleep" and out["care"] and "A day with no headache logged" in out["note"]


def test_a_missing_log_is_a_gap_and_never_a_zero():
    logs = _headache_person()
    del logs.series["sleep_hours"][TODAY], logs.series["hydration_ml"][TODAY], logs.water_by_now[TODAY]
    out = why_today.build(logs, "headache")
    assert {g["key"] for g in out["gaps"]} >= {"sleep", "water"}
    assert not any(r["key"] in ("sleep", "water") for r in out["changed"])
    assert out["state"] == "thin" and out["headline"].startswith("There is not enough logged")


def test_nothing_logged_says_so():
    out = why_today.build(why_today.Logs(today=TODAY), None)
    assert out["state"] == "thin" and out["feeling"] is None and out["changed"] == [] and out["before"] == []
    assert out["step"]["log"] == "sleep"


def test_a_fluid_plan_is_never_told_to_drink():
    logs = _headache_person()
    logs.fluid_restricted = True
    logs.series["sleep_hours"][TODAY] = 7.0
    out = why_today.build(logs, "headache")
    assert "water" not in (out["step"] or {}).get("text", "").lower()


def test_in_a_hard_week_a_low_day_gets_support_and_no_counting():
    logs = why_today.Logs(today=TODAY, hold=True)
    logs.series = {"mood": {**{_ago(n): (3.0 if n % 3 == 0 else 7.0) for n in range(1, 40)}, TODAY: 3.0},
                   "sleep_hours": {**{_ago(n): (4.0 if n % 3 == 0 else 7.5) for n in range(1, 40)}, TODAY: 4.0}}
    out = why_today.build(logs, "low")
    assert out["before"] == [] and "trust" in out["step"]["text"]
    logs.hold = False
    assert any(b["key"] == "sleep" for b in why_today.build(logs, "low")["before"])


def test_the_cycle_is_counted_only_where_logged_periods_can_answer():
    starts = [_ago(n) for n in (110, 82, 54, 26)]
    low = {s - timedelta(days=k) for s in starts for k in (1, 2, 3)}
    logs = why_today.Logs(today=TODAY, starts=starts, next_period=TODAY + timedelta(days=2), cycle_length=28)
    logs.series = {"mood": {**{_ago(n): (3.0 if _ago(n) in low else 7.0) for n in range(1, 90)}, TODAY: 3.0}}
    out = why_today.build(logs, "low")
    row = next(r for r in out["changed"] if r["key"] == "cycle")
    assert row["today"] == "Day 27, period expected in about 2 days"
    assert any(b["key"] == "before_period" and "five days before a period" in b["text"] for b in out["before"])


def test_unrelated_logs_rarely_produce_a_before_line():
    """Noise: 300 people whose headaches have nothing to do with anything. A before line is a false alarm; keep it rare."""
    rng = random.Random(7)
    alarms = 0
    for _ in range(300):
        logs = why_today.Logs(today=TODAY, headache={_ago(n) for n in range(1, 91) if rng.random() < 0.15})
        logs.series = {name: {_ago(n): rng.gauss(mid, sd) for n in range(1, 91)} for name, mid, sd in
                       (("sleep_hours", 7, 1), ("hydration_ml", 1500, 400), ("activity_minutes", 30, 15), ("caffeine_drinks", 2, 1), ("screen_hours", 5, 1.5))}
        alarms += bool(why_today.build(logs, "headache")["before"])
    assert alarms / 300 <= 0.10, alarms


def test_only_the_question_itself_is_read_as_the_question():
    assert why_today.detect("Why do I feel like this today?") == "auto"
    assert why_today.detect("why do I have a headache") == "headache"
    assert why_today.detect("why do I feel so low lately?") is None
    assert why_today.detect("why am I so tired since he left?") is None


def _seed(env, days: int = 20):
    today = datetime.now(timezone.utc).date()
    for ago in range(days):
        day = (today - timedelta(days=ago)).isoformat()
        env.db.table("sleep_logs").insert({"user_id": USER, "sleep_date": day, "duration_minutes": 300 if ago == 0 else 420, "sleep_quality": 6}).execute()


def test_the_api_answers_from_the_persons_logs(env):
    _seed(env)
    res = env.client.get("/me/why", headers=H)
    assert res.status_code == 200, res.text
    body = res.json()
    assert body["status"] == "success" and body["feeling"]["key"] == "sleep" and body["state"] == "ready"
    assert body["changed"][0]["today"] == "5 h" and body["changed"][0]["usual"] == "7 h"
    assert "112" in body["urgent"]
    assert env.client.get("/me/why?feeling=rage", headers=H).status_code == 422
    assert env.client.get("/me/why").status_code == 401


def test_a_red_flag_in_todays_symptom_log_replaces_the_answer(env):
    _seed(env)
    env.db.table("symptoms").insert({"user_id": USER, "symptom_name": "chest pain", "severity": 9,
                                     "started_at": datetime.now(timezone.utc).isoformat()}).execute()
    body = env.client.get("/me/why?feeling=headache", headers=H).json()
    assert body["state"] == "safety" and body["safety"]["text"] and body["changed"] == [] and body["step"] is None


def test_the_chat_answers_the_question_with_no_model_and_after_safety(env):
    _seed(env)
    res = send(env, "why do I feel like this today?")
    assert res.status_code == 200, res.text
    assert env.ai_calls == []
    stored = env.db.rows("chat_messages", role="bubbles")[-1]
    assert stored["metadata"]["brain"]["key"] == "why:auto"
    assert "Sleep last night: 5 h (usual 7 h)" in stored["content"] and "Not a diagnosis" in stored["content"]
    send(env, "why do I have a headache today? it is the worst of my life and sudden")
    assert env.db.rows("chat_messages", role="bubbles")[-1]["metadata"].get("brain") is None


def test_logged_periods_and_the_time_of_each_drink_are_read_from_the_real_stores(env):
    import why_api
    now = datetime.now(timezone.utc).replace(hour=15, minute=0, second=0, microsecond=0)
    for ago in (58, 30, 2):
        env.db.table("menstrual_cycles").insert({"user_id": USER, "start_date": (now - timedelta(days=ago)).date().isoformat()}).execute()
    for ago in range(8):
        for hour, ml in ((9, 500 if ago else 200), (21, 1500)):   # the evening drink is after "by now"
            if ago or hour < 15:
                env.db.table("hydration_logs").insert({"user_id": USER, "amount_ml": ml, "drink_type": "water",
                                                       "logged_at": (now - timedelta(days=ago)).replace(hour=hour).isoformat()}).execute()
    rows = {r["key"]: r for r in why_api.answer(env.db, USER, "headache", now=now)["changed"]}
    assert (rows["water"]["name"], rows["water"]["today"], rows["water"]["usual"]) == ("Water so far today", "200 ml", "500 ml")
    assert rows["cycle"]["today"].startswith("Day 3")
