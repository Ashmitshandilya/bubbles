"""LOAD TEST SERVER. The preview server (fake in-memory database, demo person, token "preview") with the AI providers replaced by a stub,
so a run never contacts a real provider, Supabase or production: every non-local connection is refused.

    BUBBLES_PREVIEW=1 python loadtest/server.py

BUBBLES_LT_USERS  extra signed-in people, tokens "lt-0" to "lt-N" (default 0)
BUBBLES_LT_DB_MS  time added to every database and sign-in call, to stand in for the round trip to Supabase (default 0)
BUBBLES_LT_AI_MS  how long the stubbed AI takes to answer (default 50)
"""
import logging
import os
import socket
import sys
import time
import types

HERE = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, HERE)
os.environ.setdefault("BUBBLES_PREVIEW", "1")
USERS = int(os.environ.get("BUBBLES_LT_USERS", "0"))
DB_S = float(os.environ.get("BUBBLES_LT_DB_MS", "0")) / 1000
AI_S = float(os.environ.get("BUBBLES_LT_AI_MS", "50")) / 1000
# one demo person can play every virtual user, so the per-user and per-address limits are lifted (they are tested elsewhere)
for key in ("BUBBLES_CHAT_RATE_LIMIT", "BUBBLES_IP_RATE_LIMIT"):
    os.environ.setdefault(key, "10000000")
for key in ("GEMINI_API_KEY", "GROQ_API_KEY", "NVIDIA_API_KEY", "MISTRAL_API_KEY"):
    os.environ.pop(key, None)  # no key, so no real provider could be called even if the stub were bypassed

_connect = socket.socket.connect


def _local_only(self, address):
    if self.family in (socket.AF_INET, socket.AF_INET6) and address[0] not in ("127.0.0.1", "::1", "localhost"):
        raise OSError("load test server: outside connections are refused")
    return _connect(self, address)


socket.socket.connect = _local_only

import preview_server  # noqa: E402
import bubbles_ai  # noqa: E402
import consent  # noqa: E402
import fake_db  # noqa: E402
import rag  # noqa: E402


def _stub(message, system_instruction):
    time.sleep(AI_S)
    return bubbles_ai.BubblesAIResponse(response="Sounds like a long day. Want to log how you slept?", sentiment="neutral", health_events=[])


bubbles_ai._call_gemini = _stub
rag.embed_text = lambda *_a, **_k: (time.sleep(DB_S), None)[1]


def _people(db) -> None:
    """Each virtual user is their own person, so per-person caches and limits behave as they would with real people."""
    for n in range(USERS):
        db.auth.tokens[f"lt-{n}"] = f"10000000-0000-0000-0000-{n:012d}"
    ids = set(db.auth.tokens.values())
    for uid in ids - {preview_server.USER}:
        consent.set_ai_chat(db, uid, True)
    real = db.auth.get_user

    def get_user(token):
        time.sleep(DB_S)
        found = real(token)
        if token.startswith("lt-"):
            found.user.user_metadata = {}   # no name to copy into profiles
        return found

    db.auth = types.SimpleNamespace(get_user=get_user, admin=db.auth.admin, tokens=db.auth.tokens)


def _slow_database() -> None:
    execute = fake_db.Query.execute

    def slow(self):
        time.sleep(DB_S)
        return execute(self)

    fake_db.Query.execute = slow


if __name__ == "__main__":
    import uvicorn

    db = preview_server.db
    db.by_user = {}   # before any row exists: one person's query does not scan everyone's rows
    preview_server.preview_seed.seed(preview_server.main.app, db, preview_server.USER)
    _people(db)
    _slow_database()
    logging.getLogger("bubbles").setLevel(logging.CRITICAL)   # thousands of log lines would be most of what the test measures
    print(f"ready: {len(db.auth.tokens)} people, database {DB_S * 1000:.0f} ms, AI {AI_S * 1000:.0f} ms", flush=True)
    uvicorn.run(preview_server.main.app, host="127.0.0.1", port=int(os.environ.get("PREVIEW_PORT", "8001")), log_level="warning")
