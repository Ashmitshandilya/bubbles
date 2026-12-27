from types import SimpleNamespace

from fastapi import FastAPI, HTTPException
from fastapi.testclient import TestClient

import data_rights
import doc_store
from tests.fake_db import FakeDB

H1, H2 = {"Authorization": "Bearer user-1"}, {"Authorization": "Bearer user-2"}


def make():
    db = FakeDB()

    def get_user(a):
        if not a:
            raise HTTPException(status_code=401, detail="Missing token")
        return SimpleNamespace(id=a.removeprefix("Bearer "))

    app = FastAPI()
    app.include_router(data_rights.build_router(get_user, db))
    return TestClient(app), db


def test_export_and_delete_are_owner_scoped_and_need_confirmation():
    c, db = make()
    doc_store.put(db, "user-1", "profile", "me", {"height_cm": 170})
    doc_store.put(db, "user-1", "food_log", "2026-03-01", {"entries": []})
    doc_store.put(db, "user-2", "profile", "me", {"height_cm": 150})
    out = c.get("/me/whole-health/export", headers=H1).json()
    assert out["count"] == 2 and out["kinds"] == {"profile": 1, "food_log": 1} and all("id" not in d for d in out["documents"])
    assert c.get("/me/whole-health/export").status_code == 401
    assert c.delete("/me/whole-health/data", headers=H1).status_code == 422
    assert doc_store.get(db, "user-1", "profile", "me")                      # nothing deleted without confirm
    assert c.delete("/me/whole-health/data?confirm=true", headers=H1).json()["deleted"] == 2
    assert doc_store.get(db, "user-1", "profile", "me") is None and doc_store.get(db, "user-2", "profile", "me")


def test_export_includes_only_my_community_posts_and_comments():
    c, db = make()
    db.tables["community_posts"] = [
        {"id": "p1", "author_id": "user-1", "alias": "Quiet Otter 4821", "display_mode": "anonymous", "topic": "sleep", "body": "my own post", "status": "visible", "created_at": "2026-10-01T10:00:00+00:00"},
        {"id": "p2", "author_id": "user-1", "alias": "x", "display_mode": "named", "topic": "mind", "body": "[deleted]", "status": "removed", "reason_code": "deleted", "created_at": "2026-10-02T10:00:00+00:00"},
        {"id": "p3", "author_id": "user-2", "alias": "Calm Heron 1234", "display_mode": "anonymous", "topic": "food", "body": "a stranger post", "status": "visible", "created_at": "2026-10-03T10:00:00+00:00"}]
    db.tables["community_comments"] = [
        {"id": "c1", "post_id": "p3", "author_id": "user-1", "alias": "Kind Fox 1111", "body": "my comment on theirs", "status": "held", "created_at": "2026-10-04T10:00:00+00:00"},
        {"id": "c2", "post_id": "p1", "author_id": "user-2", "alias": "Calm Heron 1234", "body": "their comment on mine", "status": "visible", "created_at": "2026-10-05T10:00:00+00:00"}]
    out = c.get("/me/whole-health/export", headers=H1).json()
    assert out["community_included"] is True
    assert out["community"] == {"posts": [{"topic": "sleep", "body": "my own post", "status": "visible", "created_at": "2026-10-01T10:00:00+00:00"}],
                                "comments": [{"body": "my comment on theirs", "status": "held", "created_at": "2026-10-04T10:00:00+00:00"}]}
    text = str(out["community"])
    assert "stranger" not in text and "their comment" not in text and "user-2" not in text and "Heron" not in text and "p3" not in text


def test_export_says_so_when_the_community_part_could_not_be_read_and_skips_tables_not_created_yet():
    c, db = make()
    db.failures["community_posts"] = RuntimeError('relation "community_posts" does not exist')
    assert c.get("/me/whole-health/export", headers=H1).json()["community"] == {"posts": [], "comments": []}
    db.failures["community_posts"] = RuntimeError("connection reset")
    out = c.get("/me/whole-health/export", headers=H1).json()
    assert out["community"] is None and out["community_included"] is False and out["status"] == "success"


