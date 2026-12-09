"""Caring for a parent: ``app.include_router(family_api.build_router(get_user, db))``. The rules and the storage are in family_care.py.

GET    /family                                      the choice (family_care consent), the people (up to two) and the lists to choose from
POST   /family/people                               add a person (attestation required)
PUT    /family/people/{pid}                         change the name, age band, sex, conditions or note
DELETE /family/people/{pid}                         remove the person and everything about them
GET    /family/people/{pid}                         today's medicines, the latest readings, anything that needs attention, recent entries
POST   /family/people/{pid}/entries                 a reading (bp, sugar, weight, pulse), a symptom or a visit
DELETE /family/people/{pid}/entries/{ref}           remove one of them (ref = "<date>_<id>")
POST   /family/people/{pid}/questions               a question for the next visit
DELETE /family/people/{pid}/questions/{qid}
POST   /family/people/{pid}/medicines               a medicine with its times (regular or as needed)
DELETE /family/people/{pid}/medicines/{sid}
POST   /family/people/{pid}/doses                   tick a dose as given or skipped
GET    /family/people/{pid}/summary?days=30|90      the doctor summary

Everything except the first route needs a current yes to ``family_care`` (403 otherwise). Nothing here is read by any other feature.
"""
from __future__ import annotations

import uuid
from datetime import datetime, timezone
from typing import Any, Callable

from fastapi import APIRouter, Header, HTTPException, Query, Request
from starlette.concurrency import run_in_threadpool

import clinical_constants as K
import consent
import family_care as F
import notifications as N
import wellness_common as W
from wellness_common import InputError

LOCKED = "Say yes to keeping notes for someone you care for first."


def options() -> dict[str, Any]:
    return {"max_people": K.FAMILY_MAX_PEOPLE, "age_bands": list(K.FAMILY_AGE_BANDS),
            "sexes": [{"id": s, "label": F.SEX_LABELS[s]} for s in F.SEXES],
            "conditions": [{"id": k, "label": v} for k, v in K.FAMILY_CONDITIONS.items()],
            "symptoms": [{"id": k, "label": v, "urgent": k in K.FAMILY_URGENT_SYMPTOMS} for k, v in K.FAMILY_SYMPTOMS.items()],
            "sugar_when": list(K.FAMILY_GLUCOSE_WHEN), "skip_reasons": list(K.MED_SKIP_REASONS), "summary_days": list(F.SUMMARY_DAYS)}


