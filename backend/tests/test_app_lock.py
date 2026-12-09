"""App lock (Phase S): a device lock made of WebAuthn. The server runs its real checks against a software authenticator."""
from __future__ import annotations

import sys
from pathlib import Path

import pytest
from fastapi import FastAPI, HTTPException
from fastapi.testclient import TestClient

BACKEND = Path(__file__).resolve().parents[1]
for p in (str(BACKEND), str(BACKEND / "tests")):
    if p not in sys.path:
        sys.path.insert(0, p)

import app_lock  # noqa: E402
import doc_store  # noqa: E402
from app_lock_api import build_router  # noqa: E402
from fake_db import FakeDB  # noqa: E402
from webauthn_fake import FakeAuthenticator, b64  # noqa: E402

A, B = "00000000-0000-0000-0000-00000000000a", "00000000-0000-0000-0000-00000000000b"
HA, HB = {"Authorization": "Bearer ta"}, {"Authorization": "Bearer tb"}
SITE = "https://heybubbles.in"


@pytest.fixture()
def env(monkeypatch):
    monkeypatch.setenv("BUBBLES_DOC_SIGNING_KEY", "app-lock-test-key")
    monkeypatch.delenv("RENDER", raising=False)
    monkeypatch.delenv("BUBBLES_WEBAUTHN_RP_ID", raising=False)
    monkeypatch.delenv("BUBBLES_FRONTEND_ORIGINS", raising=False)
    app_lock.reset_for_tests()
    db = FakeDB({"ta": A, "tb": B})
    app = FastAPI()

    def get_user(authorization):
        uid = db.auth.tokens.get((authorization or "").removeprefix("Bearer ").strip())
        if not uid:
            raise HTTPException(status_code=401, detail="Not authenticated")
        return type("U", (), {"id": uid})()

    app.include_router(build_router(get_user, db))
    return TestClient(app), db


def headers(who=HA, origin=SITE):
    return {**who, "Origin": origin}


def enrol(client, device, who=HA, origin=SITE, name="My phone"):
    start = client.post("/me/app-lock/register/start", headers=headers(who, origin))
    assert start.status_code == 200, start.text
    options = start.json()["options"]
    return client.post("/me/app-lock/register", headers=headers(who, origin), json={"credential": device.create(options, origin), "name": name})


def try_unlock(client, device, who=HA, origin=SITE, **kw):
    start = client.post("/me/app-lock/unlock/start", headers=headers(who, origin))
    assert start.status_code == 200, start.text
    return client.post("/me/app-lock/unlock", headers=headers(who, origin), json={"credential": device.get(start.json()["options"], origin, **kw)})


def test_lock_and_unlock_round_trip(env):
    client, _ = env
    phone = FakeAuthenticator()
    done = enrol(client, phone)
    assert done.status_code == 200 and done.json()["locks"][0]["name"] == "My phone"
    options = client.post("/me/app-lock/unlock/start", headers=headers()).json()["options"]
    assert options["userVerification"] == "required" and options["rpId"] == "heybubbles.in"
    assert try_unlock(client, phone).json() == {"status": "success", "unlocked": True}


def test_registration_asks_for_the_devices_own_check(env):
    client, _ = env
    options = client.post("/me/app-lock/register/start", headers=headers()).json()["options"]
    chosen = options["authenticatorSelection"]
    assert chosen["authenticatorAttachment"] == "platform" and chosen["userVerification"] == "required"
    assert options["attestation"] == "none"


def test_only_public_keys_are_kept_and_never_returned(env):
    client, db = env
    enrol(client, FakeAuthenticator())
    listing = client.get("/me/app-lock", headers=headers()).json()
    assert set(listing["locks"][0]) == {"id", "name", "created_at", "last_used"}
    stored = doc_store.list_docs(db, A, "webauthn_cred")[0]["payload"]
    assert set(stored) == {"cred_id", "public_key", "sign_count", "name", "created_at", "last_used"}
    assert "public_key" not in client.get("/me/app-lock", headers=headers()).text


def test_a_device_that_did_not_check_the_person_is_refused(env):
    client, _ = env
    lazy = FakeAuthenticator(verifies_user=False)
    assert enrol(client, lazy).status_code == 400
    assert client.get("/me/app-lock", headers=headers()).json()["locks"] == []


