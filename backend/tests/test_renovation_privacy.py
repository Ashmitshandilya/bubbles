"""Phase V: the security and privacy review of everything Renovation 2 added, as tests.

* Another person's id, document or care profile gets a 404 (or an empty answer that says nothing about whether it exists).
* Every document kind the code writes is exported by "download my data" and removed by "delete all my data" (no special case per kind).
* Admin answers hold no person's id, no e-mail and no UUID.
* Every router is refused without credentials: see tests/test_routes_require_auth.py (extended in this phase).
"""
from __future__ import annotations

import re
import types
from pathlib import Path
from types import SimpleNamespace as NS

import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient

import app_lock
import consent
import data_rights
import doc_store
import family_api
import family_care
import inbox_api
import inspector
import thread_api
from fake_db import FakeDB, grant_consent
from test_admin_portal import admin_env, bearer  # noqa: F401  (fixture)
from test_chat_http_flow import env  # noqa: F401  (fixture used by admin_env)

BACKEND = Path(__file__).resolve().parents[1]
ME, OTHER = "11111111-0000-0000-0000-000000000001", "22222222-0000-0000-0000-000000000002"
UUID = re.compile(r"[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}", re.I)


def as_user(authorization: str | None):
    """Test stand-in for the real get_user: the bearer value IS the user id."""
    if not authorization or not authorization.startswith("Bearer "):
        raise RuntimeError("no token")
    return NS(id=authorization.split(" ", 1)[1])


def client_for(router) -> TestClient:
    app = FastAPI()
    app.include_router(router)
    return TestClient(app, raise_server_exceptions=False)


def me(uid: str) -> dict:
    return {"Authorization": f"Bearer {uid}"}


# ---- another person's data ------------------------------------------------------------------------------------------------------------

def test_a_family_profile_of_another_carer_is_a_404(monkeypatch):
    db = FakeDB()
    monkeypatch.setattr(family_care, "allowed", lambda _db, _uid: True)   # consent is tested on its own; here: ownership only
    pid = "abcdef012345"
    doc_store.put(db, OTHER, family_care.PERSON_KIND, pid, {"name": "Mum", "age_band": "65_74", "sex": "female", "conditions": [], "medicines": [], "questions": []})
    c = client_for(family_api.build_router(as_user, db))
    assert c.get(f"/family/people/{pid}", headers=me(ME)).status_code == 404
    assert c.get(f"/family/people/{pid}", headers=me(OTHER)).status_code == 200


def test_an_inbox_item_of_another_person_is_a_404():
    db = FakeDB()
    item_id = "item-of-other-person"
    doc_store.put(db, OTHER, inspector.ITEM, item_id, {"id": item_id, "day": "2026-12-01", "ref": "x", "kind": "gap", "area": "sleep",
                                                        "text": "synthetic", "why": {}, "status": "open"})
    c = client_for(inbox_api.build_router(as_user, db))
    res = c.post(f"/me/inbox/{item_id}", json={"action": "useful"}, headers=me(ME))
    assert res.status_code == 404
    assert doc_store.get(db, OTHER, inspector.ITEM, item_id)["status"] == "open"   # untouched


def test_a_talk_note_is_never_visible_to_another_person(monkeypatch):
    db = FakeDB()
    monkeypatch.setattr(thread_api.orbit, "screen", lambda *_a, **_k: None)
    conv = "conv_shared_12345"
    c = client_for(thread_api.build_router(as_user, db))
    assert c.put(f"/me/talk/{conv}/note", json={"text": "Felt tired after the long shift"}, headers=me(OTHER)).status_code == 200
    seen_by_me = c.get(f"/me/talk/{conv}", headers=me(ME)).text
    assert "tired" not in seen_by_me


def test_removing_a_passkey_that_is_not_yours_removes_nothing(monkeypatch):
    db = FakeDB()
    cred = "cred-owned-by-other"
    doc_store.put(db, OTHER, app_lock.KIND, app_lock._key(cred), {"cred_id": cred, "name": "Their phone", "created": "2026-12-01"})
    c = client_for(_app_lock_router(db))
    res = c.delete(f"/me/app-lock/{cred}", headers=me(ME))
    assert res.status_code == 200 and res.json()["removed"] is False   # same answer as an unknown id: no existence signal
    assert doc_store.get(db, OTHER, app_lock.KIND, app_lock._key(cred)) is not None


