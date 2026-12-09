"""Private challenges: consent first, invite codes single use and expiring, only done / not yet crosses between people, leaving deletes
marks, withdrawing ends everything, the fill-from-log check returns only a yes or no, and no route shows another person's values."""
from __future__ import annotations

import sys
from datetime import datetime, timedelta, timezone
from pathlib import Path

import pytest
from fastapi import FastAPI, HTTPException
from fastapi.testclient import TestClient

BACKEND = Path(__file__).resolve().parents[1]
for p in (str(BACKEND), str(BACKEND / "tests")):
    if p not in sys.path:
        sys.path.insert(0, p)

import challenges as C  # noqa: E402
import doc_store  # noqa: E402
from challenges_api import build_router  # noqa: E402
from db_access import register_db_error_handlers  # noqa: E402
from fake_db import FakeDB, grant_consent  # noqa: E402

A, B, D = "00000000-0000-0000-0000-00000000000a", "00000000-0000-0000-0000-00000000000b", "00000000-0000-0000-0000-00000000000d"
HA, HB, HD = {"Authorization": "Bearer ta"}, {"Authorization": "Bearer tb"}, {"Authorization": "Bearer td"}
TODAY = datetime.now(timezone.utc).date()
START = TODAY.isoformat()


@pytest.fixture()
def env():
    db = FakeDB({"ta": A, "tb": B, "td": D})
    app = FastAPI()
    register_db_error_handlers(app)

    def get_user(authorization):
        uid = db.auth.tokens.get((authorization or "").removeprefix("Bearer ").strip())
        if not uid:
            raise HTTPException(status_code=401, detail="Not authenticated")
        return type("U", (), {"id": uid})()

    app.include_router(build_router(get_user, db))
    for person in (A, B, D):
        grant_consent(db, person, "challenges")
    return TestClient(app, raise_server_exceptions=False), db


def start(client, h=HA, name="Water week", goal="water", your_name="Asha"):
    r = client.post("/challenges", json={"name": name, "goal": goal, "start": START, "your_name": your_name}, headers=h)
    assert r.status_code == 200, r.text
    return r.json()["challenge_id"]


def invite_code(client, cid, h=HA):
    r = client.post(f"/challenges/{cid}/invite", headers=h)
    assert r.status_code == 200, r.text
    return r.json()["code"]


def join(client, code, name="Ravi", h=HB):
    return client.post("/challenges/join", json={"code": code, "name": name}, headers=h)


def view(client, h=HA):
    body = client.get("/challenges", headers=h).json()
    return body, (body["challenges"][0] if body["challenges"] else None)


def test_nothing_happens_without_consent(env):
    client, db = env
    C_ = "00000000-0000-0000-0000-0000000000cc"
    db.auth.tokens["tc"] = C_
    r = client.post("/challenges", json={"name": "x", "goal": "water", "start": START, "your_name": "x"}, headers={"Authorization": "Bearer tc"})
    assert r.status_code == 403
    assert client.get("/challenges", headers={"Authorization": "Bearer tc"}).json()["consent"]["granted"] is False


def test_create_invite_join_and_see_only_done_or_not_yet(env):
    client, db = env
    cid = start(client)
    code = invite_code(client, cid)
    assert len(code) == 8 and set(code) <= set(C.CODE_ALPHABET)
    assert join(client, code).status_code == 200
    # each person ticks their own day
    assert client.post(f"/challenges/{cid}/mark", json={"date": START, "state": "done"}, headers=HA).json()["state"] == "done"
    assert client.post(f"/challenges/{cid}/mark", json={"date": START, "state": "not_yet"}, headers=HB).json()["state"] == "not_yet"
    body, host_view = view(client, HA)
    assert host_view["role"] == "host" and host_view["invite_open"] is False
    names = {m["name"]: m["marks"] for m in host_view["members"]}
    assert names == {"Asha": {START: "done"}, "Ravi": {START: "not_yet"}}
    _, member_view = view(client, HB)
    assert member_view["role"] == "member"
    assert {m["name"] for m in member_view["members"]} == {"Asha", "Ravi"}


def test_invite_is_single_use_and_names_are_the_chosen_ones(env):
    client, db = env
    cid = start(client)
    code = invite_code(client, cid)
    assert join(client, code, name="Ravi").status_code == 200
    again = join(client, code, name="Mallory", h=HD)
    assert again.status_code == 404
    assert join(client, "ZZZZZZZZ", name="Mallory", h=HD).status_code == 404
    _, host_view = view(client, HA)
    assert "Mallory" not in {m["name"] for m in host_view["members"]}


def test_expired_invite_is_refused(env):
    client, db = env
    cid = start(client)
    code = invite_code(client, cid)
    ch = doc_store.get(db, A, C.KIND, cid)
    ch["invite"]["expires_at"] = (datetime.now(timezone.utc) - timedelta(minutes=1)).isoformat()
    doc_store.put(db, A, C.KIND, cid, ch)
    assert join(client, code).status_code == 404


