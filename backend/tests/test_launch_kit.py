"""Phase N: invite links, the Android waitlist and the evidence pages. Pins each rule in launch_kit.py's docstring."""
from __future__ import annotations

import json
import re
import sys
from pathlib import Path

import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient

BACKEND = Path(__file__).resolve().parents[1]
ROOT = BACKEND.parent
for p in (str(BACKEND), str(BACKEND / "tests")):
    if p not in sys.path:
        sys.path.insert(0, p)

import launch_api  # noqa: E402
import launch_kit as kit  # noqa: E402
import learn_pages  # noqa: E402
from fake_db import FakeDB  # noqa: E402

A, B = "00000000-0000-0000-0000-00000000000a", "00000000-0000-0000-0000-00000000000b"


@pytest.fixture()
def db(monkeypatch):
    monkeypatch.setenv("BUBBLES_DOC_SIGNING_KEY", "launch-test-key")
    kit._cache.clear()
    d = FakeDB({"ta": A, "tb": B})
    d.table("profiles").insert({"id": A, "display_name": "Sushu Sharma"}).execute()
    return d


@pytest.fixture()
def client(db):
    class U:
        def __init__(self, i):
            self.id = i

    def get_user(authorization=None):
        token = (authorization or "").replace("Bearer ", "")
        if token not in ("ta", "tb"):
            from fastapi import HTTPException
            raise HTTPException(status_code=401, detail="Authentication required")
        return U({"ta": A, "tb": B}[token])

    launch_api._waitlist_limiter._hits.clear()
    launch_api._look_limiter._hits.clear()
    app = FastAPI()
    app.include_router(launch_api.build_router(get_user, db, lambda request: "1.2.3.4"))
    return TestClient(app)


H = lambda t: {"Authorization": f"Bearer {t}"}  # noqa: E731


# ---- invite links
def test_code_is_random_unambiguous_and_only_its_hash_is_stored(db):
    made = kit.make_invite(db, A, False, "Sushu")
    assert re.fullmatch(rf"[{kit.ALPHABET}]{{{kit.CODE_LENGTH}}}", made["code"])
    stored = json.dumps(db.tables[kit.INVITES])
    assert made["code"] not in stored and kit.sha(made["code"]) in stored
    assert kit.make_invite(db, B, False, None)["code"] != made["code"]


def test_the_page_shows_a_name_only_when_the_inviter_chose_it(db):
    quiet = kit.make_invite(db, A, False, "Sushu Sharma")["code"]
    assert kit.look_up(db, quiet) == {"valid": True, "name": None}
    named = kit.make_invite(db, A, True, "Sushu Sharma")["code"]
    assert kit.look_up(db, named) == {"valid": True, "name": "Sushu"}   # a first name only
    assert kit.look_up(db, quiet) == {"valid": False, "name": None}    # a new link stops the old one
    kit.set_show_name(db, A, False, "Sushu")
    assert kit.look_up(db, named)["name"] is None


def test_a_first_name_is_letters_only():
    assert kit.first_name_of("sushu@x.com/evil") == "sushuxcomevil"
    assert kit.first_name_of("<script>") == "script"
    assert kit.first_name_of("1234") is None and kit.first_name_of("") is None and kit.first_name_of(None) is None


def test_unknown_stopped_and_badly_formed_codes_answer_the_same(db):
    code = kit.make_invite(db, A, False, None)["code"]
    kit.stop_invite(db, A)
    for bad in (code, "x", "0" * 10, "", None, "a" * 11):
        assert kit.look_up(db, bad) == {"valid": False, "name": None}
    assert kit.redeem(db, B, code) == {"counted": False}


def test_a_join_counts_once_never_for_the_owner_and_the_inviter_sees_only_a_number(db):
    code = kit.make_invite(db, A, False, None)["code"]
    assert kit.redeem(db, A, code) == {"counted": False}          # your own link
    assert kit.redeem(db, B, code) == {"counted": True}
    assert kit.redeem(db, B, code) == {"counted": False}          # the same person twice
    mine = kit.my_invite(db, A)
    assert mine == {"available": True, "active": True, "shows_name": False, "joined": 1}
    rows = json.dumps(db.tables[kit.JOINS])
    assert B not in rows and "ta" not in rows and set(db.tables[kit.JOINS][0]) <= {"joiner_hash", "code_hash", "joined_on", "id", "created_at"}


