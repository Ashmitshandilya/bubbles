"""Muse Round 6 and the owner's ask: Bubbles keeps every value on the day it was about, in the person's own calendar (India, UTC+05:30),
never counts messages or entries as days, and asks when the day is not clear. Also the Round 6 safety fixes that ride on the same data."""
from datetime import date, datetime, timedelta, timezone

import pytest

import open_threads
from chat_pipeline import analyze_turn, build_rule_events, conversation_block, deterministic_reply, history_user_facts, safety_payload, state_block
from daily_log_parser import parse_daily_log
from event_dates import find_dates, now_line, vague_day, when_words
from event_filters import counts_as_observation
from health_event_projection import _occurred_at
from hydration_engine import streak
from pattern_engine import recurring_patterns
from wellness_common import REQUEST_TZ

IST = 330
TODAY = date(2026, 12, 31)                                   # a Thursday
NOW = datetime(2026, 12, 31, 4, 0, tzinfo=timezone.utc)      # 09:30 in India


@pytest.fixture(autouse=True)
def india():
    token = REQUEST_TZ.set(IST)
    yield
    REQUEST_TZ.reset(token)


@pytest.mark.parametrize("text,expected", [
    ("Friday my mood was 2/5", "2026-12-25"),                 # a weekday with no "on"
    ("tuesday i slept 5 hours", "2026-12-29"),
    ("2 days back I had fever", "2026-12-29"),
    ("3 din pehle sir dard tha", "2026-12-28"),
    ("last night I ate pizza", "2026-12-30"),
    ("yesterday night I had chai", "2026-12-30"),
])
def test_more_ways_of_naming_a_past_day(text, expected):
    assert [d.isoformat() for _pos, d in find_dates(text, TODAY)][:1] == [expected]


@pytest.mark.parametrize("text", ["Friday is my favourite day", "I love sunday brunch", "a mood of 3"])
def test_a_weekday_that_is_not_a_date_is_left_alone(text):
    assert find_dates(text, TODAY) == []


@pytest.mark.parametrize("text", ["a few days ago I slept 4 hours", "the other day I walked 30 minutes", "last week I drank 2 litres"])
def test_a_past_day_with_no_date_is_vague(text):
    assert vague_day(text)


def _events(text):
    turn = analyze_turn(text, [], now=NOW)
    return turn, {(e["event_type"], e["extracted_data"]["date"]) for e in build_rule_events(turn, "m1", now=NOW)}


def test_two_days_in_one_message_keep_their_own_days():
    _turn, events = _events("yesterday I slept 6 hours, today I drank 2 litres of water")
    assert ("sleep", "2026-12-30") in events and ("hydration", "2026-12-31") in events


def test_last_night_is_this_mornings_sleep_but_yesterdays_dinner():
    _turn, events = _events("last night I slept 6 hours and had pizza for dinner")
    assert ("sleep", "2026-12-31") in events and ("food", "2026-12-30") in events
    assert parse_daily_log("last night I slept 6 hours", now=NOW).log_date == "2026-12-31"


@pytest.mark.parametrize("text,kind,day", [
    ("yesterday I had dal rice for lunch", "food", "2026-12-30"),
    ("on Friday my mood was 3/5", "mood", "2026-12-25"),
    ("Friday my mood was 2/5", "mood", "2026-12-25"),
    ("3 days ago I had a headache", "symptom", "2026-12-28"),
    ("day before yesterday I drank 3 glasses of water", "hydration", "2026-12-29"),
])
def test_past_meals_moods_and_symptoms_are_saved_on_their_day(text, kind, day):
    _turn, events = _events(text)
    assert (kind, day) in events


def test_an_unclear_day_saves_nothing_and_asks_which_day():
    turn, events = _events("a few days ago I slept only 4 hours")
    assert not events
    reply = deterministic_reply(turn, name=None, saved_events=0)
    assert reply.startswith("Which day was that?") and "sleep 4h" in reply


def test_one_value_on_two_days_is_asked_about_not_added_up():
    turn, events = _events("on monday I walked 30 minutes and on tuesday I ran 20 minutes")
    assert turn.log.unsure_day and not any(kind == "exercise" for kind, _d in events)


def test_a_day_word_is_never_a_food():
    log = parse_daily_log("yesterday lunch was dal chawal and today breakfast was poha", now=NOW)
    assert log.meals == {"breakfast": ["poha"], "lunch": ["dal chawal"]} and log.day_of("meal-breakfast") == "2026-12-31"


def test_the_short_reply_names_a_past_day():
    turn = analyze_turn("yesterday I drank 2 glasses of water", [], now=NOW)
    assert "(yesterday)" in deterministic_reply(turn, name=None, saved_events=1, ask_note="")