def test_unlock_needs_a_lock_that_exists(env):
    client, _ = env
    assert client.post("/me/app-lock/unlock/start", headers=headers()).status_code == 404


def test_an_answer_cannot_be_replayed(env):
    client, _ = env
    phone = FakeAuthenticator()
    enrol(client, phone)
    start = client.post("/me/app-lock/unlock/start", headers=headers()).json()["options"]
    answer = {"credential": phone.get(start, SITE)}
    assert client.post("/me/app-lock/unlock", headers=headers(), json=answer).status_code == 200
    assert client.post("/me/app-lock/unlock", headers=headers(), json=answer).status_code == 409   # the challenge was used once


def test_an_old_challenge_is_refused(env, monkeypatch):
    client, _ = env
    phone = FakeAuthenticator()
    enrol(client, phone)
    start = client.post("/me/app-lock/unlock/start", headers=headers()).json()["options"]
    real = app_lock._now()
    monkeypatch.setattr(app_lock, "_now", lambda: real + app_lock.CHALLENGE_TTL_S + 1)
    assert client.post("/me/app-lock/unlock", headers=headers(), json={"credential": phone.get(start, SITE)}).status_code == 409


def test_a_signature_from_another_device_is_refused(env):
    client, _ = env
    phone, thief = FakeAuthenticator(), FakeAuthenticator()
    enrol(client, phone)
    thief.cred_id = phone.cred_id   # claims to be the same credential but holds a different key
    assert try_unlock(client, thief).status_code == 400


def test_a_device_that_does_not_check_the_person_cannot_unlock(env):
    client, _ = env
    phone = FakeAuthenticator()
    enrol(client, phone)
    phone.verifies_user = False
    assert try_unlock(client, phone).status_code == 400


def test_a_copied_lock_with_a_lower_counter_is_refused(env):
    client, _ = env
    phone = FakeAuthenticator()
    enrol(client, phone)
    assert try_unlock(client, phone, counter=10).status_code == 200
    assert try_unlock(client, phone, counter=5).status_code == 400


def test_nobody_else_can_use_my_lock(env):
    client, _ = env
    phone = FakeAuthenticator()
    enrol(client, phone)
    assert client.get("/me/app-lock", headers=headers(HB)).json()["locks"] == []
    assert client.post("/me/app-lock/unlock/start", headers=headers(HB)).status_code == 404   # B has no lock, and learns nothing about A's
    enrol(client, FakeAuthenticator(), who=HB)
    assert try_unlock(client, phone, who=HB).status_code == 400   # A's credential id is not one of B's


def test_five_wrong_tries_pause_unlocking_and_a_right_one_clears_the_count(env, monkeypatch):
    client, _ = env
    phone, thief = FakeAuthenticator(), FakeAuthenticator()
    enrol(client, phone)
    thief.cred_id = phone.cred_id
    for _ in range(app_lock.MAX_WRONG - 1):
        assert try_unlock(client, thief).status_code == 400
    assert try_unlock(client, phone).status_code == 200   # one right answer clears the wrong ones
    for _ in range(app_lock.MAX_WRONG):
        assert try_unlock(client, thief).status_code == 400
    paused = client.post("/me/app-lock/unlock/start", headers=headers())
    assert paused.status_code == 429 and int(paused.headers["Retry-After"]) > 0
    assert "sign in again" in paused.json()["detail"]
    assert client.post("/me/app-lock/unlock", headers=headers(), json={"credential": phone.get({"challenge": "x", "rpId": "heybubbles.in"}, SITE)}).status_code == 429
    assert client.post("/me/app-lock/unlock/start", headers=headers(HB)).status_code == 404   # another person is not paused
    later = app_lock._now() + app_lock.WRONG_WINDOW_S + 1
    monkeypatch.setattr(app_lock, "_now", lambda: later)
    assert try_unlock(client, phone).status_code == 200