def build_router(get_user: Callable[[str | None], Any], db: Any) -> APIRouter:
    router = APIRouter()

    async def uid_of(authorization: str | None) -> str:
        return str((await run_in_threadpool(get_user, authorization)).id)

    async def body_of(request: Request) -> dict:
        try:
            body = await request.json()
        except (ValueError, RecursionError):
            raise HTTPException(status_code=422, detail="Request body must be valid JSON")
        if not isinstance(body, dict):
            raise HTTPException(status_code=422, detail="Request body must be a JSON object")
        return body

    async def run(fn: Callable[..., Any], *args: Any) -> Any:
        try:
            return await run_in_threadpool(fn, *args)
        except InputError as exc:
            raise HTTPException(status_code=422, detail=str(exc))

    def local_now(uid: str) -> datetime:
        tz = W.request_tz()
        if tz is None:
            tz = N.load_settings(db, uid)["tz_offset_minutes"]
        return W.local_now(datetime.now(timezone.utc), tz)

    def gate(uid: str) -> None:
        if not F.allowed(db, uid):
            raise HTTPException(status_code=403, detail=LOCKED)

    def person_of(uid: str, pid: str) -> dict:
        gate(uid)
        person = F.load_person(db, uid, pid)
        if person is None:
            raise HTTPException(status_code=404, detail="That person was not found")
        return person

    def full_view(uid: str, person: dict) -> dict:
        return {"status": "success", **F.view(db, uid, person, local_now(uid))}

    @router.get("/family")
    async def overview(authorization: str | None = Header(default=None)):
        uid = await uid_of(authorization)

        def work() -> dict:
            state = consent.purpose_state(db, uid, F.PURPOSE)
            people = F.load_people(db, uid)
            out: dict[str, Any] = {"status": "success", "consent": state, "options": options()}
            if state["granted"]:
                out["people"] = [F.public_person(p) | {"medicines": len(p["medicines"])} for p in people]
            else:   # locked, not deleted: the count says so, the names and notes stay hidden until the person says yes again
                out["people"], out["kept_people"] = [], len(people)
            return out

        return await run(work)

    @router.post("/family/people", status_code=201)
    async def add_person(request: Request, authorization: str | None = Header(default=None)):
        uid = await uid_of(authorization)
        body = await body_of(request)

        def work() -> dict:
            gate(uid)
            if len(F.load_people(db, uid)) >= K.FAMILY_MAX_PEOPLE:
                raise InputError(f"Bubbles keeps notes for up to {K.FAMILY_MAX_PEOPLE} people. Remove one first")
            person = F.normalise_person(body)
            flagged = F.screen_text(person["note"])
            if flagged:
                return {"status": "not_saved", "safety": flagged}
            person["id"] = uuid.uuid4().hex[:12]
            F.save_person(db, uid, person)
            return full_view(uid, person)

        return await run(work)

    @router.put("/family/people/{pid}")
    async def change_person(pid: str, request: Request, authorization: str | None = Header(default=None)):
        uid = await uid_of(authorization)
        body = await body_of(request)

        def work() -> dict:
            existing = person_of(uid, pid)
            person = {**F.normalise_person({**existing, **body}, existing), "id": pid}
            flagged = F.screen_text(person["note"])
            if flagged:
                return {"status": "not_saved", "safety": flagged}
            F.save_person(db, uid, person)
            return full_view(uid, person)

        return await run(work)

    @router.delete("/family/people/{pid}")
    async def remove_person(pid: str, authorization: str | None = Header(default=None)):
        uid = await uid_of(authorization)

        def work() -> dict:
            person_of(uid, pid)
            return {"status": "success", "deleted": F.delete_person(db, uid, pid)}

        return await run(work)

    @router.get("/family/people/{pid}")
    async def person_view(pid: str, authorization: str | None = Header(default=None)):
        uid = await uid_of(authorization)
        return await run(lambda: full_view(uid, person_of(uid, pid)))

    @router.post("/family/people/{pid}/entries", status_code=201)
    async def add_entry(pid: str, request: Request, authorization: str | None = Header(default=None)):
        uid = await uid_of(authorization)
        body = await body_of(request)

        def work() -> dict:
            person = person_of(uid, pid)
            result = F.add_entry(db, uid, person, body, local_now(uid))
            if result.get("safety"):
                return {"status": "not_saved", "safety": result["safety"]}
            return {**full_view(uid, person), "saved": result["entry"], "attention": result["attention"]}

        return await run(work)

    @router.delete("/family/people/{pid}/entries/{ref}")
    async def remove_entry(pid: str, ref: str, authorization: str | None = Header(default=None)):
        uid = await uid_of(authorization)

        def work() -> dict:
            person = person_of(uid, pid)
            if not F.remove_entry(db, uid, person, ref):
                raise HTTPException(status_code=404, detail="That entry was not found")
            return full_view(uid, person)

        return await run(work)

    @router.post("/family/people/{pid}/questions", status_code=201)
    async def add_question(pid: str, request: Request, authorization: str | None = Header(default=None)):
        uid = await uid_of(authorization)
        body = await body_of(request)

        def work() -> dict:
            result = F.add_question(person_of(uid, pid), body.get("text"))
            if result.get("safety"):
                return {"status": "not_saved", "safety": result["safety"]}
            F.save_person(db, uid, result["person"])
            return full_view(uid, result["person"])

        return await run(work)

    @router.delete("/family/people/{pid}/questions/{qid}")
    async def remove_question(pid: str, qid: str, authorization: str | None = Header(default=None)):
        uid = await uid_of(authorization)

        def work() -> dict:
            person = person_of(uid, pid)
            kept = [q for q in person["questions"] if q["id"] != qid]
            if len(kept) == len(person["questions"]):
                raise HTTPException(status_code=404, detail="That question was not found")
            person = {**person, "questions": kept}
            F.save_person(db, uid, person)
            return full_view(uid, person)

        return await run(work)

    @router.post("/family/people/{pid}/medicines", status_code=201)
    async def add_medicine(pid: str, request: Request, authorization: str | None = Header(default=None)):
        uid = await uid_of(authorization)
        body = await body_of(request)

        def work() -> dict:
            person = F.add_medicine(person_of(uid, pid), body, local_now(uid).date())
            F.save_person(db, uid, person)
            return full_view(uid, person)

        return await run(work)

    @router.delete("/family/people/{pid}/medicines/{sid}")
    async def remove_medicine(pid: str, sid: str, authorization: str | None = Header(default=None)):
        uid = await uid_of(authorization)

        def work() -> dict:
            person = F.remove_medicine(person_of(uid, pid), sid)
            if person is None:
                raise HTTPException(status_code=404, detail="That medicine was not found")
            F.save_person(db, uid, person)
            return full_view(uid, person)

        return await run(work)

    @router.post("/family/people/{pid}/doses")
    async def tick_dose(pid: str, request: Request, authorization: str | None = Header(default=None)):
        uid = await uid_of(authorization)
        body = await body_of(request)

        def work() -> dict:
            person = person_of(uid, pid)
            F.record_given(db, uid, person, body, local_now(uid))
            return full_view(uid, person)

        return await run(work)

    @router.get("/family/people/{pid}/summary")
    async def doctor_summary(pid: str, days: int = Query(default=30, ge=1, le=365), authorization: str | None = Header(default=None)):
        uid = await uid_of(authorization)
        return await run(lambda: {"status": "success", **F.summary(db, uid, person_of(uid, pid), local_now(uid), days)})

    return router
