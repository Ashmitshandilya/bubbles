"""Owner-scoped JSON documents for the Whole-Health OS features, with no schema change.

Profiles, plans, food logs, cycle days, schedules and notifications are stored as rows of the existing
``health_events`` ledger: ``event_type = "bubbles_doc"``, ``title = "<kind>:<key>"`` and
``data = {"kind", "key", "payload", "version"}``. They are invisible to the analytics readers (those read
``extracted_health_events``), so large per-day logs can never crowd out a user's real health events.
``docs/proposals/whole-health-os-schema.sql`` describes proper tables; moving to them later only changes this file.

Every function takes the Supabase-like ``db`` and the authenticated ``uid`` and never reads another user's rows.
"""
from __future__ import annotations

import contextvars
import copy
import hashlib
import hmac
import json
import os
from concurrent.futures import Future
from contextlib import contextmanager
from datetime import datetime, timezone
from typing import Any, Callable

from fastapi import HTTPException

TABLE = "health_events"
EVENT_TYPE = "bubbles_doc"
SOURCE = "bubbles_feature"
MAX_PAYLOAD_BYTES = 200_000
MAX_KEY = 120
LIST_LIMIT = 500


def _signing_key() -> bytes:
    """Server-only secret used to sign documents. Rows a browser could have written through the database API are never trusted."""
    key = os.environ.get("BUBBLES_DOC_SIGNING_KEY") or os.environ.get("SUPABASE_SECRET_KEY")
    if not key:
        if os.environ.get("RENDER"):
            raise RuntimeError("No signing key is configured for signed documents")  # never fall back to a published value on the live server
        key = "bubbles-dev-only-signing-key"  # local development and tests only
    return key.encode("utf-8")


def _sig(uid: str, kind: str, key: str, version: int, payload: Any) -> str:
    body = json.dumps([str(uid), kind, str(key), int(version), payload], sort_keys=True, default=str, separators=(",", ":"))
    return hmac.new(_signing_key(), body.encode("utf-8"), hashlib.sha256).hexdigest()


def _scrub(value: Any, depth: int = 0) -> Any:
    """Remove NUL and lone surrogates (valid JSON, rejected by Postgres) from every string, recursively."""
    if depth > 30:
        raise HTTPException(status_code=422, detail="document is nested too deeply")
    if isinstance(value, str):
        return value.replace(chr(0), "").encode("utf-8", "ignore").decode("utf-8")
    if isinstance(value, dict):
        return {_scrub(str(k), depth + 1): _scrub(v, depth + 1) for k, v in value.items()}
    if isinstance(value, (list, tuple)):
        return [_scrub(v, depth + 1) for v in value]
    return value


def row_is_valid(row: dict) -> bool:
    """True only for a document this server signed for this row's owner (blocks forged or foreign rows)."""
    data = row.get("data") if isinstance(row.get("data"), dict) else {}
    sig = data.get("sig")
    if row.get("event_type") != EVENT_TYPE or not isinstance(sig, str) or not row.get("user_id"):
        return False
    try:
        expected = _sig(str(row["user_id"]), str(data.get("kind")), str(data.get("key")), int(data.get("version", 1)), data.get("payload"))
    except (TypeError, ValueError):
        return False
    return hmac.compare_digest(sig, expected)


def _check(kind: str, key: str, payload: Any = None) -> str:
    if not kind or not kind.replace("_", "").isalnum() or len(kind) > 40:
        raise ValueError("bad document kind")
    key = str(key)
    if not key or len(key) > MAX_KEY or ":" in kind:
        raise HTTPException(status_code=422, detail="document key is invalid")
    if payload is not None:
        try:
            size = len(json.dumps(payload, default=str))
        except (TypeError, ValueError, RecursionError):
            raise HTTPException(status_code=422, detail="document is not valid JSON")
        if size > MAX_PAYLOAD_BYTES:
            raise HTTPException(status_code=413, detail="document is too large")
    return f"{kind}:{key}"


def _unpack(row: dict) -> dict:
    data = row.get("data") if isinstance(row.get("data"), dict) else {}
    return {"id": row.get("id"), "kind": data.get("kind"), "key": data.get("key"), "payload": data.get("payload") or {},
            "version": data.get("version", 1), "created_at": row.get("created_at"), "updated_at": row.get("updated_at") or row.get("created_at"),
            "valid": row_is_valid(row)}


# One request can want the same document for several of its parts (Today asked for the profile and the partner link four times each).
_MEMO: contextvars.ContextVar[dict | None] = contextvars.ContextVar("doc_memo", default=None)


