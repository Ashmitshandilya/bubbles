"""The app lock: ``app.include_router(app_lock_api.build_router(get_user, db))``. Rules and limits are in app_lock.py.

GET    /me/app-lock                  the device locks this person has set up (a name and two dates each, no keys)
POST   /me/app-lock/register/start   WebAuthn creation options for this device (a platform authenticator that checks the person)
POST   /me/app-lock/register         {"credential": <the browser's answer>, "name": "This phone"}: checks it and keeps the public key
POST   /me/app-lock/unlock/start     WebAuthn request options with a one-time challenge
POST   /me/app-lock/unlock           {"credential": <the browser's answer>}: checks the signature; 5 wrong tries in 10 minutes pause it (429)
DELETE /me/app-lock/{id}             forget one device lock

Only the signed-in person's own documents are read or written. Nothing here stores or returns a fingerprint, a face or a PIN.
"""
from __future__ import annotations

from typing import Any, Callable

from fastapi import APIRouter, Header, Request
from pydantic import BaseModel, Field
from starlette.concurrency import run_in_threadpool

import app_lock


class RegisterBody(BaseModel):
    credential: dict[str, Any]
    name: str | None = Field(default=None, max_length=80)


class UnlockBody(BaseModel):
    credential: dict[str, Any]


def build_router(get_user: Callable[[str | None], Any], db: Any) -> APIRouter:
    router = APIRouter()

    async def uid_of(authorization: str | None) -> str:
        return str((await run_in_threadpool(get_user, authorization)).id)

    @router.get("/me/app-lock")
    async def locks(authorization: str | None = Header(default=None)):
        return await run_in_threadpool(app_lock.listing, db, await uid_of(authorization))

    @router.post("/me/app-lock/register/start")
    async def register_start(request: Request, authorization: str | None = Header(default=None)):
        uid = await uid_of(authorization)
        return await run_in_threadpool(app_lock.registration_options, db, uid, request.headers.get("origin"))

    @router.post("/me/app-lock/register")
    async def register(body: RegisterBody, request: Request, authorization: str | None = Header(default=None)):
        uid = await uid_of(authorization)
        return await run_in_threadpool(app_lock.register, db, uid, request.headers.get("origin"), body.credential, body.name)

    @router.post("/me/app-lock/unlock/start")
    async def unlock_start(request: Request, authorization: str | None = Header(default=None)):
        uid = await uid_of(authorization)
        return await run_in_threadpool(app_lock.unlock_options, db, uid, request.headers.get("origin"))

    @router.post("/me/app-lock/unlock")
    async def unlock(body: UnlockBody, request: Request, authorization: str | None = Header(default=None)):
        uid = await uid_of(authorization)
        return await run_in_threadpool(app_lock.unlock, db, uid, request.headers.get("origin"), body.credential)

    @router.delete("/me/app-lock/{cred_id}")
    async def forget(cred_id: str, authorization: str | None = Header(default=None)):
        uid = await uid_of(authorization)
        return await run_in_threadpool(app_lock.remove, db, uid, cred_id[:1100])

    return router
