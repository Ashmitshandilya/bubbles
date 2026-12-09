"""Live streaming stays safe (Phase 5): the JSON reader, the sentence guard, and the endpoint with a provider that streams a banned sentence second."""
from __future__ import annotations

import json

import pytest

import ai_provider
import reply_stream as rs
from bubbles_ai import BubblesAIResponse
from test_chat_http_flow import H, env, send  # noqa: F401
from test_chat_speed import _sse


def read_all(text: str, size: int = 1) -> str:
    reader, out = rs.ResponseReader(), ""
    for i in range(0, len(text), size):
        out += reader.feed(text[i:i + size])
    return out


ENVELOPE = json.dumps({"health_events": [{"note": 'a "response": "trap"}'}], "sentiment": "calm",
                       "response": 'Hi é \U0001F642 "there".\nSecond \\ one?'}, ensure_ascii=True)


@pytest.mark.parametrize("size", [1, 2, 3, 7, 1000])
def test_the_reader_finds_the_response_after_other_keys_in_any_chunking(size):
    assert read_all(ENVELOPE, size) == 'Hi é \U0001F642 "there".\nSecond \\ one?'


def test_the_reader_ignores_a_non_string_response_and_garbage():
    assert read_all('{"response": 5, "x": "y"}') == ""
    assert read_all("not json at all") == ""
    reader = rs.ResponseReader()
    assert reader.feed('{"response": "ok"}') == "ok" and reader.finished and not reader.broken


def test_the_guard_releases_only_finished_sentences_and_drops_a_dose_sentence():
    g = rs.SentenceGuard()
    out = g.push("Rest well. Take 500 mg of paracetamol every 4 hours. Drink water")
    assert out == ["Rest well. "] and g.buf.startswith("Take") is False
    assert g.flush() == ["Drink water"] and g.removed == ["dose"]


def test_the_guard_puts_names_back_and_keeps_one_question():
    g = rs.SentenceGuard(people={"Asha": "[PARTNER]"}, one_question=True)
    out = g.push("How is [PARTNER] doing? And what happened? Tell me more. ") + g.flush()
    assert "".join(out) == "How is Asha doing? Tell me more. " and "second_question" in g.removed


def test_the_guard_drops_a_verdict_in_a_heart_to_heart():
    g = rs.SentenceGuard(orbit=True, user_message="we fought")
    out = "".join(g.push("That sounds hard. He is a narcissist. I am here. ") + g.flush())
    assert "narcissist" not in out and "hard" in out and g.removed


def test_a_plan_with_a_fixed_line_first_is_not_streamed():
    class P: label, extra = "label", {}
    assert not rs.can_stream(P()) and rs.can_stream(None)


def fake_provider(parts, fail_after=False):
    def stub(message, **kw):
        live = ai_provider.reply_stream.get()
        live.begin()
        for part in parts:
            live.feed(part)
        if fail_after:
            raise ai_provider.ProviderError("connection dropped")
        live.end()
        return BubblesAIResponse(response=json.loads("".join(parts))["response"], sentiment="neutral", health_events=[])
    return stub


def stream_events(env, text):
    res = env.client.post("/chat/stream", json={"message": text}, headers=H)
    assert res.status_code == 200
    return _sse(res)


def test_no_unfiltered_text_ever_reaches_the_client(env):
    banned = "Take 500 mg of ibuprofen every 4 hours."
    body = json.dumps({"response": f"That sounds uncomfortable. {banned} Rest if you can.", "sentiment": "neutral", "health_events": []})
    env.main.ask_bubbles = fake_provider([body[i:i + 5] for i in range(0, len(body), 5)])
    events = stream_events(env, "I have had a mild headache since morning, what could help?")
    deltas = "".join(d["text"] for n, d in events if n == "delta")
    done = events[-1][1]
    assert "500 mg" not in deltas and "ibuprofen" not in deltas and "uncomfortable" in deltas
    assert "500 mg" not in done["response"] and "pharmacist" in done["response"]
    assert "replace" not in done   # the streamed text is the start of the finished reply (the pharmacist note follows it): the screen just adds the rest


def test_a_provider_that_breaks_after_sending_text_ends_in_the_failed_reply(env):
    body = '{"response": "First sentence here. Second sentence is cut'
    env.main.ask_bubbles = fake_provider([body], fail_after=True)
    events = stream_events(env, "I have had a mild headache since morning, what could help?")
    # the fake raises out of ask_bubbles: the endpoint reports an error event, never a half reply as the final one
    assert events[-1][0] in ("error", "done")
    if events[-1][0] == "done":
        assert "cut" not in events[-1][1]["response"]


def test_a_provider_without_streaming_still_gets_sentence_deltas(env):
    events = stream_events(env, "I have had a mild headache since morning, what could help?")
    names = [n for n, _ in events]
    assert names[0] == "meta" and names[-1] == "done" and "delta" in names
    assert "".join(d["text"] for n, d in events if n == "delta") == events[-1][1]["response"]


def test_a_second_attempt_cannot_start_after_text_was_sent():
    sent = []
    live = rs.ReplyStream(sent.append)
    live.configure(rs.SentenceGuard())
    live.begin()
    live.feed('{"response": "One. Two')
    assert sent == ["One. "] and live.committed
    with pytest.raises(rs.StreamCommitted):
        live.begin()
