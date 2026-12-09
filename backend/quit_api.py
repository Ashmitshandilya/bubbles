"""Quit support: ``app.include_router(quit_api.build_router(get_user, db))``. The rules are in quit.py and quit_safety.py.

GET    /quit                    the yes, the menu choice, each plan with its progress, this month's calendar and today's tap, and the lists to choose from
PUT    /quit/settings           show or hide Quit in the menu, and call it "Quit" or "Habits"
POST   /quit/audit              score the three alcohol questions (nothing is stored until a plan is saved)
PUT    /quit/plans/{habit}      make or change a plan (tobacco, alcohol, porn)
DELETE /quit/plans/{habit}      remove the plan and every log for it
POST   /quit/checkin            On track, Had an urge or Slipped, for today or up to a week back
POST   /quit/urges              one urge: strength, what set it off, what helped (fixed lists)
POST   /quit/slip-note          what came just before a slip (one trigger)
DELETE /quit                    delete every Quit document

Everything except GET /quit and PUT /quit/settings needs a current yes to ``quit_support`` (403 otherwise). Free text is safety-checked before it is stored: a
concern gets the fixed safety reply and ``{"status": "not_saved", "safety": ...}``. Nothing here is read by Orbit, partner sharing or any prompt.
"""
from __future__ import annotations

from datetime import datetime, timezone
from typing import Any, Callable

from fastapi import APIRouter, Header, HTTPException, Request
from starlette.concurrency import run_in_threadpool

import consent
import quit as Qt
import quit_safety as Q
import wellness_common as W
from wellness_common import InputError

LOCKED = "Say yes to keeping a private plan first."


def options() -> dict[str, Any]:
    return {"habits": [{"id": h, "label": Q.HABIT_LABEL[h], "goals": [{"id": g, "label": Q.GOAL_LABEL[g]} for g in Q.GOALS[h]],
                        "forms": [{"id": f, "label": Q.FORM_LABEL[f]} for f in Q.FORMS[h]]} for h in Q.HABITS],
            "triggers": [{"id": i, "label": label} for i, label in Q.TRIGGERS], "helped": [{"id": i, "label": label} for i, label in Q.HELPED],
            "statuses": [{"id": s, "label": Q.STATUS_LABEL[s]} for s in Q.STATUSES], "audit": list(Q.AUDIT_C),
            "limits": {"reasons": Qt.MAX_REASONS, "if_then": Qt.MAX_IF_THEN, "text": Qt.MAX_TEXT}}


