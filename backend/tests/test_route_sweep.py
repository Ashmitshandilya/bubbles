"""Everyday messages a keyword rule once grabbed. A health question goes to the model; a plain data question is still answered from the logs."""
from __future__ import annotations

from datetime import datetime, timezone

import pytest

import chat_pipeline as cp


def _route(text: str) -> str:
    return cp.analyze_turn(text, [], now=datetime.now(timezone.utc)).route


@pytest.mark.parametrize("text", [
    "What's that condition where I wanted to sleep tucking in my toes and hands in",
    "is it normal to talk in my sleep",
    "what should I eat for dinner to sleep better",
    "what should I eat to stop cramps",
    "my workout made my knee hurt",
    "should I be worried about my sleep",
    "is coffee bad for anxiety",
])
def test_health_questions_reach_the_model(text):
    assert _route(text) == "ai"


@pytest.mark.parametrize("text, route", [
    ("how was my sleep this week", "own_data"),
    ("did I sleep well last night", "own_data"),
    ("how much water did I drink today", "own_data"),
    ("what should I eat tonight", "fitness_answer"),
    ("I feel like nobody cares about me", "companion"),
])
def test_the_local_answers_still_answer(text, route):
    assert _route(text) == route
