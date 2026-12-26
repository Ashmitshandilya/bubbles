"""What keeps the server answering when very many people use it at once."""
from __future__ import annotations

import inspect
import threading

import anyio.to_thread
import pytest

import ai_provider
import bubbles_ai
import parallel
from ai_provider import ProviderError


def _failure(status: int, retry_after: float | None = None) -> ProviderError:
    error = ProviderError(f"Groq: HTTP {status}: no")
    error.retry_after = retry_after
    return error


def test_a_provider_out_of_quota_is_left_alone_for_as_long_as_it_asked(monkeypatch):
    now = [1000.0]
    monkeypatch.setattr(ai_provider.time, "monotonic", lambda: now[0])
    ai_provider.note_outcome("Groq", _failure(429, retry_after=600))
    assert ai_provider.is_resting("Groq")
    assert "Groq" not in [name for name, _ in ai_provider.provider_pool(health_data=True)]
    now[0] += 601
    assert not ai_provider.is_resting("Groq")


def test_other_failures_rest_a_provider_only_after_three_in_a_row():
    for _ in range(2):
        ai_provider.note_outcome("Groq", _failure(503))
    ai_provider.note_outcome("Groq")   # it answered: the count starts again
    for _ in range(2):
        ai_provider.note_outcome("Groq", _failure(503))
    assert not ai_provider.is_resting("Groq")
    ai_provider.note_outcome("Groq", _failure(503))
    assert ai_provider.is_resting("Groq")


def test_an_answer_we_could_not_read_is_not_an_outage():
    for _ in range(5):
        ai_provider.note_outcome("Groq", ProviderError("Groq returned invalid Bubbles JSON: x"))
    assert not ai_provider.is_resting("Groq")


def test_past_the_cap_a_chat_is_told_the_truth_without_calling_a_model(monkeypatch):
    monkeypatch.setattr(ai_provider, "_slots", threading.BoundedSemaphore(1))
    monkeypatch.setattr(ai_provider, "AI_SLOT_WAIT_S", 0.05)
    monkeypatch.setattr(bubbles_ai, "_call_gemini", lambda **_: (_ for _ in ()).throw(AssertionError("no model may be called")))
    with ai_provider.ai_slot() as free:
        assert free
        assert bubbles_ai.is_degraded(bubbles_ai.ask_bubbles("hello there"))


def test_background_warming_is_refused_when_too_much_is_waiting(monkeypatch):
    monkeypatch.setattr(parallel, "_WARM_ROOM", threading.BoundedSemaphore(1))
    release, done = threading.Event(), threading.Event()
    assert parallel.later(lambda: (release.wait(5), done.set()))
    assert not parallel.later(lambda: None)
    release.set()
    assert done.wait(5)


@pytest.fixture()
def main_module(monkeypatch):
    monkeypatch.setenv("SUPABASE_URL", "http://127.0.0.1:9")
    monkeypatch.setenv("SUPABASE_SECRET_KEY", "sb_secret_dummy_for_tests")
    return pytest.importorskip("main")


def test_the_server_starts_with_more_request_threads(main_module):
    async def check() -> float:
        main_module._warm_database_probe()
        return anyio.to_thread.current_default_thread_limiter().total_tokens

    assert anyio.run(check) == main_module.REQUEST_THREADS


def test_health_never_waits_for_a_request_thread(main_module):
    assert inspect.iscoroutinefunction(main_module.health_check)


def test_one_request_reads_the_same_document_once_and_sees_its_own_saves():
    import doc_store
    from fake_db import FakeDB

    uid = "00000000-0000-0000-0000-000000000001"
    db = FakeDB()
    doc_store.put(db, uid, "note", "a", {"n": 1})
    reads = []
    table = db.table
    db.table = lambda name: (reads.append(name), table(name))[1]
    with doc_store.remember_reads():
        first = doc_store.get(db, uid, "note", "a")
        first["n"] = 99   # a caller changing what it was given must not change what the next one is given
        assert doc_store.get(db, uid, "note", "a") == {"n": 1}
        assert len(reads) == 1
        doc_store.put(db, uid, "note", "a", {"n": 2})
        assert doc_store.get(db, uid, "note", "a") == {"n": 2}
    reads.clear()
    doc_store.get(db, uid, "note", "a")
    doc_store.get(db, uid, "note", "a")
    assert len(reads) == 2   # outside a request nothing is remembered