@contextmanager
def remember_reads():
    """Inside this block a repeated read is answered from the first one. Any save or delete forgets everything read so far."""
    token = _MEMO.set({})
    try:
        yield
    finally:
        _MEMO.reset(token)


def _read(db: Any, uid: str, what: tuple, query: Callable[[], Any]) -> list[dict]:
    """The rows of one read, asked once per request however many threads want them at the same moment."""
    memo = _MEMO.get()
    if memo is None:
        return query().execute().data or []
    fresh: Future = Future()
    flight = memo.setdefault((id(db), uid, *what), fresh)
    if flight is fresh:
        try:
            fresh.set_result(query().execute().data or [])
        except BaseException as error:
            memo.pop((id(db), uid, *what), None)
            fresh.set_exception(error)
    return copy.deepcopy(flight.result())


def _changed() -> None:
    memo = _MEMO.get()
    if memo is not None:
        memo.clear()


def _query(db: Any, uid: str, title: str):
    return db.table(TABLE).select("*").eq("user_id", uid).eq("event_type", EVENT_TYPE).eq("title", title).order("created_at", desc=True).limit(1)


def _find(db: Any, uid: str, title: str) -> dict | None:
    """The stored row as it is now (saves and deletes use this: they never act on a remembered one)."""
    rows = _query(db, uid, title).execute().data or []
    return rows[0] if rows else None


def _remembered(db: Any, uid: str, title: str) -> dict | None:
    rows = _read(db, uid, ("one", title), lambda: _query(db, uid, title))
    return rows[0] if rows else None


def get(db: Any, uid: str, kind: str, key: str) -> dict | None:
    """The document's payload (a dict) or None."""
    found = _remembered(db, uid, _check(kind, key))
    return _unpack(found)["payload"] if found and row_is_valid(found) else None


def get_doc(db: Any, uid: str, kind: str, key: str) -> dict | None:
    found = _remembered(db, uid, _check(kind, key))
    return _unpack(found) if found and row_is_valid(found) else None


def put(db: Any, uid: str, kind: str, key: str, payload: dict, *, when: str | None = None) -> dict:
    """Create or replace one document (history is not kept; plans keep their own version lists). Returns the stored doc."""
    payload = _scrub(payload)
    title = _check(kind, key, payload)
    existing = _find(db, uid, title)
    now = datetime.now(timezone.utc).isoformat()
    if existing:
        version = int((existing.get("data") or {}).get("version", 1)) + 1
        data = {"kind": kind, "key": str(key), "payload": payload, "version": version, "sig": _sig(uid, kind, str(key), version, payload)}
        db.table(TABLE).update({"data": data, "updated_at": now}).eq("id", existing["id"]).eq("user_id", uid).execute()
        _changed()
        return {**_unpack({**existing, "data": data}), "updated_at": now}
    data = {"kind": kind, "key": str(key), "payload": payload, "version": 1, "sig": _sig(uid, kind, str(key), 1, payload)}
    row = {"user_id": uid, "event_type": EVENT_TYPE, "event_date": when or now, "title": title, "source": SOURCE, "user_confirmed": True, "data": data}
    saved = db.table(TABLE).insert(row).select("*").execute()
    _changed()
    if not saved.data:
        raise HTTPException(status_code=500, detail="Unable to save")
    return _unpack(saved.data[0])


def list_docs(db: Any, uid: str, kind: str, limit: int = 200, newest_first: bool = True) -> list[dict]:
    _check(kind, "x")
    most = max(1, min(limit, LIST_LIMIT))
    rows = _read(db, uid, ("list", kind, most, newest_first), lambda: db.table(TABLE).select("*").eq("user_id", uid)
                 .eq("event_type", EVENT_TYPE).eq("data->>kind", kind).order("event_date", desc=newest_first).limit(most))
    return [d for d in (_unpack(r) for r in rows if isinstance(r, dict)) if d["valid"]]


def delete(db: Any, uid: str, kind: str, key: str) -> bool:
    """Remove every row stored for this document (duplicates from concurrent writes included)."""
    title = _check(kind, key)
    found = _find(db, uid, title)
    if not found:
        return False
    db.table(TABLE).delete().eq("user_id", uid).eq("event_type", EVENT_TYPE).eq("title", title).execute()
    _changed()
    return True


