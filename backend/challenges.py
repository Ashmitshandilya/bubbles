"""Private challenges with friends: a small, kind week of "done" marks with two to five people (Phase P).

Rules (plan section 8, Phase P):
* Opt-in: the ``challenges`` purpose (consent.py), off until the person says yes. Nothing is made, joined or ticked without it.
* Only one thing is shared between people: whether a day is "done" or "not yet" for a goal. Never a value, a log, a note or health data.
  The fill-from-log check reads the person's own logs and returns only ``met: true/false``.
* Names are the ones people choose for the challenge, never account names.
* No leaderboards, ranks or streaks shown against anyone. Missed days are not highlighted; a "not yet" is a quiet dot.
* Invite codes are random, stored only as a hash, single use and expire in 48 hours (the same pattern as partner_sharing).
* Anyone can leave at once: their marks and their place go with them. If the host leaves or withdraws consent, the challenge ends for all.

Storage (all signed documents in doc_store):
  ``challenge``         (host)   the challenge: name, goal, start day, roster, open invite hash
  ``challenge_with``    (member) a pointer from a member to the host's challenge (what they joined)
  ``challenge_marks``   (member) that member's marks for this challenge: {"YYYY-MM-DD": "done" | "not_yet"}
  ``challenge_invite``  (host)   the hashed invite code, pointing at the host and the challenge
"""
from __future__ import annotations

import hashlib
import re
import secrets
import uuid
from datetime import date, datetime, timedelta, timezone
from typing import Any

from fastapi import HTTPException

import consent
import doc_store
import health_logs

KIND, WITH_KIND, MARKS_KIND, INVITE_KIND = "challenge", "challenge_with", "challenge_marks", "challenge_invite"
CHALLENGE_DAYS = 7
MAX_PEOPLE = 5
NAME_MAX = 40
INVITE_HOURS = 48
CODE_ALPHABET = "ABCDEFGHJKMNPQRSTUVWXYZ23456789"          # no I, L, O, 0, 1: easy to read out loud
CODE_RX = re.compile(r"[A-Z2-9]{8}")
STATES = ("done", "not_yet")

#: goal id -> (label, what the person ticks, the rule used when filling from their own log)
GOALS: dict[str, dict[str, Any]] = {
    "water": {"label": "Drink enough water", "domain": "hydration", "min_ml": 1500},
    "walk": {"label": "Take a walk", "domain": "activity", "min_minutes": 10, "type_contains": "walk"},
    "sleep": {"label": "Get a good night's sleep", "domain": "sleep", "min_hours": 7},
}
#: one fixed kind line, chosen by the day in the week; never about a single person's numbers
KIND_LINES = (
    "Every tick is your own call. Nobody is keeping score.",
    "A small step counts. Tick it when it feels right.",
    "Rest counts too. A quiet day is part of the week.",
)
NAME_RX = re.compile(r"[^\w .'-]")
_attempts: dict[str, list[float]] = {}                      # wrong invite codes per person (in memory; one process)


def _bad(msg: str, code: int = 422) -> HTTPException:
    return HTTPException(status_code=code, detail=msg)


def _need_consent(db: Any, uid: str) -> None:
    if not consent.is_granted(db, uid, "challenges"):
        raise _bad("Turn on challenges with friends in Privacy choices first.", 403)


def _hash(code: str) -> str:
    return hashlib.sha256(code.encode("utf-8")).hexdigest()[:40]


def _now() -> datetime:
    return datetime.now(timezone.utc)


def _clean_name(raw: Any, label: str = "Name") -> str:
    name = NAME_RX.sub("", str(raw or "")).strip()[:NAME_MAX].strip()
    if len(name) < 1:
        raise _bad(f"{label}: use a name of 1 to {NAME_MAX} letters.")
    return name


def _goal(raw: Any) -> str:
    if raw not in GOALS:
        raise _bad("Pick one of the goals: " + ", ".join(GOALS) + ".")
    return str(raw)


def _window(start: str) -> list[str]:
    first = date.fromisoformat(start)
    return [(first + timedelta(days=i)).isoformat() for i in range(CHALLENGE_DAYS)]