def test_delete_all_is_a_503_not_a_success_when_the_community_wipe_still_fails(monkeypatch):
    import community_api
    c, db = make()
    doc_store.put(db, "user-1", "profile", "me", {"height_cm": 170})
    monkeypatch.setattr(community_api, "forget", lambda d, u: ({}, ["community_posts"]))
    res = c.delete("/me/whole-health/data?confirm=true", headers=H1)
    assert res.status_code == 503 and "community" in res.json()["detail"]
    assert doc_store.get(db, "user-1", "profile", "me") is None                       # the rest was deleted


def test_account_deletion_needs_confirmation_wipes_documents_and_removes_the_sign_in():
    c, db = make()
    doc_store.put(db, "user-1", "profile", "me", {"height_cm": 170})
    doc_store.put(db, "user-2", "profile", "me", {"height_cm": 150})
    assert c.delete("/me/account").status_code == 401
    assert c.delete("/me/account", headers=H1).status_code == 422
    assert db.auth.deleted == [] and doc_store.get(db, "user-1", "profile", "me")
    assert c.delete("/me/account?confirm=true", headers=H1).json() == {"status": "success", "deleted": True}
    assert db.auth.deleted == ["user-1"] and doc_store.get(db, "user-1", "profile", "me") is None
    assert doc_store.get(db, "user-2", "profile", "me")


def test_account_deletion_never_claims_success_when_the_sign_in_cannot_be_removed():
    c, db = make()
    def boom(_uid):
        raise RuntimeError("auth down")
    db.auth.admin.delete_user = boom
    r = c.delete("/me/account?confirm=true", headers=H1)
    assert r.status_code == 503 and "sign-in" in r.json()["detail"]


def test_export_carries_every_tracker_and_the_chats_owner_scoped():
    """Round 5: the download must hold the trackers (sleep, mood, symptoms, labs...) and the chats, not only the documents."""
    import health_logs
    c, db = make()
    db.tables["sleep_logs"] = [
        {"id": "s1", "user_id": "user-1", "sleep_date": "2026-12-20", "duration_minutes": 420, "sleep_quality": 4},
        {"id": "s2", "user_id": "user-2", "sleep_date": "2026-12-20", "duration_minutes": 300, "sleep_quality": 2}]
    db.tables["mood_logs"] = [{"id": "m1", "user_id": "user-1", "logged_at": "2020-01-01T08:00:00+00:00", "intensity": 5}]
    db.tables["chat_conversations"] = [{"id": "c1", "user_id": "user-1", "title": "Sleep", "created_at": "2026-12-01T00:00:00+00:00"},
                                       {"id": "c2", "user_id": "user-2", "title": "Theirs", "created_at": "2026-12-01T00:00:00+00:00"}]
    db.tables["chat_messages"] = [
        {"id": "x1", "user_id": "user-1", "conversation_id": "c1", "role": "user", "content": "my question", "created_at": "2026-12-01T00:00:01+00:00"},
        {"id": "x2", "user_id": "user-2", "conversation_id": "c2", "role": "user", "content": "a stranger's words", "created_at": "2026-12-01T00:00:01+00:00"}]
    out = c.get("/me/whole-health/export", headers=H1).json()
    assert set(out["trackers"]) == set(health_logs.DOMAINS)
    assert [e["id"] for e in out["trackers"]["sleep"]] == ["s1"]
    assert [e["id"] for e in out["trackers"]["mood"]] == ["m1"]          # years old: the download is not a 30-day window
    assert out["trackers_missing"] == [] and out["trackers_truncated"] == []
    assert out["chats_included"] is True and [m["content"] for m in out["chats"]["messages"]] == ["my question"]
    assert [conv["title"] for conv in out["chats"]["conversations"]] == ["Sleep"]
    assert "stranger" not in str(out) and "user-2" not in str(out) and "Theirs" not in str(out)
    assert out["count"] == 2 + 1   # two tracker entries and one message


def test_export_names_a_tracker_it_could_not_read_instead_of_leaving_it_out_silently():
    c, db = make()
    db.failures["sleep_logs"] = RuntimeError("connection reset")
    db.failures["chat_messages"] = RuntimeError("connection reset")
    out = c.get("/me/whole-health/export", headers=H1).json()
    assert out["status"] == "success" and "sleep" in out["trackers_missing"] and "sleep" not in out["trackers"]
    assert out["chats"] is None and out["chats_included"] is False