def test_only_our_own_web_addresses_can_make_or_use_a_lock(env, monkeypatch):
    client, _ = env
    assert client.post("/me/app-lock/register/start", headers=headers(origin="https://evil.example")).status_code == 400
    assert client.post("/me/app-lock/register/start", headers=HA).status_code == 400   # no origin at all (not the web app)
    monkeypatch.setenv("RENDER", "1")
    assert client.post("/me/app-lock/register/start", headers=headers(origin="http://localhost:4567")).status_code == 400   # any loopback port is for development only
    assert client.post("/me/app-lock/register/start", headers=headers(origin=SITE)).status_code == 200


def test_a_lock_made_on_the_bare_domain_works_on_www(env):
    client, _ = env
    phone = FakeAuthenticator()
    enrol(client, phone, origin="https://www.heybubbles.in")
    assert try_unlock(client, phone, origin=SITE).status_code == 200
    assert app_lock.rp_id_for("https://www.heybubbles.in") == "heybubbles.in" == app_lock.rp_id_for(SITE)


def test_a_challenge_made_on_one_site_does_not_work_on_another(env):
    client, _ = env
    phone = FakeAuthenticator()
    enrol(client, phone)
    start = client.post("/me/app-lock/unlock/start", headers=headers()).json()["options"]
    other = {**headers(), "Origin": "http://localhost:3000"}
    assert client.post("/me/app-lock/unlock", headers=other, json={"credential": phone.get(start, "http://localhost:3000")}).status_code == 409


def test_no_more_than_five_locks_and_one_can_be_removed(env):
    client, _ = env
    devices = [FakeAuthenticator() for _ in range(app_lock.MAX_CREDENTIALS)]
    for d in devices:
        assert enrol(client, d).status_code == 200
    assert client.post("/me/app-lock/register/start", headers=headers()).status_code == 409
    gone = client.delete(f"/me/app-lock/{b64(devices[0].cred_id)}", headers=headers())
    assert gone.json()["removed"] is True and len(gone.json()["locks"]) == app_lock.MAX_CREDENTIALS - 1
    assert client.post("/me/app-lock/register/start", headers=headers()).status_code == 200
    assert client.delete(f"/me/app-lock/{b64(devices[0].cred_id)}", headers=headers()).json()["removed"] is False


def test_a_removed_lock_no_longer_unlocks(env):
    client, _ = env
    keep, drop = FakeAuthenticator(), FakeAuthenticator()
    enrol(client, keep)
    enrol(client, drop)
    client.delete(f"/me/app-lock/{b64(drop.cred_id)}", headers=headers())
    assert try_unlock(client, drop).status_code == 400


def test_a_row_the_server_did_not_sign_is_ignored(env):
    client, db = env
    db.table(doc_store.TABLE).insert({"user_id": A, "event_type": doc_store.EVENT_TYPE, "title": "webauthn_cred:forged", "source": "x",
                                       "data": {"kind": "webauthn_cred", "key": "forged", "version": 1, "sig": "bad",
                                                "payload": {"cred_id": "AAAA", "public_key": "AAAA", "sign_count": 0, "name": "forged"}}}).execute()
    assert client.get("/me/app-lock", headers=headers()).json()["locks"] == []
    assert client.post("/me/app-lock/unlock/start", headers=headers()).status_code == 404


def test_delete_my_data_forgets_the_locks(env):
    client, db = env
    enrol(client, FakeAuthenticator())
    doc_store.delete_everything(db, A)
    assert client.get("/me/app-lock", headers=headers()).json()["locks"] == []


def test_every_route_needs_a_signed_in_person(env):
    client, _ = env
    for method, path in (("get", "/me/app-lock"), ("post", "/me/app-lock/register/start"), ("post", "/me/app-lock/unlock/start")):
        assert getattr(client, method)(path, headers={"Origin": SITE}).status_code == 401
    assert client.post("/me/app-lock/unlock", headers={"Origin": SITE}, json={"credential": {}}).status_code == 401
    assert client.delete("/me/app-lock/abc", headers={"Origin": SITE}).status_code == 401


def test_names_are_short_and_plain(env):
    client, _ = env
    done = enrol(client, FakeAuthenticator(), name="  " + "x" * 70 + "  ")
    assert len(done.json()["locks"][0]["name"]) <= app_lock.NAME_MAX
    assert app_lock._clean_name("   ") == "This device"
