"""Admin portal API (/admin/*): operational data only, for the ids in BUBBLES_ADMIN_USER_IDS signed in with two-step sign-in.

The real gate is main._admin_gate, which runs in the middleware BEFORE routing and answers a plain 404 to everyone else. The
dependency here is a second lock on the same door (it relies on what the gate stored on the request). Nothing here reads a
user's health data: every number comes from ops_telemetry events, which hold technical metadata only.
"""
from __future__ import annotations

import os
import re
from datetime import datetime, timedelta, timezone
from typing import Any, Callable

from fastapi import APIRouter, Depends, HTTPException, Query, Request
from pydantic import BaseModel, Field

import admin_alerts
import admin_insights
import admin_lab
import admin_settings
import admin_todo
import admin_wording
import ops_metrics
import ops_telemetry
import ops_rollups
import ops_snapshots
import ttl_cache

RANGES = {"15m": timedelta(minutes=15), "1h": timedelta(hours=1), "6h": timedelta(hours=6), "24h": timedelta(hours=24),
          "7d": timedelta(days=7), "30d": timedelta(days=30)}
RANGE_PATTERN = "^(15m|1h|6h|24h|7d|30d)$"
OVERALL_RANGE_PATTERN = "^(1h|24h|7d|30d|all)$"
INSIGHT_RANGE_PATTERN = "^(24h|7d|30d)$"
NOW_WINDOW = timedelta(minutes=5)
LIVE_REFRESH_SECONDS = 3
PAGE_MAX = 200
_REQUEST_ID = re.compile(r"^[0-9a-f]{8,12}$")
_KEY_ENV = {"Gemini": "GEMINI_API_KEY", "Groq": "GROQ_API_KEY", "NVIDIA": "NVIDIA_API_KEY", "Mistral": "MISTRAL_API_KEY"}
_OUTCOMES = {"success", "error", "timeout", "budget_spent", "invalid_json", "answered", "degraded"}


def _admin(request: Request) -> str:
    admin_id = getattr(request.state, "admin_user_id", None)
    if not admin_id:
        raise HTTPException(status_code=404, detail="Not Found")
    return admin_id


def _now() -> datetime:
    return datetime.now(timezone.utc)


def _window(range_: str) -> tuple[datetime, datetime]:
    until = _now()
    return until - RANGES[range_], until


def _meta(source: str, capped: bool, range_: str | None = None) -> dict[str, Any]:
    out = {"generated_at": _now().isoformat(), "source": source, "capped": capped, "cap": ops_telemetry.READ_CAP}
    if range_:
        out["range"] = range_
    return out


def _persistence() -> dict[str, Any]:
    s = dict(ops_telemetry.status)
    return {"mode": s["mode"], "written": s["written"], "dropped": s["dropped"], "write_errors": s["write_errors"],
            "last_write_at": s["last_write_at"], "last_prune_at": s["last_prune_at"], "retention_days": ops_telemetry.retention_days,
            "new_kinds": s["new_kinds"]}


def _chain() -> list[dict[str, Any]]:
    return [{"provider": name, "position": i, "paused": admin_settings.is_paused(name), "key_configured": bool(os.getenv(_KEY_ENV.get(name, "")))}
            for i, name in enumerate(admin_settings.chain_names(), start=1)]


def _cache_stats() -> list[dict[str, Any]]:
    return [{k: v for k, v in s.items() if k != "saved_ms_estimate"} for s in ttl_cache.all_stats()]


def _keyless_health_pool() -> bool:
    import ai_provider
    return ai_provider.ALLOW_KEYLESS_AI and ai_provider.ALLOW_KEYLESS_HEALTH_DATA


class LearnReview(BaseModel):
    slug: str = Field(max_length=60)
    reviewed: bool


class WaitlistSend(BaseModel):
    confirm: bool


class PlaybookChange(BaseModel):
    action: str
    guidance_text: str | None = None


class SettingChange(BaseModel):
    key: str = Field(max_length=80)
    value: bool | int | float | str
    reason: str = Field(min_length=3, max_length=120)   # every change says why (it is kept with who, when, old and new)


class SettingRollback(BaseModel):
    key: str = Field(max_length=80)
    reason: str = Field(min_length=3, max_length=120)


class SettingPreview(BaseModel):
    key: str = Field(max_length=80)
    value: bool | int | float | str


class LabRun(BaseModel):
    persona: str = Field(max_length=60)
    proposed: dict[str, bool | int | float] | None = Field(default=None, max_length=8)


