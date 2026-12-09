"""What Bubbles remembers from one talk: read it, edit it, forget it (plan 7.7).

  GET    /me/talk/{conversation_id}        {note, paused, edited, need_hint, stage, mode, source}: the note with names restored, and the chip chosen for the talk
  PUT    /me/talk/{conversation_id}/note   {"text": "..."}: the person writes or corrects the note (names become labels before it is stored; a crisis or harm at home is answered first)
  DELETE /me/talk/{conversation_id}/note   forget it: the note is cleared and no new one is kept for this talk until the person writes one

The note lives in a signed document of the signed-in person (thread_note.py), so nothing here can read another person's talk.
"""
from __future__ import annotations

import re
from datetime import datetime, timezone
from typing import Any, Callable

from fastapi import APIRouter, Body, Header, HTTPException
from starlette.concurrency import run_in_threadpool

import name_privacy
import orbit
import thread_note

_ID = re.compile(r"^[A-Za-z0-9_-]{8,64}$")


def _conversation(conversation_id: str) -> str:
    if not _ID.match(conversation_id or ""):
        raise HTTPException(status_code=404, detail="That talk does not exist.")
    return conversation_id


def read(db: Any, uid: str, conversation_id: str) -> dict[str, Any]:
    state = thread_note.load(db, uid, conversation_id)
    return {"status": "success", **thread_note.shown(state, name_privacy.people_map(db, uid))}


def write(db: Any, uid: str, conversation_id: str, body: Any) -> dict[str, Any]:
    if not isinstance(body, dict):
        raise orbit._bad("Send a JSON object.")
    text = orbit._text(body.get("text"), "Your note", 600, required=True)
    blocked = orbit.screen(db, uid, text)
    if blocked:
        return blocked      # nothing is stored: a note about being unsafe at home is not kept where a model could read it
    people = name_privacy.people_map(db, uid)
    note = " ".join(name_privacy.mask(text, people).split())
    words = note.split()
    if len(words) > thread_note.MAX_WORDS:
        raise orbit._bad(f"Keep it to {thread_note.MAX_WORDS} words or fewer.")
    state = thread_note.load(db, uid, conversation_id)
    state.update({"note": note, "edited": True, "paused": False, "note_source": "edited", "updated": datetime.now(timezone.utc).isoformat(timespec="seconds")})
    thread_note.save(db, uid, conversation_id, state)
    return {"status": "success", **thread_note.shown(state, people)}


def forget(db: Any, uid: str, conversation_id: str) -> dict[str, Any]:
    state = thread_note.load(db, uid, conversation_id)
    state.pop("note", None)
    state.pop("note_source", None)
    state.update({"edited": False, "paused": True, "hard_talk": False, "cards": [], "follow": {"state": "off"}})
    thread_note.save(db, uid, conversation_id, state)
    return {"status": "success", **thread_note.shown(state, {})}


def build_router(get_user: Callable[[str | None], Any], db: Any) -> APIRouter:
    router = APIRouter()

    async def who(authorization: str | None) -> str:
        return str((await run_in_threadpool(get_user, authorization)).id)

    @router.get("/me/talk/{conversation_id}")
    async def talk_get(conversation_id: str, authorization: str | None = Header(default=None)):
        uid = await who(authorization)
        return await run_in_threadpool(read, db, uid, _conversation(conversation_id))

    @router.put("/me/talk/{conversation_id}/note")
    async def talk_note_put(conversation_id: str, payload: Any = Body(...), authorization: str | None = Header(default=None)):
        uid = await who(authorization)
        return await run_in_threadpool(write, db, uid, _conversation(conversation_id), payload)

    @router.delete("/me/talk/{conversation_id}/note")
    async def talk_note_delete(conversation_id: str, authorization: str | None = Header(default=None)):
        uid = await who(authorization)
        return await run_in_threadpool(forget, db, uid, _conversation(conversation_id))

    return router