def _day(raw: Any) -> str:
    try:
        return date.fromisoformat(str(raw)[:10]).isoformat()
    except ValueError:
        raise _bad("Use a date like 2026-12-09.")


def _norm_code(raw: Any) -> str:
    return re.sub(r"[^A-Z2-9]", "", str(raw or "").upper())


def _host_challenge(db: Any, host: str, cid: str) -> dict | None:
    """The host's challenge document, read only as the host's own (the signature is checked by doc_store)."""
    return doc_store.get(db, host, KIND, cid)


def _pointer(db: Any, uid: str, cid: str) -> dict | None:
    """A person's place in a challenge: their own host or their own membership pointer. Nothing else gives access."""
    own = _host_challenge(db, uid, cid)
    if own:
        return {"role": "host", "host": uid, "cid": cid, "challenge": own}
    with_ = doc_store.get(db, uid, WITH_KIND, cid)
    if not with_ or not with_.get("host"):
        return None
    host_row = _host_challenge(db, str(with_["host"]), cid)
    if not host_row or not any(m.get("uid") == uid for m in host_row.get("members", [])):
        return None                                            # left, removed or challenge ended: no access
    return {"role": "member", "host": str(with_["host"]), "cid": cid, "challenge": host_row}


def _marks(db: Any, uid: str, cid: str) -> dict[str, str]:
    payload = doc_store.get(db, uid, MARKS_KIND, cid) or {}
    raw = payload.get("marks") if isinstance(payload.get("marks"), dict) else {}
    return {k: v for k, v in raw.items() if v in STATES}


def _kind_line(day_index: int) -> str:
    return KIND_LINES[day_index % len(KIND_LINES)]


def _view(db: Any, uid: str, ref: dict, today: date) -> dict:
    ch = ref["challenge"]
    days = _window(ch["start"])
    members = []
    for m in ch.get("members", []):
        mid = str(m["uid"])
        marks = _marks(db, mid, ch["id"])
        members.append({"name": m.get("name") or "Friend", "is_you": mid == uid,
                        "marks": {d: marks[d] for d in days if d in marks}})
    today_iso = today.isoformat()
    index = days.index(today_iso) if today_iso in days else 0
    return {"id": ch["id"], "name": ch["name"], "goal": ch["goal"], "goal_label": GOALS[ch["goal"]]["label"], "start": ch["start"],
            "days": days, "role": ref["role"], "people_limit": MAX_PEOPLE, "members": members,
            "invite_open": bool(ch.get("invite")) and _future(ch["invite"].get("expires_at")),
            "kind_line": _kind_line(index), "ends_on": days[-1]}


def _future(raw: Any) -> bool:
    try:
        return datetime.fromisoformat(str(raw)) > _now()
    except (TypeError, ValueError):
        return False


def _ids_for(db: Any, uid: str) -> list[str]:
    ids = [str(d["key"]) for d in doc_store.list_docs(db, uid, KIND, limit=20) if d.get("key")]
    ids += [str(d["key"]) for d in doc_store.list_docs(db, uid, WITH_KIND, limit=20) if d.get("key")]
    return list(dict.fromkeys(ids))


def overview(db: Any, uid: str, today: date | None = None) -> dict:
    """GET /challenges: whether the purpose is on, and the challenges this person hosts or has joined."""
    today = today or _now().date()
    granted = consent.is_granted(db, uid, "challenges")
    items = []
    if granted:
        for cid in _ids_for(db, uid):
            ref = _pointer(db, uid, cid)
            if ref:
                items.append(_view(db, uid, ref, today))
    return {"status": "success", "consent": {"id": "challenges", "granted": granted, "text_hash": consent.text_hash("challenges")}, "goals": [{"id": k, "label": v["label"]} for k, v in GOALS.items()],
            "challenges": items, "max_people": MAX_PEOPLE, "days": CHALLENGE_DAYS}