def _app_lock_router(db):
    import app_lock_api
    return app_lock_api.build_router(as_user, db)


# ---- data rights cover every kind the code writes ---------------------------------------------------------------------------------------

KIND_ASSIGN = re.compile(r'^[A-Z_]*KIND\s*=\s*"([a-z_]+)"', re.M)
LITERAL_KIND = re.compile(r'doc_store\.(?:put|get|get_doc|list_docs|delete)\(\s*[^,()]+,\s*[^,()]+,\s*"([a-z_]+)"')
NAMED_CONST = re.compile(r'^[A-Z_]+(?:,\s*[A-Z_]+)*\s*=\s*((?:"[a-z_]+"\s*,?\s*)+)$', re.M)   # X = "a" or X, Y = "a", "b"
QUOTED = re.compile(r'"([a-z_]+)"')


def discovered_kinds() -> set[str]:
    kinds: set[str] = set()
    for path in BACKEND.glob("*.py"):
        text = path.read_text(encoding="utf-8")
        kinds |= set(KIND_ASSIGN.findall(text)) | set(LITERAL_KIND.findall(text))
        if "doc_store" in text:   # modules that store documents keep their kind names in plain constants
            for group in NAMED_CONST.findall(text):
                kinds |= set(QUOTED.findall(group))
    return {k for k in kinds if 0 < len(k) <= 40}


def test_the_scan_finds_the_renovation_kinds():
    kinds = discovered_kinds()
    for k in ("webauthn_cred", "care_person", "care_entry", "talk_thread", "body_clock_prefs", "inbox_item", "prediction_ledger"):
        assert k in kinds or any(k in x for x in kinds), k


def test_every_document_kind_in_the_code_is_exported_and_deleted_for_its_owner():
    db = FakeDB()
    kinds = discovered_kinds()
    for kind in kinds:
        doc_store.put(db, ME, kind, "privacy-check", {"v": 1})
        doc_store.put(db, OTHER, kind, "privacy-check", {"v": 2})
    exported = {d["kind"] for d in data_rights.export_documents(db, ME)}
    missing_from_export = sorted(kinds - exported - set(doc_store.SAFETY_HOLD_KINDS) - set(doc_store.TRAIL_KINDS))
    assert not missing_from_export, f"not exported: {missing_from_export}"

    try:
        doc_store.delete_everything(db, ME)
    except doc_store.IncompleteDelete:
        pass   # the community tables are not in this fake database; the documents are removed before that is raised
    left = {d["kind"] for d in data_rights.export_documents(db, ME)}
    assert left <= set(doc_store.SAFETY_HOLD_KINDS) | set(doc_store.TRAIL_KINDS), sorted(left)
    other = {d["kind"] for d in data_rights.export_documents(db, OTHER)}
    assert kinds - set(doc_store.TRAIL_KINDS) <= other, "deleting one person must not touch another person's documents"


# ---- admin answers hold no person --------------------------------------------------------------------------------------------------------

ADMIN = "aaaaaaaa-0000-0000-0000-00000000000a"   # the fixture admin
LIVE_STREAM = {"/admin/events/live", "/admin/live"}


def test_admin_answers_hold_no_person_id_or_address(admin_env):
    import admin_api
    c, h = admin_env.client, bearer(admin_env.tokens.admin)
    from test_chat_http_flow import USER
    from test_chat_http_flow import send as chat_send
    chat_send(admin_env, "I have been feeling really tired this week and I do not know why")
    paths = sorted({r.path for r in admin_api.build_admin_router(lambda: {}, None).routes
                    if "GET" in r.methods and "{" not in r.path})
    answered = 0
    for path in paths:
        res = c.get(path, headers=h)
        if res.status_code != 200:
            continue
        answered += 1
        text = res.text
        if path in LIVE_STREAM:   # the one documented exception: the admin-gated live console shows the user id for support (Phase A, not stored)
            assert '"uid"' in text or "events" in text
            continue
        assert not UUID.search(text.replace(ADMIN, "")), f"{path} holds an id"   # the admin's own id in /admin/me is theirs
        assert USER not in text and "@" not in text, f"{path} holds a person or an address"
        assert '"user_id"' not in text and '"email"' not in text, path
    assert answered >= 6, f"only {answered} of {len(paths)} admin reads answered, so the check proves little"