SAFETY_HOLD_KINDS = ("safety_pause", "eating_screen")   # kept by "delete all": they only ever make Bubbles MORE careful
TRAIL_KINDS = ("consent_event",)                         # always kept: the minimised record of what a person agreed to (consent.py)
DELETE_CHUNK = 100


def get_many(db: Any, uid: str, kind: str, keys: list[str]) -> dict[str, dict]:
    """Several documents of one kind in ONE read: {key: payload}. Missing, unsigned and foreign rows are left out."""
    wanted = {str(k): _check(kind, k) for k in dict.fromkeys(keys)}
    if not wanted:
        return {}
    rows = (db.table(TABLE).select("*").eq("user_id", uid).eq("event_type", EVENT_TYPE).in_("title", list(wanted.values()))
            .order("created_at", desc=True).limit(len(wanted) * 3).execute().data or [])
    by_title: dict[str, dict] = {}
    for row in rows:
        if row.get("title") not in by_title and row_is_valid(row):   # newest valid row wins, like get()
            by_title[row["title"]] = _unpack(row)["payload"]
    return {key: by_title[title] for key, title in wanted.items() if title in by_title}


def get_pairs(db: Any, uid: str, pairs: list[tuple[str, str]]) -> dict[tuple[str, str], dict]:
    """Documents of DIFFERENT kinds in ONE read: {(kind, key): payload}. Same rules as get_many (missing, unsigned and foreign rows are left out)."""
    wanted = {(str(k), str(key)): _check(k, key) for k, key in dict.fromkeys(pairs)}
    if not wanted:
        return {}
    rows = (db.table(TABLE).select("*").eq("user_id", uid).eq("event_type", EVENT_TYPE).in_("title", list(wanted.values()))
            .order("created_at", desc=True).limit(len(wanted) * 3).execute().data or [])
    by_title: dict[str, dict] = {}
    for row in rows:
        if row.get("title") not in by_title and row_is_valid(row):
            by_title[row["title"]] = _unpack(row)["payload"]
    return {pair: by_title[title] for pair, title in wanted.items() if title in by_title}


class IncompleteDelete(RuntimeError):
    """Everything else was removed, but some community tables could not be emptied even after one retry. Holds table names only."""

    def __init__(self, removed: int, failed: list[str]):
        super().__init__("delete incomplete")
        self.removed, self.failed = removed, failed


def _forget_community(db: Any, uid: str) -> list[str]:
    """Empty the person's community tables, retrying once. Returns the tables still failing ([] = done or not created yet)."""
    failed: list[str] = []
    for attempt in (1, 2):
        try:
            import community_api
            failed = community_api.forget(db, uid)[1]   # posts, comments, reactions, reports and blocks
        except Exception:  # noqa: BLE001
            failed = ["community"]
        if not failed:
            break
        try:
            from logging_util import logger
            logger.warning(component="DOC_STORE", operation="delete_everything", message=f"community delete failed ({', '.join(failed)}), attempt {attempt}",
                           fallback_action="retry" if attempt == 1 else "reported")   # table names only, never a user id
        except Exception:  # noqa: BLE001
            pass
    return failed


def delete_everything(db: Any, uid: str, keep: tuple[str, ...] = SAFETY_HOLD_KINDS) -> int:
    """Remove every Whole-Health OS document for the user except the safety holds in ``keep`` and the consent trail. Returns how many
    were removed. Rows go in chunked deletes (one request per DELETE_CHUNK rows, not one per row). The community tables are wiped too; if
    they still fail after one retry everything else is deleted and then IncompleteDelete is raised, so success is never claimed."""
    import consent   # the remembered answer must not outlive the deleted document, even if a delete fails
    keep = tuple(keep) + TRAIL_KINDS
    try:
        failed = _forget_community(db, uid)
        import launch_kit
        launch_kit.forget_person(db, uid)   # the person's invite links, what was counted on them, and the one count that was theirs
        consent.on_data_deleted(db, uid)   # withdraws what was granted and unlinks the ledger rows from the person
        rows = (db.table(TABLE).select("id,title").eq("user_id", uid).eq("event_type", EVENT_TYPE).limit(20000).execute().data or [])
        ids = [r["id"] for r in rows if str(r.get("title") or "").split(":", 1)[0] not in keep]
        for i in range(0, len(ids), DELETE_CHUNK):
            db.table(TABLE).delete().eq("user_id", uid).eq("event_type", EVENT_TYPE).in_("id", ids[i:i + DELETE_CHUNK]).execute()
        if failed:
            raise IncompleteDelete(len(ids), failed)
        return len(ids)
    finally:
        consent.forget(uid)