def create(db: Any, uid: str, body: dict) -> dict:
    _need_consent(db, uid)
    name = _clean_name(body.get("name"), "Challenge name")
    goal = _goal(body.get("goal"))
    start = _day(body.get("start") or _now().date().isoformat())
    host_name = _clean_name(body.get("your_name"), "Your name")
    cid = uuid.uuid4().hex[:12]
    row = {"id": cid, "name": name, "goal": goal, "start": start, "members": [{"uid": uid, "name": host_name, "since": _now().isoformat()}], "invite": None}
    doc_store.put(db, uid, KIND, cid, row)
    return {"status": "success", "challenge_id": cid}


def invite(db: Any, uid: str, cid: str) -> dict:
    _need_consent(db, uid)
    ch = _host_challenge(db, uid, cid)
    if not ch:
        raise _bad("Only the person who started this challenge can invite people.", 404)
    if len(ch.get("members", [])) >= MAX_PEOPLE:
        raise _bad(f"This challenge has {MAX_PEOPLE} people already.")
    code = "".join(secrets.choice(CODE_ALPHABET) for _ in range(8))
    h = _hash(code)
    if ch.get("invite"):
        doc_store.delete(db, uid, INVITE_KIND, ch["invite"]["hash"])
    expires = (_now() + timedelta(hours=INVITE_HOURS)).isoformat()
    doc_store.put(db, uid, INVITE_KIND, h, {"uid": uid, "challenge": cid})
    ch["invite"] = {"hash": h, "expires_at": expires}
    doc_store.put(db, uid, KIND, cid, ch)
    return {"status": "success", "code": code, "expires_at": expires}


def _fail(uid: str) -> HTTPException:
    _attempts.setdefault(uid, []).append(_now().timestamp())
    return _bad("That code is not valid or has expired. Ask for a new one.", 404)


def join(db: Any, uid: str, body: dict) -> dict:
    _need_consent(db, uid)
    recent = [t for t in _attempts.get(uid, []) if t > _now().timestamp() - 3600]
    _attempts[uid] = recent
    if len(recent) >= 10:
        raise _bad("Too many tries. Wait an hour and try again.", 429)
    code = _norm_code(body.get("code"))
    name = _clean_name(body.get("name"), "Your name")
    if not CODE_RX.fullmatch(code):
        raise _fail(uid)
    h = _hash(code)
    rows = _invite_payload(db, h)
    if not rows:
        raise _fail(uid)
    host, cid = rows["uid"], rows["challenge"]
    ch = _host_challenge(db, host, cid)
    if not ch or not ch.get("invite") or ch["invite"].get("hash") != h or not _future(ch["invite"].get("expires_at")):
        raise _fail(uid)
    if host == uid:
        raise _bad("This is your own code. Give it to a friend.")
    if any(m.get("uid") == uid for m in ch.get("members", [])):
        raise _bad("You are already in this challenge.")
    if len(ch.get("members", [])) >= MAX_PEOPLE:
        raise _bad(f"This challenge has {MAX_PEOPLE} people already.")
    doc_store.delete(db, host, INVITE_KIND, h)                      # single use
    ch["invite"] = None
    ch["members"] = [*ch.get("members", []), {"uid": uid, "name": name, "since": _now().isoformat()}]
    doc_store.put(db, uid, WITH_KIND, cid, {"host": host, "since": _now().isoformat()})
    try:
        doc_store.put(db, host, KIND, cid, ch)
    except Exception:
        doc_store.delete(db, uid, WITH_KIND, cid)
        raise
    return {"status": "success", "challenge_id": cid}


def _invite_payload(db: Any, h: str) -> dict | None:
    """Find a hashed invite by its hash alone (the code is the secret). Only a row this server signed for its owner counts."""
    rows = (db.table(doc_store.TABLE).select("*").eq("event_type", doc_store.EVENT_TYPE).eq("title", f"{INVITE_KIND}:{h}").limit(1).execute().data or [])
    row = rows[0] if rows else None
    payload = ((row.get("data") or {}).get("payload") or {}) if row else {}
    owner = payload.get("uid")
    if not row or not doc_store.row_is_valid(row) or not owner or str(row.get("user_id")) != str(owner):
        return None
    return payload


