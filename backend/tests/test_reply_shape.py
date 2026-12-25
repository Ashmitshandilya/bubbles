"""A reply that loses a sentence to a safety or tone check keeps its shape: lists stay one item a line, paragraphs stay apart."""
import response_quality as rq
import talk_plan as tp

LIST = "Here's what might help:\n\n• Dim the lights\n• Put the phone away\n• Keep the same bedtime"


def test_dropping_a_verdict_keeps_the_list():
    text, removed = rq.enforce_orbit(LIST + "\n\nHe is such a narcissist. Want to try one?")
    assert removed
    assert text == LIST + "\n\nWant to try one?"


def test_a_line_with_nothing_left_goes_with_its_bullet():
    text, _ = rq.enforce_orbit("Try this:\n1. He is so toxic.\n2. Sleep on it.")
    assert text == "Try this:\n2. Sleep on it."


def test_claims_filter_keeps_the_list():
    assert tp._without_claims_about_the_other(LIST, "en") == LIST


def test_second_question_goes_and_the_bullets_stay():
    text, trimmed = tp.trim_questions("What happened?\n\n- write it down\n- sleep on it\nWant to talk more?")
    assert trimmed
    assert text == "What happened?\n\n- write it down\n- sleep on it"


def test_scrubbed_dose_leaves_no_empty_number():
    text, dropped = rq.scrub_doses("Some ideas:\n1. Take ibuprofen 400 mg every 6 hours.\n2. Rest your eyes.")
    assert dropped
    assert text.startswith("Some ideas:\n2. Rest your eyes.")