def build_admin_router(database_report: Callable[[], dict[str, Any]], db: Any = None) -> APIRouter:
    router = APIRouter(prefix="/admin", include_in_schema=False, dependencies=[Depends(_admin)])

    @router.get("/me")
    def me(admin_id: str = Depends(_admin)):
        return {"status": "success", "admin": True, "you": admin_id,
                "environment": "production" if os.getenv("RENDER") else "local",
                "commit": (os.getenv("RENDER_GIT_COMMIT") or "")[:7] or None,
                "started_at": ops_telemetry.STARTED_AT.isoformat(), "persistence": _persistence(), "chain": _chain(),
                "live_refresh_seconds": LIVE_REFRESH_SECONDS, "generated_at": _now().isoformat()}

    @router.get("/overview")
    def overview(range_: str = Query("1h", alias="range", pattern=RANGE_PATTERN)):
        since, until = _window(range_)
        events, capped, source = ops_telemetry.stored_events(since, ["api", "ai_attempt", "ai_reply", "error"])
        now_events = ops_telemetry.memory_events(until - NOW_WINDOW)
        ai_now, api_now = ops_metrics.ai_summary(now_events), ops_metrics.api_summary(now_events, until - NOW_WINDOW, until)
        try:
            database = database_report().get("database", "unknown")
        except Exception:  # noqa: BLE001
            database = "unknown"
        chain = _chain()
        return {
            "status": "success", **_meta(source, capped, range_),
            "headline": ops_metrics.headline(database=database, persistence_mode=ops_telemetry.status["mode"],
                                             all_paused=all(c["paused"] for c in chain) and not _keyless_health_pool(),
                                             ai_now=ai_now, api_now=api_now),
            "now": {"window_minutes": 5, "ai": ai_now, "api": api_now, "answering": ops_metrics.answering(now_events)},
            "system": {
                "components": {"database": database, "ai_keys": {c["provider"]: c["key_configured"] for c in chain}},
                "version": "0.1.0", "environment": "production" if os.getenv("RENDER") else "local",
                "commit": (os.getenv("RENDER_GIT_COMMIT") or "")[:7] or None,
                "started_at": ops_telemetry.STARTED_AT.isoformat(),
                "uptime_s": int((until - ops_telemetry.STARTED_AT).total_seconds()),
                "persistence": _persistence(),
            },
            "ai": {**ops_metrics.ai_summary(events), "answering": ops_metrics.answering(events)},
            "api": ops_metrics.api_summary(events, since, until),
            "errors": ops_metrics.error_summary(events),
            "cache": _cache_stats(),
            "chain": chain,
        }

    @router.get("/ai")
    def ai(range_: str = Query("1h", alias="range", pattern=RANGE_PATTERN)):
        since, _until = _window(range_)
        events, capped, source = ops_telemetry.stored_events(since, ["api", "ai_attempt", "ai_reply"])
        rows = ops_metrics.provider_table(events)
        chain = _chain()
        return {"status": "success", **_meta(source, capped, range_), "summary": ops_metrics.ai_summary(events),
                "providers": rows, "highlights": ops_metrics.highlights(rows), "chain": chain,
                "flow": ops_metrics.fallback_chain(events, [c["provider"] for c in chain])}

    @router.get("/api")
    def api(range_: str = Query("1h", alias="range", pattern=RANGE_PATTERN)):
        since, until = _window(range_)
        events, capped, source = ops_telemetry.stored_events(since, ["api"])
        return {"status": "success", **_meta(source, capped, range_), "summary": ops_metrics.api_summary(events, since, until),
                "routes": ops_metrics.api_table(events, since, until)}

    @router.get("/usage")
    def usage(range_: str = Query("7d", alias="range", pattern=RANGE_PATTERN)):
        """Counts only: how Bubbles is used (safety tiers per day, kinds of reply, AI share, consent asks, reliability rates, feature use,
        setup funnel, app problems), what the models cost at read time, and how many different people were active (integers, no ids)."""
        since, _until = _window(range_)
        events, capped, source = ops_telemetry.stored_events(since, ["api", "ai_attempt", "ai_reply", "funnel", "client"])
        from supabase_client import supabase
        import ops_usage
        paid = os.getenv("ALLOW_PAID_AI", "false").strip().lower() in {"1", "true", "yes"}
        return {"status": "success", **_meta(source, capped, range_), "usage": ops_metrics.usage_summary(events, paid_allowed=paid),
                "people": ops_usage.activity_counts(supabase)}

    @router.get("/events")
    def events(
        range_: str = Query("1h", alias="range", pattern=RANGE_PATTERN),
        kind: str | None = Query(None, pattern="^(api|ai_attempt|ai_reply|error|audit|funnel|client)$"),
        provider: str | None = Query(None, max_length=40),
        outcome: str | None = Query(None, max_length=20),
        status_class: str | None = Query(None, alias="status", pattern="^[2345]xx$"),
        route: str | None = Query(None, max_length=120),
        request_id: str | None = Query(None, max_length=12),
        before: str | None = Query(None, max_length=40),
        limit: int = Query(50, ge=1, le=PAGE_MAX),
    ):
        if provider is not None and provider not in admin_settings.chain_names():
            raise HTTPException(status_code=422, detail="unknown provider")
        if outcome is not None and outcome not in _OUTCOMES:
            raise HTTPException(status_code=422, detail="unknown outcome")
        if request_id is not None and not _REQUEST_ID.match(request_id):
            raise HTTPException(status_code=422, detail="request id is 8 to 12 hex characters")
        if before is not None:
            try:
                datetime.fromisoformat(before)
            except ValueError as error:
                raise HTTPException(status_code=422, detail="before must be an ISO time") from error
        since, _until = _window(range_)
        rows, capped, source = ops_telemetry.stored_events(since, [kind] if kind else None, request_id=request_id, before=before)

        def keep(e: dict[str, Any]) -> bool:
            d = e.get("data") or {}
            return ((provider is None or d.get("provider") == provider) and (outcome is None or d.get("outcome") == outcome)
                    and (route is None or d.get("route") == route)
                    and (status_class is None or str(d.get("status", ""))[:1] == status_class[0]))

        matched = [e for e in rows if keep(e)]
        page = matched[:limit]
        return {"status": "success", **_meta(source, capped, range_), "events": page,
                "next_before": page[-1]["at"] if len(matched) > limit else None}

    @router.get("/events/live")
    @router.get("/live")
    def live(after: int | None = Query(None, ge=0), since: int | None = Query(None, ge=0),
             process_started_at: str | None = Query(None, max_length=40)):
        """The live stream (cursor ``after``, alias ``since``). The only reader that returns ``uid``: it is kept in the in-memory
        ring and shown to the admin who passed the gate; it is never stored or logged."""
        cursor = after if after is not None else since or 0
        restarted = process_started_at is not None and process_started_at != ops_telemetry.STARTED_AT.isoformat()
        rows = ops_telemetry.recent(0 if restarted else cursor, limit=PAGE_MAX, with_uid=True)
        rows = [{**e, "feature": ops_metrics.feature_of(e["data"].get("route"))} if e["kind"] == "api" else e for e in rows]
        oldest = rows[0]["seq"] if rows else None
        minute_ago = (_now() - timedelta(seconds=60)).isoformat()
        recent = ops_telemetry.memory_events(_now() - timedelta(seconds=60))
        return {"status": "success", "generated_at": _now().isoformat(), "events": rows,
                "next_cursor": rows[-1]["seq"] if rows else (0 if restarted else cursor),
                "process_started_at": ops_telemetry.STARTED_AT.isoformat(), "restarted": restarted,
                "gap": bool(cursor and not restarted and oldest is not None and oldest > cursor + 1),
                "refresh_seconds": LIVE_REFRESH_SECONDS,
                "health": {"events_last_minute": len(recent), "persistence": ops_telemetry.status["mode"], "since": minute_ago}}

    @router.get("/overall")
    def overall(range_: str = Query("24h", alias="range", pattern=OVERALL_RANGE_PATTERN)):
        """All-time insight: counters from rollups (durable) plus raw events after the watermark, and integer snapshots from the
        tables that already exist. Counts only: no user id, row or text."""
        now = _now()
        db = ops_telemetry._db()
        got = ops_rollups.collect(db, range_, now)
        view = ops_metrics.overall_view(got["counters"], [f[6:-3] for f in ops_telemetry.STAGE_FIELDS], ops_telemetry.FUNNEL_STEPS)
        people = ops_snapshots.users(db, now)
        return {"status": "success", **_meta(got["source"], got["capped"], range_), **view,
                "users": people, "consent": ops_snapshots.consent_rates(db), "community": ops_snapshots.community(db),
                "push": ops_snapshots.push(db), "rollups": got["rollups"], "persistence": _persistence()}

    PREVIEWS = ("link_gate_t", "inbox_items", "inbox_push_per_week")

    @router.get("/settings")
    def settings():
        rows = [{**row, "preview": row["key"] in PREVIEWS} for row in admin_settings.describe()]
        return {"status": "success", "generated_at": _now().isoformat(), "settings": rows, "groups": list(admin_settings.GROUPS),
                "persisted": admin_settings.state["persisted"], "chain": _chain()}

    @router.put("/settings")
    def change_setting(change: SettingChange, admin_id: str = Depends(_admin)):
        try:
            result = admin_settings.update(change.key, change.value, actor=admin_id, reason=change.reason)
        except ValueError as error:
            raise HTTPException(status_code=422, detail={"code": str(error), "message": "That setting or value is not allowed."}) from error
        return {"status": "success", **result}

    @router.post("/settings/rollback")
    def rollback_setting(change: SettingRollback, admin_id: str = Depends(_admin)):
        try:
            result = admin_settings.rollback(change.key, actor=admin_id, reason=change.reason)
        except ValueError as error:
            code = str(error)
            raise HTTPException(status_code=409 if code == "nothing_to_roll_back" else 422,
                                detail={"code": code, "message": "There is no earlier value to go back to." if code == "nothing_to_roll_back" else "That setting is not allowed."}) from error
        return {"status": "success", **result}

    @router.get("/settings/history")
    def setting_history(key: str = Query(..., max_length=80)):
        if admin_settings.spec_for(key) is None:
            raise HTTPException(status_code=422, detail={"code": "unknown_setting", "message": "That setting is not allowed."})
        return {"status": "success", "key": key, "changes": admin_settings.history(key)}

    @router.post("/settings/preview")
    def preview_setting(body: SettingPreview):
        """What a proposed value would do, in one sentence, where it can be worked out (synthetic people, or counts of groups of 20 or more)."""
        if body.key not in PREVIEWS:
            raise HTTPException(status_code=422, detail={"code": "no_preview", "message": "This setting has no preview."})
        try:
            value = admin_settings._validate(body.key, body.value)
        except ValueError as error:
            raise HTTPException(status_code=422, detail={"code": str(error), "message": "That value is not allowed."}) from error
        if body.key == "link_gate_t":
            text = admin_lab.preview_gate(float(value))
        elif body.key == "inbox_items":
            text = admin_lab.preview_items(int(value))
        else:
            text = admin_insights.push_preview(int(value), admin_insights.collect(db)["prefs"]["push_week"]) or "Not enough people got a notification last week to say (fewer than 20)."
        return {"status": "success", "key": body.key, "value": value, "text": text}

    @router.get("/insights")
    def insights(range_: str = Query("7d", alias="range", pattern=INSIGHT_RANGE_PATTERN)):
        """How the daily look and the learning loop are doing: runs, the canary, reactions by kind and area, phone notifications and the ledger. Groups of 20 or more."""
        since, _until = _window(range_)
        view = admin_insights.runs_view(since)
        counts = admin_insights.collect(db)
        return {"status": "success", **_meta(view["source"], view["capped"], range_), "min_group": admin_insights.MIN_GROUP, "runs": view["runs"], "canary": view["canary"],
                "items": counts["items"], "prefs": counts["prefs"], "ledger": counts["ledger"], "counts_at": counts["generated_at"],
                "inspector_on": admin_settings.get("inspector_enabled") is not False, "link_gate_t": admin_settings.get("link_gate_t")}

    @router.get("/wording")
    def wording():
        """Every fixed wording the daily look can say, where it is used, how useful people found it (groups of 20 or more) and whether it is paused."""
        counts = admin_insights.collect(db)["items"]
        keys = [{**row, "paused": admin_settings.get(f"wording_paused.{row['key']}") is True or admin_settings.get(f"kind_paused.{row['kind']}") is True,
                 "key_paused": admin_settings.get(f"wording_paused.{row['key']}") is True, "kind_paused": admin_settings.get(f"kind_paused.{row['kind']}") is True,
                 "usage": counts["wording"].get(row["key"])} for row in admin_wording.KEYS.values()]
        return {"status": "success", "generated_at": _now().isoformat(), "window_days": counts["window_days"], "min_group": admin_insights.MIN_GROUP,
                "kinds": [{"kind": k, "paused": admin_settings.get(f"kind_paused.{k}") is True, "usage": next((c for c in counts["kinds"] if c["key"] == k), None)}
                          for k in admin_wording.KINDS], "keys": keys}

    @router.get("/lab/personas")
    def lab_personas():
        return {"status": "success", "personas": admin_lab.personas(), "synthetic": True}

    @router.post("/lab/run")
    def lab_run(body: LabRun):
        try:
            return {"status": "success", **admin_lab.run(body.persona, body.proposed)}
        except LookupError as error:
            raise HTTPException(status_code=404, detail="Not Found") from error
        except ValueError as error:
            raise HTTPException(status_code=422, detail={"code": str(error), "message": "That setting or value is not allowed."}) from error

    @router.get("/todo")
    def todo():
        return {"status": "success", **admin_todo.build(db)}

    @router.get("/alerts")
    def alerts():
        found = admin_alerts.evaluate(database_report, _chain())
        return {"status": "success", "generated_at": _now().isoformat(), "alerts": found, "phone": admin_settings.get("alerts_push") is True}

    @router.get("/audit")
    def audit(range_: str = Query("7d", alias="range", pattern=RANGE_PATTERN), limit: int = Query(100, ge=1, le=PAGE_MAX)):
        since, _until = _window(range_)
        rows, capped, source = ops_telemetry.stored_events(since, ["audit"])
        return {"status": "success", **_meta(source, capped, range_), "events": rows[:limit]}

    @router.get("/playbook")
    def playbook_list():
        import playbook
        return {"status": "success", "generated_at": _now().isoformat(), **playbook.admin_list(db)}

    @router.post("/playbook/{entry_id}")
    def playbook_change(entry_id: str, change: PlaybookChange, admin_id: str = Depends(_admin)):
        import playbook
        if not re.fullmatch(r"[0-9a-fA-F-]{8,40}", entry_id):
            raise HTTPException(status_code=404, detail="Not Found")
        try:
            result = playbook.admin_apply(db, entry_id, change.action, change.guidance_text)
        except ValueError as error:
            code = str(error)
            raise HTTPException(status_code=404 if code == "not_found" else 422, detail={"code": code, "message": "That change is not allowed."}) from error
        ops_telemetry.record("audit", action=f"playbook_{change.action}", target="playbook", new=1, outcome="done", actor=admin_id)
        return {"status": "success", **result}

    @router.get("/launch")
    def launch():
        import launch_kit
        import learn_pages
        import notifications
        return {"status": "success", "generated_at": _now().isoformat(), "waitlist": launch_kit.waitlist_count(db),
                "play_url_set": bool(os.getenv("PLAY_STORE_URL")), "email_ready": notifications.smtp_configured(),
                "pages": learn_pages.admin_view(db)}

    @router.post("/launch/learn")
    def launch_learn(change: LearnReview, admin_id: str = Depends(_admin)):
        import launch_kit
        import learn_pages
        if change.slug in learn_pages.slugs() and change.reviewed and not learn_pages.can_review(db, change.slug):
            raise HTTPException(status_code=409, detail="Every source of this page must be in the evidence store first.")
        try:
            launch_kit.mark_reviewed(db, change.slug, change.reviewed, learn_pages.slugs())
        except ValueError as error:
            raise HTTPException(status_code=404, detail="Not Found") from error
        except Exception as error:  # noqa: BLE001 - the table is not there yet
            raise HTTPException(status_code=503, detail="Apply the launch kit migration first.") from error
        ops_telemetry.record("audit", action="learn_reviewed" if change.reviewed else "learn_unreviewed", target="learn", new=1, outcome="done", actor=admin_id)
        return {"status": "success", "pages": learn_pages.admin_view(db)}

    @router.post("/launch/waitlist/send")
    def launch_waitlist_send(body: WaitlistSend, admin_id: str = Depends(_admin)):
        import launch_kit
        import notifications
        if not body.confirm:
            raise HTTPException(status_code=422, detail="Confirm the send.")
        if not notifications.smtp_configured():
            raise HTTPException(status_code=409, detail="Email is not set up on the server (SMTP_HOST).")
        try:
            result = launch_kit.send_waitlist(db, os.getenv("PLAY_STORE_URL", ""), notifications.send_email)
        except ValueError as error:
            raise HTTPException(status_code=409, detail="Set PLAY_STORE_URL to the https Google Play page of the app first.") from error
        ops_telemetry.record("audit", action="waitlist_sent", target="waitlist", new=result["sent"], outcome="done" if not result["failed"] else "error", actor=admin_id)
        return {"status": "success", **result}

    @router.post("/cache/clear")
    def clear_caches(admin_id: str = Depends(_admin)):
        count = ttl_cache.clear_all()
        ops_telemetry.record("audit", action="caches_cleared", target="all", new=count, outcome="done", actor=admin_id)
        return {"status": "success", "cleared": count}

    return router