def test_a_code_is_read_with_spaces_dashes_and_capitals(db):
    code = kit.make_invite(db, A, False, None)["code"]
    pretty = f"{code[:5].upper()} - {code[5:]}"
    assert kit.look_up(db, pretty)["valid"] is True


def test_delete_my_data_removes_links_counts_and_the_one_count_that_was_theirs(db):
    import doc_store
    code = kit.make_invite(db, A, False, None)["code"]
    kit.redeem(db, B, code)
    doc_store.delete_everything(db, B)
    assert kit.my_invite(db, A)["joined"] == 0
    doc_store.delete_everything(db, A)
    assert db.tables[kit.INVITES] == [] and db.tables[kit.JOINS] == []


def test_everything_returns_quietly_before_the_migration(db):
    db.failures = {t: RuntimeError("no table") for t in (kit.INVITES, kit.JOINS, kit.WAITLIST, kit.REVIEW)}
    assert kit.my_invite(db, A)["available"] is False
    assert kit.look_up(db, "abcdefghjk") == {"valid": False, "name": None}
    assert kit.redeem(db, A, "abcdefghjk") == {"counted": False}
    assert kit.join_waitlist(db, "a@b.in", kit.CONSENT_VERSION)["saved"] is False
    assert kit.reviewed_slugs(db) == []
    kit.forget_person(db, A)


# ---- waitlist
def test_waitlist_stores_one_row_per_address_and_gives_the_same_answer_twice(db):
    first = kit.join_waitlist(db, " Sushu@Example.COM ", kit.CONSENT_VERSION)
    second = kit.join_waitlist(db, "sushu@example.com", kit.CONSENT_VERSION)
    assert first == second == {"status": "success", "saved": True}
    assert len(db.tables[kit.WAITLIST]) == 1 and db.tables[kit.WAITLIST][0]["email"] == "sushu@example.com"
    assert set(db.tables[kit.WAITLIST][0]) <= {"email_hash", "email", "consent_version", "created_at", "id"}


@pytest.mark.parametrize("bad", ["", "no-at", "a@b", "a b@c.in", "a@@c.in", "a..b@c.in", "x" * 250 + "@c.in", None])
def test_waitlist_refuses_what_is_not_an_email(db, bad):
    with pytest.raises(ValueError):
        kit.join_waitlist(db, bad, kit.CONSENT_VERSION)


def test_waitlist_refuses_an_out_of_date_consent_text(db):
    with pytest.raises(ValueError, match="consent"):
        kit.join_waitlist(db, "a@b.in", "2020-01")


def test_removing_an_address_deletes_the_row(db):
    kit.join_waitlist(db, "a@b.in", kit.CONSENT_VERSION)
    kit.leave_waitlist(db, "A@b.in")
    assert db.tables[kit.WAITLIST] == []


def test_old_rows_are_deleted(db):
    db.table(kit.WAITLIST).insert({"email_hash": "h", "email": "old@b.in", "consent_version": "x", "created_at": "2024-01-01T00:00:00+00:00"}).execute()
    kit.join_waitlist(db, "new@b.in", kit.CONSENT_VERSION)
    assert [r["email"] for r in db.tables[kit.WAITLIST]] == ["new@b.in"]


PLAY = "https://play.google.com/store/apps/details?id=in.heybubbles.app"


def test_one_email_each_then_the_row_is_gone_and_a_failure_keeps_the_row(db):
    for e in ("a@b.in", "c@d.in", "e@f.in"):
        kit.join_waitlist(db, e, kit.CONSENT_VERSION)
    sent: list[tuple] = []

    def send(to, subject, body):
        sent.append((to, subject, body))
        return to != "c@d.in"

    result = kit.send_waitlist(db, PLAY, send)
    assert result == {"sent": 2, "failed": 1, "left": 1}
    assert [r["email"] for r in db.tables[kit.WAITLIST]] == ["c@d.in"]
    assert all(PLAY in body and "only email" in body and "deleted your address" in body for _t, _s, body in sent)
    assert kit.send_waitlist(db, PLAY, lambda *a: True)["left"] == 0


@pytest.mark.parametrize("url", ["", "http://play.google.com/store/apps/details?id=a.b", "https://evil.example/store/apps/details?id=a.b", "https://play.google.com/store/apps/details?id=a b"])
def test_send_refuses_anything_but_a_play_store_address(db, url):
    kit.join_waitlist(db, "a@b.in", kit.CONSENT_VERSION)
    with pytest.raises(ValueError):
        kit.send_waitlist(db, url, lambda *a: True)
    assert len(db.tables[kit.WAITLIST]) == 1