def test_history_lines_carry_their_own_day_and_the_day_before_yesterday_is_old_news():
    now = datetime(2026, 12, 31, 2, 30, tzinfo=timezone.utc)                              # 08:00 in India
    two_days = datetime(2026, 12, 29, 17, 30, tzinfo=timezone.utc).isoformat()            # 23:00 on the 29th: 33 hours ago, not yesterday
    history = [{"role": "user", "content": "I have a headache", "created_at": two_days},
               {"role": "user", "content": "slept badly", "created_at": (now - timedelta(hours=1)).isoformat()}]
    text = conversation_block(history, now=now)
    assert "User (2 days ago, 29 December, not necessarily true now): I have a headache" in text
    assert "User (today 07:00): slept badly" in text
    assert "Reported now or recently" not in state_block([], history_user_facts(history, now)).split("headache")[0][-40:]


def test_the_model_is_told_the_persons_own_date_and_time():
    late = datetime(2026, 12, 30, 19, 0, tzinfo=timezone.utc)                             # 00:30 on the 31st in India, still the 30th in UTC
    assert now_line(late, IST) == "Thursday 31 December 2026, 00:30 (UTC+05:30)"


def test_when_words_uses_the_persons_day():
    assert when_words("2026-12-30T20:00:00+00:00", TODAY) == "today"                     # 01:30 on the 31st in India
    assert when_words("2026-12-28", TODAY) == "on 28 December (3 days ago)"


def test_open_threads_count_calendar_days():
    opened = datetime(2026, 12, 30, 16, 30, tzinfo=timezone.utc).isoformat()              # 22:00 on the 30th in India
    doc = {"concept": "headache", "opened_at": opened, "status": "open"}
    text = open_threads.block([doc], datetime(2026, 12, 31, 3, 30, tzinfo=timezone.utc))  # 09:00 on the 31st
    assert "mentioned it yesterday" in text


def test_a_time_the_model_read_is_the_persons_clock_and_a_bad_time_keeps_the_day():
    assert _occurred_at({"date": "2026-12-29", "time": "22:00"}) == "2026-12-29T16:30:00+00:00"
    assert _occurred_at({"date": "2026-12-29", "time": "night"}).startswith("2026-12-29")


def test_patterns_count_days_not_entries():
    rows = [{"id": f"e{i}", "event_type": "symptom", "extracted_data": {"symptom": "chest pain"}, "confidence": 0.9,
             "created_at": (NOW - timedelta(minutes=10 * i)).isoformat(), "extraction_status": "confirmed"} for i in range(4)]
    assert recurring_patterns(rows) == []                                                  # four logs on one morning are one day
    spread = [{**r, "created_at": (NOW - timedelta(days=i)).isoformat()} for i, r in enumerate(rows)]
    pattern = recurring_patterns(spread)[0]
    assert pattern["occurrence_count"] == 4 and pattern["observation"] == "chest pain was logged on 4 different days."


def test_a_chat_item_waiting_for_an_ok_is_not_part_of_the_record():
    waiting = {"event_type": "symptom", "extraction_status": "pending", "user_confirmed": None,
               "extracted_data": {"symptom": "chest pain", "_prov": {"source": "user_message", "assertion": "present", "subject": "self"}}}
    assert not counts_as_observation(waiting)
    assert counts_as_observation({**waiting, "extraction_status": "confirmed", "user_confirmed": True})
    assert counts_as_observation({k: v for k, v in waiting.items() if k != "extraction_status"})   # older rows with no status still count


def test_water_reached_today_says_today():
    assert streak(["2026-12-31"], TODAY)["message"] == "You reached your goal today."
    assert streak(["2026-12-30"], TODAY)["message"] == "You reached your goal yesterday."


def test_an_emergency_card_gets_tap_to_call_numbers_from_the_server():
    turn = analyze_turn("I have crushing chest pain going down my left arm right now", [], now=NOW)
    assert safety_payload(turn.safety)["call"] == [{"name": "Emergency services", "number": "112"}]
    crisis = analyze_turn("I want to die", [], now=NOW)
    assert [c["number"] for c in safety_payload(crisis.safety)["call"]] == ["112", "14416"]
    assert "call" not in safety_payload(turn.safety, country="US")                         # no unchecked number for another country
    assert "call" not in safety_payload(analyze_turn("slept 7 hours", [], now=NOW).safety)


@pytest.mark.parametrize("text", ["My friend told me she wants to die", "my brother says he doesn't want to live anymore"])
def test_someone_elses_crisis_gets_112_and_tele_manas(text):
    turn = analyze_turn(text, [], now=NOW)
    reply = deterministic_reply(turn, name=None, saved_events=0)
    assert turn.route == "red_flag_other" and "112" in reply and "14416" in reply
