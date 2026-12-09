"""The body clock: GET /me/body-clock (the answer, or the gap) and PUT /me/body-clock/prefs (which weekdays are free days).

Everything is the signed-in person's own: nothing here reads another person's logs, and nothing is sent to a model.
"""
from __future__ import annotations

from typing import Any, Callable

from fastapi import APIRouter, Header, HTTPException, Query
from pydantic import BaseModel, Field
from starlette.concurrency import run_in_threadpool

import body_clock
import wellness_common as W


class Prefs(BaseModel):
    off_weekdays: list[int] = Field(max_length=7)


def build_router(get_user: Callable[[str | None], Any], db: Any) -> APIRouter:
    router = APIRouter()

    async def uid_of(authorization: str | None) -> str:
        return str((await run_in_threadpool(get_user, authorization)).id)

    @router.get("/me/body-clock")
    async def get_body_clock(tz_offset_minutes: int | None = Query(default=None, ge=-840, le=840), authorization: str | None = Header(default=None)):
        uid = await uid_of(authorization)
        return await run_in_threadpool(body_clock.for_person, db, uid, tz_offset_minutes)

    @router.put("/me/body-clock/prefs")
    async def put_prefs(body: Prefs, tz_offset_minutes: int | None = Query(default=None, ge=-840, le=840), authorization: str | None = Header(default=None)):
        uid = await uid_of(authorization)
        try:
            await run_in_threadpool(body_clock.save_off, db, uid, body.off_weekdays)
        except W.InputError as exc:
            raise HTTPException(status_code=422, detail=str(exc))
        return await run_in_threadpool(body_clock.for_person, db, uid, tz_offset_minutes)

    return router
