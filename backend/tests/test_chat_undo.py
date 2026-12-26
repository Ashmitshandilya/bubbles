"""Undo under a chat reply: what chat saved by itself is taken back from the tracker, the record and memory, once, and nothing else is touched."""
from __future__ import annotations

import os
import sys
from pathlib import Path
from types import SimpleNamespace

os.environ.setdefault("SUPABASE_URL", "http://localhost:54321")
os.environ.setdefault("SUPABASE_SECRET_KEY", "test-key")
BACKEND = Path(__file__).resolve().parents[1]
for p in (str(BACKEND), str(BACKEND / "tests")):
    if p not in sys.path:
        sys.path.insert(0, p)

import pytest  # noqa: E402
from fastapi import FastAPI, HTTPException  # noqa: E402
from fastapi.testclient import TestClient  # noqa: E402

import health_event_confirm as hec  # noqa: E402
from fake_db import FakeDB  # noqa: E402

USER = "00000000-0000-0000-0000-0000000000a1"
OTHER = "00000000-0000-0000-0000-0000000000b2"
SLEEP, WATER, HEADACHE, THEIRS = (f"44444444-4444-4444-8444-4444444444{i:02d}" for i in range(1, 5))
H = {"Authorization": "Bearer tok"}


def _event(event_id, event_type, data, uid=USER, status="pending"):
    return {"id": event_id, "user_id": uid, "event_type": event_type, "extracted_data": data, "confidence": 0.9, "user_confirmed": False,
            "extraction_status": status, "message_id": None}


@pytest.fixture()
def env(monkeypatch):
    db = FakeDB({})
    for row in (_event(SLEEP, "sleep", {"duration_minutes": 360, "date": "2026-12-26"}), _event(WATER, "hydration", {"amount_ml": 250, "date": "2026-12-26"}),
                _event(HEADACHE, "symptom", {"name": "headache"}), _event(THEIRS, "sleep", {"duration_minutes": 360}, uid=OTHER, status="confirmed")):
        db.table("extracted_health_events").insert(row).execute()
    monkeypatch.setattr(hec, "promote_health_event", lambda **kw: {"promoted": False})
    monkeypatch.setattr(hec, "_compat_until", 0.0)

    def get_user(authorization):
        if authorization != "Bearer tok":
            raise HTTPException(status_code=401, detail="Authentication required")
        return SimpleNamespace(id=USER)

    app = FastAPI()
    app.include_router(hec.build_router(get_user, db))
    client = TestClient(app)
    client.post("/health-events/confirmation", headers=H, json={"decisions": [{"id": i, "confirmed": True} for i in (SLEEP, WATER, HEADACHE)]})
    return client, db


def _status(db, event_id):
    return next(r for r in db.table("extracted_health_events").select("*").execute().data if r["id"] == event_id)["extraction_status"]


def test_undo_takes_back_the_entry_the_record_row_and_nothing_else(env):
    client, db = env
    db.table("sleep_logs").insert({"user_id": USER, "sleep_date": "2026-12-26", "duration_minutes": 360, "source": "manual"}).execute()
    assert client.post(f"/health-events/{SLEEP}/undo", headers=H).status_code == 200
    assert [r["source"] for r in db.rows("sleep_logs")] == ["manual"]                 # the typed entry stays
    assert len(db.rows("hydration_logs")) == 1
    assert SLEEP not in {str(r.get("source_extracted_event_id")) for r in db.rows("health_events")}
    assert _status(db, SLEEP) == "retracted" and _status(db, WATER) == "confirmed"


def test_undo_twice_is_harmless_and_cannot_be_saved_again(env):
    client, db = env
    assert client.post(f"/health-events/{WATER}/undo", headers=H).status_code == 200
    assert client.post(f"/health-events/{WATER}/undo", headers=H).status_code == 200
    assert db.rows("hydration_logs") == []
    again = client.post("/health-events/confirmation", headers=H, json={"decisions": [{"id": WATER, "confirmed": True}]})
    assert again.json()["results"][0]["code"] == 409


def test_only_what_chat_saves_by_itself_can_be_undone_here(env):
    client, db = env
    assert client.post(f"/health-events/{HEADACHE}/undo", headers=H).status_code == 409
    assert len(db.rows("symptoms")) == 1


def test_someone_elses_or_unknown_is_not_found(env):
    client, _db = env
    assert client.post(f"/health-events/{THEIRS}/undo", headers=H).status_code == 404
    assert client.post("/health-events/not-an-id/undo", headers=H).status_code == 404


def test_undo_waits_while_the_copy_is_still_being_made(env):
    client, db = env
    db.table("health_events").delete().eq("source_extracted_event_id", SLEEP).execute()
    r = client.post(f"/health-events/{SLEEP}/undo", headers=H)
    assert r.status_code == 409 and _status(db, SLEEP) == "confirmed"