def test_someone_with_no_chat_saved_entries_is_asked_about_once():
    import health_logs
    from fake_db import FakeDB

    uid = "00000000-0000-0000-0000-000000000001"
    db = FakeDB()
    reads = []
    table = db.table
    db.table = lambda name: (reads.append(name), table(name))[1]
    for slug in ("sleep", "mood", "weight", "hydration"):
        health_logs.list_domain(db, slug, health_logs.DOMAINS[slug], uid, 30)
    assert reads.count(health_logs.COMPAT_TABLE) == 1


def test_reads_side_by_side_share_threads_and_nesting_cannot_lock_up():
    def inner():
        return parallel.together(lambda: threading.current_thread().name, lambda: threading.current_thread().name)

    def outer():
        return threading.current_thread().name, parallel.together(inner, inner)

    results = parallel.together(*[outer] * 300)   # far more jobs than threads at either level
    assert all(name.startswith("read_") for name, _ in results)
    assert all(n.startswith("read-inner") for _, nested in results for pair in nested for n in pair)
    assert len({name for name, _ in results}) <= 96


def _client(main_module, monkeypatch):
    from fastapi.testclient import TestClient

    return TestClient(main_module.app, raise_server_exceptions=False)


def test_a_full_server_says_so_at_once_but_never_turns_chat_or_health_away(main_module, monkeypatch):
    monkeypatch.setattr(main_module, "MAX_IN_FLIGHT", 0)
    client = _client(main_module, monkeypatch)
    refused = client.get("/today", headers={"Authorization": "Bearer t"})
    assert refused.status_code == 429 and refused.json()["code"] == "busy" and refused.headers["retry-after"]
    for path in ("/chat", "/chat/stream"):
        assert client.post(path, json={"message": "hi"}).status_code != 429
    assert client.get("/health").status_code == 200
    assert main_module._in_flight == 0


def _request(token: str, ip: str = "9.9.9.9"):
    from types import SimpleNamespace

    return SimpleNamespace(url=SimpleNamespace(path="/profile"), headers={"cf-connecting-ip": ip, "authorization": f"Bearer {token}"},
                           client=SimpleNamespace(host=ip))


def test_others_bad_tokens_on_a_shared_address_do_not_stop_a_signed_in_person(main_module, monkeypatch):
    import hashlib

    from chat_pipeline import RateLimiter

    monkeypatch.setattr(main_module, "_auth_fail_limiter", RateLimiter(limit=1, window=60))
    monkeypatch.setattr(main_module, "_ip_limiter", RateLimiter(limit=2, window=60))
    main_module._known_tokens.put(hashlib.sha256(b"mine").hexdigest(), True)
    main_module._auth_fail_limiter.record("ip:9.9.9.9")
    assert main_module._guard_request(_request("stranger")).status_code == 429
    assert main_module._guard_request(_request("mine")) is None
    assert main_module._guard_request(_request("mine")) is None
    assert main_module._guard_request(_request("mine")).status_code == 429   # their own limit still applies


def test_an_expired_token_costs_no_call_to_the_sign_in_service(main_module, monkeypatch):
    import base64
    import json

    from fastapi import HTTPException

    body = base64.urlsafe_b64encode(json.dumps({"exp": 1_000_000}).encode()).decode().rstrip("=")
    token = f"x.{body}.y"
    monkeypatch.setattr(main_module, "_verify_token", lambda _t: pytest.fail("the sign-in service must not be asked"))
    with pytest.raises(HTTPException) as refused:
        main_module.get_authenticated_user(f"Bearer {token}")
    assert refused.value.status_code == 401
    assert main_module._has_expired(_request(token)) and not main_module._has_expired(_request("not-a-jwt"))


def test_an_urgent_message_has_threads_of_its_own(main_module, monkeypatch):
    seen = []
    monkeypatch.setattr(main_module, "get_authenticated_user", lambda *a, **k: object())
    monkeypatch.setattr(main_module, "_chat_gate", lambda user, request: "u")
    monkeypatch.setattr(main_module, "_chat_prepare", lambda user, user_id, request: seen.append(threading.current_thread().name))
    monkeypatch.setattr(main_module, "_chat_respond", lambda state, defer, stream=None: {"status": "success"})
    client = _client(main_module, monkeypatch)
    for message in ("I have crushing chest pain and I cannot breathe", "how do I sleep better"):
        assert client.post("/chat", json={"message": message}).status_code == 200
    assert seen[0].startswith("chat-urgent") and not seen[1].startswith("chat-urgent")
