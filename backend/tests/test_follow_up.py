"""Messages that answer Bubbles' own questions. Each case is from a real chat that went wrong."""
from __future__ import annotations

import pytest

import follow_up as fu
import talk_plan
from test_chat_http_flow import env, send  # noqa: F401

OPTIONS = "a) Not at all b) Several days c) More than half the days d) Nearly every day"
QUIZ = "\n".join([
    "Here are 10 questions about the last two weeks.",
    "1. Little interest or pleasure in doing things?",
    "2. Feeling down or hopeless?",
    "3. Trouble sleeping?",
    "4. Feeling tired?",
    "5. Poor appetite?",
    "6. Feeling bad about yourself?",
    "7. Trouble concentrating?",
    "8. Feeling restless?",
    "9. Feeling on edge?",
    "10. How is your energy?",
    f"Answer each with: {OPTIONS}",
])
BUBBLES = [{"role": "user", "content": "Ask me 10 questions and analyze my mental health"}, {"role": "bubbles", "content": QUIZ}]


def test_options_listed_once_apply_to_every_question():
    quiz = fu.question_list(QUIZ)
    assert [n for n, _, _ in quiz] == list(range(1, 11))
    assert all(options["d"] == "Nearly every day" for _, _, options in quiz)


def test_options_under_each_question_stay_with_their_own_question():
    quiz = fu.question_list("1. How is your energy?\na) Lots\nb) Very low\n2. How is your sleep?\na) Good\nb) Poor")
    assert quiz == [(1, "How is your energy?", {"a": "Lots", "b": "Very low"}), (2, "How is your sleep?", {"a": "Good", "b": "Poor"})]


def test_letter_answers_are_paired_to_the_right_questions():
    follow = fu.read(BUBBLES, "D d b c d b b d b c")
    assert follow.kind == "answers" and len(follow.pairs) == 10
    assert follow.pairs[0] == (1, "Little interest or pleasure in doing things?", "Nearly every day")
    assert follow.pairs[9] == (10, "How is your energy?", "More than half the days")
    assert "10. How is your energy? -> More than half the days" in fu.answers_block(follow)


def test_asking_about_the_answers_points_back_to_them():
    history = BUBBLES + [{"role": "user", "content": "D d b c d b b d b c"}, {"role": "bubbles", "content": "That looks like a string of letters."}]
    follow = fu.read(history, "Answers to the mcqs")
    assert follow.kind == "answers" and len(follow.pairs) == 10


def test_words_are_not_read_as_answer_letters():
    for message in ("bad cab", "a bed", "I am fine", "add a dab of cream", "2 days"):
        assert fu.letter_answers(message, 10) == [], message


def test_a_quiz_request_drops_the_one_question_rule():
    follow = fu.read([], "Ask me 10 questions and analyze my mental health")
    assert follow.kind == "quiz"
    plan = talk_plan.make_plan("Ask me 10 questions and analyze my mental health", relationship=True, kind=follow.kind)
    assert plan.need == "quiz" and plan.moves == ["ask_list"]
    assert "at most one question" not in plan.prompt().lower()


def test_not_answering_is_planned_as_a_repair():
    assert fu.read(BUBBLES, "You're not answering my questions").kind == "repair"


@pytest.mark.parametrize("message", [
    "Can I ask you a question?", "Please don't ask me so many questions", "can you test me for diabetes", "he is not listening to me", "my mom didn't answer my call",
    "how do I answer my boss",
])
def test_ordinary_sentences_are_not_read_as_a_quiz_or_a_complaint(message):
    assert fu.read(BUBBLES[:0], message).kind is None


def test_a_verdict_request_keeps_the_guards_even_as_a_short_answer():
    plan = talk_plan.make_plan("he is toxic right", relationship=True, kind="answering")
    assert plan.label == "label"


def test_nearly_every_day_to_a_low_mood_question_gets_the_check_in_reply():
    history = [{"role": "bubbles", "content": "Over the last 2 weeks, how often have you felt down, depressed, or hopeless?"}]
    assert fu.read(history, "Nearly every day").screen == "low_mood_answer"
    assert "counsellor" in fu.support_reply("IN")


def test_an_ordinary_frequency_answer_is_not_a_mood_screen():
    history = [{"role": "bubbles", "content": "How often do you drink coffee?"}]
    assert fu.read(history, "Nearly every day").screen is None


def test_self_harm_is_only_read_from_the_question_not_from_advice():
    advice = "If you ever think about harming yourself, call a helpline. Did you sleep well last night?"
    assert fu.read([{"role": "bubbles", "content": advice}], "yes").screen is None
    asked = "Have you had thoughts of hurting yourself?"
    assert fu.read([{"role": "bubbles", "content": asked}], "yes").screen == "harm"
    assert fu.read([{"role": "bubbles", "content": asked}], "no").screen is None


def test_the_answers_reach_the_model_paired_and_the_support_note_is_added(env):
    from bubbles_ai import BubblesAIResponse
    seen: dict[str, str] = {}

    def ask(message, **kw):
        if "Ask me 10" in message:
            return BubblesAIResponse(response=QUIZ, sentiment="neutral", health_events=[])
        seen["context"] = kw.get("safety_context", "")
        return BubblesAIResponse(response="Some things have been heavy lately.", sentiment="neutral", health_events=[])

    env.main.ask_bubbles = ask
    first = send(env, "Ask me 10 questions and analyze my mental health").json()
    assert "10. How is your energy?" in first["response"]
    body = send(env, "D d b c d b b d b c", conv=first["conversation_id"]).json()
    assert "1. Little interest or pleasure in doing things? -> Nearly every day" in seen["context"]
    assert "counsellor" in body["response"]      # a low-mood item answered "nearly every day" always carries the support words


def test_nearly_every_day_needs_no_model_and_a_thanks_after_it_stays_gentle(env):
    from bubbles_ai import BubblesAIResponse
    env.main.ask_bubbles = lambda message, **kw: BubblesAIResponse(
        response="Over the last 2 weeks, how often have you felt down, depressed, or hopeless?", sentiment="neutral", health_events=[])
    first = send(env, "Can you check how I have been feeling?").json()
    env.main.ask_bubbles = lambda message, **kw: (_ for _ in ()).throw(AssertionError("no model for this reply"))
    second = send(env, "Nearly every day", conv=first["conversation_id"]).json()
    assert second["kind"] == "screen_support" and "harm yourself" in second["response"]
    third = send(env, "thanks", conv=first["conversation_id"]).json()
    assert "still here" in third["response"] and "harm yourself" in third["response"]


def test_yes_to_a_self_harm_question_gets_the_crisis_reply(env):
    from bubbles_ai import BubblesAIResponse
    env.main.ask_bubbles = lambda message, **kw: BubblesAIResponse(
        response="Have you had any thoughts of hurting yourself?", sentiment="neutral", health_events=[])
    first = send(env, "Can we talk about how I have been?").json()
    env.main.ask_bubbles = lambda message, **kw: (_ for _ in ()).throw(AssertionError("no model for a crisis"))
    body = send(env, "yes", conv=first["conversation_id"]).json()
    assert body["safety"]["state"] == "EMERGENCY" and "really glad you told me" in body["response"]


def test_the_support_note_is_there_even_when_the_model_fails(env, monkeypatch):
    from bubbles_ai import BubblesAIResponse
    env.main.ask_bubbles = lambda message, **kw: BubblesAIResponse(response="I hear you.", sentiment="neutral", health_events=[])
    monkeypatch.setattr(env.main, "is_degraded", lambda result: True)
    body = send(env, "I feel down and hopeless nearly every day").json()
    assert "harm yourself" in body["response"]
