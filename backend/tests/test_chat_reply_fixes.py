"""Regression tests for the chat replies that went wrong in practice.

* a symptom is not a log: the plan for "I have a headache" must not be "log" (which only said "noted"), and the thread note must not claim the
  person wants to "note something down";
* a plain log of numbers is answered by the rules, not sent to a model (a person without a yes to AI used to get a consent card, and nothing saved);
* the log summary says "I've logged" only when something was saved;
* the person's own patterns (association block) reach the model even when no series name is in the message.
"""
from __future__ import annotations

import os
import sys
from datetime import datetime, timezone
from pathlib import Path

import pytest

BACKEND = Path(__file__).resolve().parents[1]
if str(BACKEND) not in sys.path:
    sys.path.insert(0, str(BACKEND))

import chat_pipeline as cp  # noqa: E402
import daily_log_parser as dlp  # noqa: E402
import talk_plan as tp  # noqa: E402

NOW = datetime(2026, 12, 24, 12, 0, tzinfo=timezone.utc)


def _route(text: str) -> str:
    return cp.analyze_turn(text, [], now=NOW).route


@pytest.mark.parametrize("text", ["I have a bad headache since this morning", "I have a headache", "my back is aching"])
def test_a_symptom_is_not_a_log_and_gets_a_caring_question(text):
    plan = tp.make_plan(text, relationship=False, has_fact=True)
    assert plan.need == "support"
    assert plan.moves == ["reflect", "open_question"]


def test_the_thread_note_for_a_symptom_does_not_say_they_want_to_log():
    from thread_note import rules_note
    plan = tp.make_plan("I have a bad headache since this morning", relationship=False, has_fact=True)
    assert "note something down" not in rules_note(None, plan)


def test_a_logged_number_is_still_a_log():
    assert tp.make_plan("I slept 5 hours last night", relationship=False, has_log=True).need == "log"


@pytest.mark.parametrize("text", ["I slept 7 hours and drank 2 glasses of water", "walked 6000 steps today", "I weigh 62 kg"])
def test_a_plain_numeric_log_is_answered_by_the_rules(text):
    assert _route(text) == "daily_log"


@pytest.mark.parametrize("text", ["I slept 7 hours, is that enough?", "I have a headache and I slept 4 hours"])
def test_a_question_or_a_symptom_with_a_number_stays_on_the_usual_path(text):
    assert _route(text) != "daily_log"


def test_the_summary_says_logged_only_when_something_was_saved():
    log = dlp.parse_daily_log("I slept 7 hours and drank 2 glasses of water", [], now=NOW)
    assert dlp.summarize_log(log, [], saved=True).startswith("Got it.") and "I've logged" in dlp.summarize_log(log, [], saved=True)
    unsaved = dlp.summarize_log(log, [], saved=False)
    assert "I've logged" not in unsaved and "picked up" in unsaved


def test_the_association_block_reaches_the_model_without_a_series_name(monkeypatch):
    os.environ.setdefault("SUPABASE_URL", "http://localhost")   # importing main builds the server client; nothing is called here
    os.environ.setdefault("SUPABASE_SECRET_KEY", "dummy")
    import main
    seen = {}
    monkeypatch.setattr(main.association_loader, "chat_block", lambda db, uid, *a, **k: "PATTERN LINE FROM THE PERSON'S LOGS")
    monkeypatch.setattr(main, "build_user_context", lambda **k: {"recent_events": []})
    monkeypatch.setattr(main, "format_user_context", lambda ctx: "PROFILE")
    monkeypatch.setattr(main.person_model, "prompt_block", lambda db, uid: "")
    monkeypatch.setattr(main, "latest_values_block", lambda db, uid: "", raising=False)
    blocks, _ms = main._context_stage("user-1", "hello there, nothing in particular")
    seen.update({name: text for name, text, _p in blocks})
    assert seen.get("associations") == "PATTERN LINE FROM THE PERSON'S LOGS"


def test_a_message_of_generic_words_is_not_looked_up_so_no_unrelated_sources_show():
    # Screenshot bug: "What's on your mind?" showed "Read more" with unrelated published sources.
    assert cp.evidence_query([], "What's on your mind?") == ""
    assert cp.evidence_query([], "tell me about iron") != ""
    assert cp.evidence_query([], "is it normal to feel low on your mind") != ""