def test_consent_text_is_the_same_on_the_page_and_the_server():
    page = json.loads((ROOT / "frontend/app/android/waitlist.fixture.json").read_text(encoding="utf8"))
    assert page == {"version": kit.CONSENT_VERSION, "text": kit.CONSENT_TEXT}
    assert "—" not in kit.CONSENT_TEXT


# ---- the routes
def test_public_routes_need_no_sign_in_and_private_ones_do(client):
    assert client.get("/invite/abcdefghjk").json() == {"valid": False, "name": None}
    assert client.get("/learn/reviewed").json() == {"reviewed": []}
    for method, path in (("get", "/me/invite"), ("post", "/me/invite"), ("put", "/me/invite"), ("delete", "/me/invite"), ("post", "/me/invite/redeem")):
        assert getattr(client, method)(path, **({"json": {"show_name": False, "code": "x"}} if method in ("post", "put") else {})).status_code == 401


def test_route_flow(client):
    made = client.post("/me/invite", json={"show_name": True}, headers=H("ta")).json()
    assert client.get(f"/invite/{made['code']}").json() == {"valid": True, "name": "Sushu"}
    assert client.post("/me/invite/redeem", json={"code": made["code"]}, headers=H("tb")).json() == {"counted": True}
    assert client.get("/me/invite", headers=H("ta")).json()["joined"] == 1
    assert client.put("/me/invite", json={"show_name": False}, headers=H("ta")).json()["shows_name"] is False
    assert client.delete("/me/invite", headers=H("ta")).json()["active"] is False
    assert "code" not in client.get("/me/invite", headers=H("ta")).json()


def test_waitlist_routes_validate_and_limit(client):
    ok = {"email": "a@b.in", "consent": True, "consent_version": kit.CONSENT_VERSION}
    assert client.post("/waitlist/android", json=ok).json()["status"] == "success"
    assert client.post("/waitlist/android", json={**ok, "consent": False}).status_code == 422
    assert client.post("/waitlist/android", json={**ok, "email": "nope"}).status_code == 422
    assert client.post("/waitlist/android", json={**ok, "consent_version": "old"}).status_code == 409
    assert client.post("/waitlist/android/remove", json={"email": "a@b.in"}).json() == {"status": "success"}
    for _ in range(10):
        last = client.post("/waitlist/android", json=ok)
    assert last.status_code == 429


# ---- evidence pages
def test_learn_pages_match_between_backend_and_frontend():
    front = json.loads((ROOT / "frontend/app/learn/pages.json").read_text(encoding="utf8"))
    assert [(p["slug"], [s["url"] for s in p["sources"]]) for p in front] == [(p["slug"], p["urls"]) for p in learn_pages.pages()]
    assert 10 <= len(front) <= 15


def test_review_state_needs_every_source_in_the_store(db):
    slug = learn_pages.slugs()[0]
    assert learn_pages.can_review(db, slug) is False
    for u in next(p for p in learn_pages.pages() if p["slug"] == slug)["urls"]:
        db.table("rag_documents").insert({"source_url": u, "scope": "global", "title": "t"}).execute()
    assert learn_pages.can_review(db, slug) is True
    assert kit.mark_reviewed(db, slug, True, learn_pages.slugs()) == [slug]
    assert kit.mark_reviewed(db, slug, False, learn_pages.slugs()) == []
    with pytest.raises(ValueError):
        kit.mark_reviewed(db, "not-a-page", True, learn_pages.slugs())


def test_a_private_document_does_not_count_as_a_source(db):
    slug = learn_pages.slugs()[0]
    for u in next(p for p in learn_pages.pages() if p["slug"] == slug)["urls"]:
        db.table("rag_documents").insert({"source_url": u, "scope": "user", "title": "t"}).execute()
    assert learn_pages.can_review(db, slug) is False


def test_migration_locks_the_tables():
    sql = (ROOT / "supabase/migrations/20261209_bubbles_launch_kit.sql").read_text(encoding="utf8")
    for t in ("bubbles_invites", "bubbles_invite_joins", "bubbles_android_waitlist", "bubbles_learn_review"):
        assert f"alter table public.{t} enable row level security" in sql
        assert f"revoke all on table public.{t} from anon, authenticated" in sql
    assert "20261209_bubbles_launch_kit" in (BACKEND / "schema_status.py").read_text(encoding="utf8")
