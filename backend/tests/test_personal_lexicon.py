"""Personal words (plan Phase L, layer 1): learned only from two confirmations, removed by one "that's wrong", used for that person's search only."""
from __future__ import annotations

import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

import personal_lexicon as L  # noqa: E402
import query_expand as Q  # noqa: E402


def test_one_confirmation_is_not_enough():
    m = L.new()
    assert L.observe_confirmed(m, "acidity", "heartburn")
    assert L.active(m) == {}


def test_two_confirmations_make_the_word_active():
    m = L.new()
    L.observe_confirmed(m, "acidity", "heartburn")
    L.observe_confirmed(m, "acidity", "heartburn")
    assert L.active(m) == {"acidity": "heartburn"}
    assert L.observe_confirmed(m, "acidity", "heartburn") is False


def test_that_is_wrong_removes_it_at_once():
    m = L.new()
    L.observe_confirmed(m, "bp low", "low blood pressure")
    L.observe_confirmed(m, "bp low", "low blood pressure")
    assert L.reject(m, "bp low")
    assert L.active(m) == {}


def test_a_different_meaning_restarts_the_count():
    m = L.new()
    L.observe_confirmed(m, "neend nahi aayi", "poor sleep")
    L.observe_confirmed(m, "neend nahi aayi", "sleep was short")
    assert L.active(m) == {}


def test_junk_is_refused():
    m = L.new()
    assert not L.observe_confirmed(m, "", "x")
    assert not L.observe_confirmed(m, "a b c d e", "meaning")
    assert not L.observe_confirmed(m, "ok", "word " * 9)


def test_a_stored_document_is_cleaned_on_read():
    raw = {"terms": {"Acidity": {"meaning": "Heartburn", "confirms": 99}, "bad": "x", "": {"meaning": "y"}}}
    m = L.clean(raw)
    assert m == {"terms": {"acidity": {"meaning": "heartburn", "confirms": 2}}}


def test_active_words_reach_the_search_for_that_person_only():
    mapping = {"gutfeel": "bloating"}   # a word no shared rule knows
    assert "bloating" in Q.expand("my gutfeel is off", mapping)
    assert " or bloating" in Q.lexical("my gutfeel is off", mapping)
    assert "bloating" not in Q.expand("my gutfeel is off")
    assert "bloating" not in Q.lexical("my gutfeel is off")


def test_longer_phrase_wins_and_no_partial_match():
    mapping = {"bp low": "low blood pressure", "bp": "blood pressure"}
    assert L.terms_for("my bp low today", mapping) == [["low", "blood", "pressure"]]
    assert L.terms_for("bpx", {"bp": "blood pressure"}) == []