def test_only_own_marks_and_only_inside_the_week(env):
    client, db = env
    cid = start(client)
    code = invite_code(client, cid)
    join(client, code)
    outside = (TODAY + timedelta(days=C.CHALLENGE_DAYS + 2)).isoformat()
    assert client.post(f"/challenges/{cid}/mark", json={"date": outside, "state": "done"}, headers=HA).status_code == 422
    assert client.post(f"/challenges/{cid}/mark", json={"date": START, "state": "maybe"}, headers=HA).status_code == 422
    assert client.post(f"/challenges/{cid}/mark", json={"date": START, "state": "done"}, headers=HB).status_code == 200
    # the host's mark document holds only the host's own marks
    assert not (doc_store.get(db, A, C.MARKS_KIND, cid) or {}).get("marks")
    assert doc_store.get(db, B, C.MARKS_KIND, cid)["marks"] == {START: "done"}
    assert client.post(f"/challenges/{cid}/mark", json={"date": START, "state": "clear"}, headers=HB).status_code == 200
    assert doc_store.get(db, B, C.MARKS_KIND, cid)["marks"] == {}


def test_outsider_cannot_see_or_mark(env):
    client, db = env
    cid = start(client)
    assert client.post(f"/challenges/{cid}/mark", json={"date": START, "state": "done"}, headers=HD).status_code == 404
    _, outsider_view = view(client, HD)
    assert outsider_view is None or outsider_view.get("id") != cid


def test_fill_from_log_returns_only_a_yes_or_no_and_never_the_value(env):
    client, db = env
    cid = start(client)
    join(client, invite_code(client, cid))
    db.table("hydration_logs").insert({"user_id": B, "amount_ml": 1800, "logged_at": f"{START}T09:00:00+00:00"}).execute()
    r = client.post(f"/challenges/{cid}/fill", json={"date": START}, headers=HB)
    assert r.status_code == 200 and r.json() == {"status": "success", "met": True}
    assert "1800" not in r.text and "amount" not in r.text
    assert doc_store.get(db, B, C.MARKS_KIND, cid)["marks"] == {START: "done"}
    # the host has no log: nothing is ticked for them
    r2 = client.post(f"/challenges/{cid}/fill", json={"date": START}, headers=HA)
    assert r2.json() == {"status": "success", "met": False}
    assert not (doc_store.get(db, A, C.MARKS_KIND, cid) or {}).get("marks")


def test_member_view_has_no_values_from_any_log(env):
    client, db = env
    cid = start(client)
    join(client, invite_code(client, cid))
    db.table("hydration_logs").insert({"user_id": A, "amount_ml": 2222, "logged_at": f"{START}T09:00:00+00:00", "notes": "secret note"}).execute()
    client.post(f"/challenges/{cid}/fill", json={"date": START}, headers=HA)
    for h in (HA, HB):
        text = client.get("/challenges", headers=h).text
        assert "2222" not in text and "secret note" not in text and "amount" not in text


def test_member_leave_deletes_marks_and_place(env):
    client, db = env
    cid = start(client)
    join(client, invite_code(client, cid))
    client.post(f"/challenges/{cid}/mark", json={"date": START, "state": "done"}, headers=HB)
    assert client.post(f"/challenges/{cid}/leave", headers=HB).json()["ended"] is False
    assert doc_store.get(db, B, C.MARKS_KIND, cid) is None
    assert doc_store.get(db, B, C.WITH_KIND, cid) is None
    _, host_view = view(client, HA)
    assert [m["name"] for m in host_view["members"]] == ["Asha"]
    assert client.get("/challenges", headers=HB).json()["challenges"] == []


def test_host_leave_ends_it_for_everyone(env):
    client, db = env
    cid = start(client)
    join(client, invite_code(client, cid))
    assert client.post(f"/challenges/{cid}/leave", headers=HA).json()["ended"] is True
    assert client.get("/challenges", headers=HB).json()["challenges"] == []
    assert doc_store.get(db, B, C.WITH_KIND, cid) is None


def test_withdrawing_consent_ends_every_challenge(env):
    client, db = env
    cid = start(client)
    join(client, invite_code(client, cid))
    client.post(f"/challenges/{cid}/mark", json={"date": START, "state": "done"}, headers=HB)
    import consent
    consent.set_purpose(db, B, "challenges", False)
    C.stop_all(db, B)
    assert doc_store.get(db, B, C.MARKS_KIND, cid) is None
    _, host_view = view(client, HA)
    assert [m["name"] for m in host_view["members"]] == ["Asha"]


def test_roster_is_capped_at_five(env):
    client, db = env
    cid = start(client)
    ch = doc_store.get(db, A, C.KIND, cid)
    ch["members"] = [{"uid": f"u{i}", "name": f"P{i}", "since": "x"} for i in range(C.MAX_PEOPLE)]
    doc_store.put(db, A, C.KIND, cid, ch)
    r = client.post(f"/challenges/{cid}/invite", headers=HA)
    assert r.status_code == 422


def test_kind_line_never_shames(env):
    for line in C.KIND_LINES:
        assert "missed" not in line.lower() and "fail" not in line.lower() and "behind" not in line.lower()
        assert "—" not in line and "–" not in line
