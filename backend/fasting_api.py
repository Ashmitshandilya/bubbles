"""Fasting: GET /me/fasting (your fasts, today, the next 60 days, the 2027 suggestions and the safety line) and PUT /me/fasting (replace your fasts).

Everything is the signed-in person's own. Nothing is sent to a model, and no fast is ever set for them.
"""
from __future__ import annotations

from datetime import datetime, timezone
from typing import Any, Callable

from fastapi import APIRouter, Header, HTTPException, Query
from pydantic import BaseModel, Field
from starlette.concurrency import run_in_threadpool

import fasting
import notifications as N
import wellness_common as W


class FastingBody(BaseModel):
    fasts: list[dict[str, Any]] = Field(max_length=fasting.MAX_FASTS)


def build_router(get_user: Callable[[str | None], Any], db: Any) -> APIRouter:
    router = APIRouter()

    async def uid_of(authorization: str | None) -> str:
        return str((await run_in_threadpool(get_user, authorization)).id)

    def today_for(uid: str, tz_offset_minutes: int | None):
        offset = W.tz_offset(tz_offset_minutes) if tz_offset_minutes is not None else N.load_settings(db, uid)["tz_offset_minutes"]
        return W.local_now(datetime.now(timezone.utc), offset).date()

    @router.get("/me/fasting")
    async def get_fasting(tz_offset_minutes: int | None = Query(default=None, ge=-840, le=840), authorization: str | None = Header(default=None)):
        uid = await uid_of(authorization)
        today = await run_in_threadpool(today_for, uid, tz_offset_minutes)
        return await run_in_threadpool(fasting.for_person, db, uid, today)

    @router.put("/me/fasting")
    async def put_fasting(body: FastingBody, tz_offset_minutes: int | None = Query(default=None, ge=-840, le=840), authorization: str | None = Header(default=None)):
        uid = await uid_of(authorization)
        try:
            await run_in_threadpool(fasting.save, db, uid, body.fasts)
        except W.InputError as exc:
            raise HTTPException(status_code=422, detail=str(exc))
        today = await run_in_threadpool(today_for, uid, tz_offset_minutes)
        return await run_in_threadpool(fasting.for_person, db, uid, today)

    return router
