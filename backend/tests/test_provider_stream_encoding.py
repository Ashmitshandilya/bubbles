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