def build_router(get_user: Callable[[str | None], Any], db: Any, experience_of: Callable[[str], dict | None] | None = None) -> APIRouter:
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

    async def run(fn: Callable[..., Any]) -> Any:
        try:
            return await run_in_threadpool(fn)
        except InputError as exc:
            raise HTTPException(status_code=422, detail=str(exc))

    def gate(uid: str) -> None:
        if not Qt.allowed(db, uid):
            raise HTTPException(status_code=403, detail=LOCKED)

    def country_of(uid: str) -> Any:
        try:
            return ((experience_of(uid) if experience_of else None) or {}).get("identity", {}).get("country")
        except Exception:  # noqa: BLE001
            return None

    def plan_view(uid: str, plan: dict, today: Any) -> dict[str, Any]:
        days = Qt.load_days(db, uid, plan["habit"], 4, today)
        return {**plan, "progress": Qt.progress(plan, days, today), "calendar": Qt.calendar(days, today), "risk_window": Qt.risk_window(days), "timeline": Qt.timeline(plan, today), "notes": Q.notes_for(plan)}

    def state(uid: str) -> dict[str, Any]:
        today = Qt.today_for(db, uid)
        exp = experience_of(uid) if experience_of else None
        out: dict[str, Any] = {"status": "success", "consent": consent.purpose_state(db, uid, Qt.PURPOSE), "menu": Qt.menu(db, uid, exp), "options": options(),
                               "review_banner": Q.REVIEW_BANNER, "helplines": Q.helplines(country_of(uid)), "plans": [], "suggest": [],
                               "hard_week": None, "today": today.isoformat()}
        if not out["consent"]["granted"]:
            return out
        plans = Qt.load_plans(db, uid)
        out["plans"] = [plan_view(uid, plans[h], today) for h in Q.HABITS if h in plans]
        out["hard_week"] = Q.HARD_WEEK if Qt.hard_week(db, uid, today) else None
        out["suggest"] = [h for h in ("tobacco",) if h not in plans and _uses_tobacco(uid)]
        return out

    def _uses_tobacco(uid: str) -> bool:
        import doc_store
        ans = (doc_store.get(db, uid, "onboarding", "v1") or {}).get("answers") or {}
        picked = ans.get("tobacco")
        picked = picked if isinstance(picked, list) else [picked] if picked else []
        return bool({"smoke", "chew"} & set(map(str, picked)))

    @router.get("/quit")
    async def overview(authorization: str | None = Header(default=None)):
        uid = await uid_of(authorization)
        return await run(lambda: state(uid))

    @router.put("/quit/settings")
    async def settings(request: Request, authorization: str | None = Header(default=None)):
        uid = await uid_of(authorization)
        body = await body_of(request)

        def work() -> dict:
            prefs = Qt.load_prefs(db, uid)
            Qt.save_prefs(db, uid, body["shown"] if "shown" in body else prefs["shown"], body.get("name", prefs["name"]))
            return state(uid)

        return await run(work)

    @router.post("/quit/audit")
    async def audit(request: Request, authorization: str | None = Header(default=None)):
        uid = await uid_of(authorization)
        body = await body_of(request)

        def work() -> dict:
            gate(uid)
            try:
                result = Q.audit_c(body.get("answers"), body.get("daily"))
            except ValueError as exc:
                raise InputError(str(exc))
            return {"status": "success", **result, "line": Q.DOCTOR_FIRST if result["doctor_first"] else None, "watch": Q.WITHDRAWAL_WATCH if result["doctor_first"] else None}

        return await run(work)

    @router.put("/quit/plans/{habit}")
    async def put_plan(habit: str, request: Request, authorization: str | None = Header(default=None)):
        uid = await uid_of(authorization)
        body = await body_of(request)

        def work() -> dict:
            gate(uid)
            today = Qt.today_for(db, uid)
            previous = Qt.load_plans(db, uid).get(habit)
            plan = Qt.build_plan(habit, body, previous, today)
            for text in Qt.free_text_of(plan):
                flagged = Q.text_problem(text)
                if flagged:
                    return {"status": "not_saved", "safety": flagged}
            Qt.save_plan(db, uid, plan)
            return state(uid)

        return await run(work)

    @router.delete("/quit/plans/{habit}")
    async def delete_plan(habit: str, authorization: str | None = Header(default=None)):
        uid = await uid_of(authorization)

        def work() -> dict:
            gate(uid)
            if habit not in Q.HABITS:
                raise InputError("Choose tobacco, alcohol or porn")
            Qt.delete_plan(db, uid, habit)
            return state(uid)

        return await run(work)

    def need_plan(uid: str, habit: Any) -> None:
        if habit not in Qt.load_plans(db, uid):
            raise InputError("Make a plan for this first")

    @router.post("/quit/checkin")
    async def checkin(request: Request, authorization: str | None = Header(default=None)):
        uid = await uid_of(authorization)
        body = await body_of(request)

        def work() -> dict:
            gate(uid)
            need_plan(uid, body.get("habit"))
            Qt.check_in(db, uid, body["habit"], body.get("status"), body.get("date"), body.get("count"), Qt.today_for(db, uid))
            out = state(uid)
            out["slip"] = {"reply": Q.SLIP_REPLY, "next": Q.SLIP_NEXT, "ask": Q.SLIP_NOTE} if body.get("status") == "slip" else None
            return out

        return await run(work)

    @router.post("/quit/urges")
    async def urge(request: Request, authorization: str | None = Header(default=None)):
        uid = await uid_of(authorization)
        body = await body_of(request)

        def work() -> dict:
            gate(uid)
            need_plan(uid, body.get("habit"))
            now = W.local_now(datetime.now(timezone.utc), W.tz_offset(W.request_tz() or 0))
            Qt.log_urge(db, uid, body["habit"], body.get("intensity"), body.get("trigger"), body.get("helped"), Qt.today_for(db, uid), f"{now.hour:02d}:{now.minute:02d}")
            return state(uid)

        return await run(work)

    @router.post("/quit/slip-note")
    async def slip_note(request: Request, authorization: str | None = Header(default=None)):
        uid = await uid_of(authorization)
        body = await body_of(request)

        def work() -> dict:
            gate(uid)
            need_plan(uid, body.get("habit"))
            Qt.note_before_slip(db, uid, body["habit"], body.get("date"), body.get("trigger"), Qt.today_for(db, uid))
            return state(uid)

        return await run(work)

    @router.delete("/quit")
    async def delete_all(authorization: str | None = Header(default=None)):
        uid = await uid_of(authorization)

        def work() -> dict:
            n = Qt.delete_all(db, uid)
            return {**state(uid), "deleted": n}

        return await run(work)

    return router
