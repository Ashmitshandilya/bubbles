"""A streamed provider answer is UTF-8. requests guesses ISO-8859-1 for a text/event-stream with no charset, and the person used to
read "You’re" as "Youâ€™re". The streamed reader must keep the characters as the model wrote them."""
from __future__ import annotations

import io

import requests

import ai_provider


class _Live:
    def __init__(self) -> None:
        self.pieces: list[str] = []

    def begin(self) -> None:
        pass

    def feed(self, piece: str) -> None:
        self.pieces.append(piece)


def _event_stream(body: bytes) -> requests.Response:
    response = requests.models.Response()
    response.status_code = 200
    response.headers["content-type"] = "text/event-stream"   # no charset, exactly as the provider sends it
    response.raw = io.BytesIO(body)
    return response


def test_streamed_text_keeps_curly_quotes_dashes_and_emoji(monkeypatch):
    text = "You’re doing fine — 7–9 hrs 💱"
    body = f'data: {{"choices": [{{"delta": {{"content": "{text}"}}}}]}}\n\ndata: [DONE]\n\n'.encode("utf-8")
    monkeypatch.setattr(ai_provider._SESSION, "post", lambda *a, **k: _event_stream(body))
    live = _Live()

    result = ai_provider._stream_openai_compatible("Groq", "https://example.invalid", "key", "model", {"messages": []}, live)

    assert result.content == text
    assert "".join(live.pieces) == text
    assert "â" not in result.content and "Â" not in result.content


def test_a_reply_saved_with_broken_characters_is_repaired_when_read():
    from response_formatter import repair_text
    good = "You\u2019re doing 7\u20138 hrs \U0001F499"
    broken = good.encode("utf-8").decode("latin-1")
    assert broken != good and repair_text(broken) == good
    for fine in ("Caf\u00e9, na\u00efve, 37\u00b0C", "\u092e\u0948\u0902 \u0920\u0940\u0915 \u0939\u0942\u0902", good, ""):
        assert repair_text(fine) == fine
