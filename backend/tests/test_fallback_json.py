"""The fallback pool moves past an answer that is not usable Bubbles JSON, and reads JSON wrapped in a code fence.

Before this, the first provider that answered was the only one tried: a prose reply, or JSON in a ```json fence, ended in the
"trouble reaching my AI services" line even when another provider could have answered."""
from __future__ import annotations

import json

import pytest

import ai_provider
import bubbles_ai
from ai_provider import ProviderResult

GOOD = {"response": "That sounds tiring. Would you like to talk about it?", "sentiment": "neutral", "health_events": [], "thread_note": None}


def _provider(name: str, content: str):
    def call(system_instruction: str, user_message: str) -> ProviderResult:
        return ProviderResult(provider=name, model=f"{name.lower()}-model", content=content)
    return call


@pytest.fixture()
def pool(monkeypatch):
    def install(*providers):
        monkeypatch.setattr(ai_provider, "provider_pool", lambda *, health_data: list(providers))
    return install


def test_a_prose_answer_is_passed_over_for_the_next_provider(pool):
    pool(("Groq", _provider("Groq", "Sure! Here is my answer, no JSON at all.")), ("Mistral", _provider("Mistral", json.dumps(GOOD))))
    parsed, used = bubbles_ai._call_fallback("hello", "system", first_position=1)
    assert parsed.response == GOOD["response"]
    assert used.provider == "Mistral"


def test_json_wrapped_in_a_code_fence_is_read(pool):
    fenced = "```json\n" + json.dumps(GOOD) + "\n```"
    pool(("Groq", _provider("Groq", fenced)))
    parsed, used = bubbles_ai._call_fallback("hello", "system", first_position=1)
    assert parsed.response == GOOD["response"] and used.provider == "Groq"


def test_when_no_provider_gives_usable_json_the_reply_is_the_degraded_line(pool):
    pool(("Groq", _provider("Groq", "not json")), ("Mistral", _provider("Mistral", "{\"response\": 42}")))
    result = bubbles_ai.ask_bubbles("hello", memory_context="", evidence_context="", safety_context="", conversation_context="")
    assert bubbles_ai.is_degraded(result)