def mark(db: Any, uid: str, cid: str, body: dict, today: date | None = None) -> dict:
    """Tick a day done or not yet, or clear it. Only the person's own marks, and only on a day in the challenge's week."""
    _need_consent(db, uid)
    ref = _pointer(db, uid, cid)
    if not ref:
        raise _bad("That challenge is not open to you.", 404)
    day = _day(body.get("date"))
    if day not in _window(ref["challenge"]["start"]):
        raise _bad("That day is not in this challenge's week.")
    state = body.get("state")
    if state not in (*STATES, "clear"):
        raise _bad("Use done, not_yet or clear.")
    marks = _marks(db, uid, cid)
    if state == "clear":
        marks.pop(day, None)
    else:
        marks[day] = state
    doc_store.put(db, uid, MARKS_KIND, cid, {"marks": marks})
    return {"status": "success", "date": day, "state": marks.get(day)}


def _met(db: Any, uid: str, goal: str, day: str) -> bool:
    """Whether the person's own log for that day meets the goal. Reads the log; returns only the yes or no."""
    rule = GOALS[goal]
    domain = health_logs.DOMAINS[rule["domain"]]
    entries = health_logs.list_domain(db, rule["domain"], domain, uid, CHALLENGE_DAYS + 7).get("entries", [])
    on_day = [e for e in entries if str(e.get("date") or "")[:10] == day]
    if goal == "water":
        return sum(float(e.get("volume") or 0) for e in on_day) >= rule["min_ml"]
    if goal == "walk":
        return any(rule["type_contains"] in str(e.get("type") or "").lower() and float(e.get("duration") or 0) >= rule["min_minutes"] for e in on_day)
    return any(float(e.get("duration") or 0) >= rule["min_hours"] for e in on_day)


def fill(db: Any, uid: str, cid: str, body: dict) -> dict:
    """Tap "from my log": if the person's own log meets the goal for the day, tick it done. Returns only whether it did."""
    _need_consent(db, uid)
    ref = _pointer(db, uid, cid)
    if not ref:
        raise _bad("That challenge is not open to you.", 404)
    day = _day(body.get("date"))
    if day not in _window(ref["challenge"]["start"]):
        raise _bad("That day is not in this challenge's week.")
    met = _met(db, uid, ref["challenge"]["goal"], day)
    if met:
        marks = _marks(db, uid, cid)
        marks[day] = "done"
        doc_store.put(db, uid, MARKS_KIND, cid, {"marks": marks})
    return {"status": "success", "met": met}


def leave(db: Any, uid: str, cid: str) -> dict:
    """Anyone can leave at once. Their marks go. If the host leaves, the challenge ends for everyone."""
    ref = _pointer(db, uid, cid)
    if not ref:
        raise _bad("That challenge is not open to you.", 404)
    if ref["role"] == "host":
        _end(db, uid, cid, ref["challenge"])
        return {"status": "success", "ended": True}
    ch = ref["challenge"]
    host = ref["host"]
    ch["members"] = [m for m in ch.get("members", []) if m.get("uid") != uid]
    doc_store.put(db, host, KIND, cid, ch)
    doc_store.delete(db, uid, MARKS_KIND, cid)
    doc_store.delete(db, uid, WITH_KIND, cid)
    return {"status": "success", "ended": False}


def _end(db: Any, host: str, cid: str, ch: dict) -> None:
    """Delete the challenge: the host's document and invite, every member's pointer and marks."""
    for m in ch.get("members", []):
        mid = str(m["uid"])
        if mid != host:
            doc_store.delete(db, mid, MARKS_KIND, cid)
            doc_store.delete(db, mid, WITH_KIND, cid)
    if ch.get("invite"):
        doc_store.delete(db, host, INVITE_KIND, ch["invite"]["hash"])
    doc_store.delete(db, host, MARKS_KIND, cid)
    doc_store.delete(db, host, KIND, cid)


def stop_all(db: Any, uid: str) -> dict:
    """Withdrawing ``challenges`` ends everything the person started and leaves everything they joined."""
    for cid in _ids_for(db, uid):
        ref = _pointer(db, uid, cid)
        if ref:
            leave(db, uid, cid)
    return {"status": "success"}
