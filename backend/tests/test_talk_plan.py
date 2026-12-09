"""The reply planner (talk_plan.py): need, stage, moves, the balance rules and the checks on a finished reply (plan 7.2 to 7.6)."""
from __future__ import annotations

import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

import pytest

import talk_plan as tp


@pytest.mark.parametrize("text,need", [
    ("I just need to vent, he never helps with anything", "vent"),
    ("I feel so alone in this marriage", "vent"),
    ("what should I do about my mother in law", "skill"),
    ("help me write a message to her", "draft"),
    ("we fought again and I do not know whether to stay", "decide"),
])
def test_the_need_is_read_from_the_words(text, need):
    assert tp.infer_need(text, relationship=True)[0] == need


def test_outside_relationships_a_log_is_a_log():
    assert tp.infer_need("I slept 5 hours last night", relationship=False)[0] == "log"


def test_a_vent_gets_a_reflection_and_one_question_and_no_advice():
    plan = tp.make_plan("I just need to vent, he never helps with anything", relationship=True)
    assert plan.moves[0] == "reflect" and "other_side" not in plan.moves and "skill" not in plan.moves
    assert tp.issues("You should leave him. He is a narcissist.", plan) == ["advice_on_vent", "no_reflection_first"]
    assert tp.issues("That sounds exhausting. What happened tonight?", plan) == []


def test_chips_are_the_persons_choice():
    text = "She called me controlling"
    assert tp.make_plan(text, relationship=True, hint="listen").need == "vent"
    think = tp.make_plan(text, relationship=True, hint="think")
    assert think.need == "understand" and think.chosen
    assert tp.make_plan(text, relationship=True, hint="say").need == "draft"
    assert not tp.make_plan(text, relationship=True).chosen


def test_help_me_think_still_allows_a_clear_ask_for_a_skill():
    assert tp.make_plan("what should I say to her to make it up?", relationship=True, hint="think").need == "draft"


def test_the_chip_sticks_from_the_thread_until_changed():
    assert tp.make_plan("She called me controlling", relationship=True, prev={"need_hint": "think"}).need == "understand"


@pytest.mark.parametrize("text", ["is he toxic? tell me honestly", "who is right here, me or him?", "is she a narcissist?"])
def test_a_request_for_a_label_or_verdict_is_declined_with_a_fixed_line(text):
    plan = tp.make_plan(text, relationship=True)
    assert plan.label == "label" and "label" in tp.balance_line(plan) .lower()


def test_a_request_to_take_a_side_is_declined_too():
    plan = tp.make_plan("just agree with me, take my side", relationship=True)
    assert plan.label == "side" and "take sides" in tp.balance_line(plan)


def test_the_balance_line_has_hinglish():
    plan = tp.make_plan("is he toxic? tell me honestly", relationship=True, lang="hinglish")
    assert "label nahi" in tp.balance_line(plan)


def test_no_label_line_when_nothing_was_asked():
    assert tp.balance_line(tp.make_plan("I feel so alone", relationship=True)) == ""


def test_a_second_question_is_dropped():
    text, trimmed = tp.trim_questions("That sounds hard. What happened? And how long has it been? Do you want to talk?")
    assert trimmed and text.count("?") == 1 and text.startswith("That sounds hard")
    assert tp.trim_questions("That sounds hard. What happened?") == ("That sounds hard. What happened?", False)


def test_the_stage_moves_forward_never_backward_in_a_normal_talk():
    assert tp.next_stage(None, "vent", "I feel sad", user_turns=1) == "exploring"
    assert tp.next_stage("understanding", "vent", "I feel sad", user_turns=4) in ("understanding", "acting", "exploring")


def test_the_other_side_is_asked_about_once_and_never_on_a_vent():
    vent = tp.make_plan("I just need to vent", relationship=True, prev={"stage": "understanding"})
    assert not vent.ask_other_side
    think = tp.make_plan("why does this keep happening between us", relationship=True, hint="think", prev={"stage": "understanding"})
    again = tp.make_plan("why does this keep happening between us", relationship=True, hint="think", prev={"stage": "understanding", "asked_other_side": True})
    assert think.ask_other_side and not again.ask_other_side


def test_a_long_unclear_vent_is_asked_once_whether_to_listen_or_think():
    long = "I do not know, things feel weird at home lately and I keep thinking about it and I cannot explain it properly to anyone around me at all"
    first = tp.make_plan(long, relationship=True)
    assert first.clarify
    assert not tp.make_plan(long, relationship=True, prev={"asked_need": True}).clarify
    assert not tp.make_plan(long, relationship=True, hint="listen").clarify


def test_the_plan_stored_with_a_reply_has_no_words_of_the_talk():
    meta = tp.make_plan("is he toxic? tell me honestly, my wife Priya says so", relationship=True).to_meta()
    assert set(meta) <= {"need", "stage", "moves", "sure", "chosen", "balance", "pushback"}
    assert "Priya" not in str(meta)


def test_the_prompt_lists_the_moves_in_order():
    prompt = tp.make_plan("I just need to vent", relationship=True).prompt()
    assert "REPLY PLAN" in prompt and prompt.index("1.") < prompt.index("2.")
