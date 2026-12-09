"""Alerts (plan, Phase A): plain rules that watch the app and show at the top of every console tab and, if the owner turns it on, as a short fixed message
to the owner's own phone (the existing phone reminders, FCM).

A rule reads what the console already has (the last 15 minutes of technical events, the nightly batches, the canary), never a person's data. ``evaluate``
returns the alerts that are on right now; ``notify`` (called by the cron every few minutes) sends one phone message when an alert that was not on before turns on.
The message is fixed: it names no rule, no person and no number, so the lock screen shows nothing but "needs your attention".
"""
from __future__ import annotations

import os
from datetime import datetime, timedelta, timezone
from typing import Any, Callable

import admin_insights
import admin_settings
import ops_metrics
import ops_telemetry
import request_guard

WINDOW = timedelta(minutes=15)
MIN_SAMPLE = 10
ERROR_RATE = 0.05
FAIL_ERROR_RATE = 0.2
STALE = timedelta(hours=36)
PHONE_TITLE, PHONE_BODY = "Bubbles", "Bubbles needs your attention."
_known: set[str] = set()


def evaluate(database_report: Callable[[], dict[str, Any]], chain: list[dict[str, Any]], now: datetime | None = None) -> list[dict[str, Any]]:
    """The alerts that are on now: [{id, level: "warn" | "fail", text, tab}], failures first."""
    now = now or datetime.now(timezone.utc)
    out: list[dict[str, Any]] = []

    def add(id_: str, level: str, text: str, tab: str) -> None:
        out.append({"id": id_, "level": level, "text": text, "tab": tab})

    try:
        database = str(database_report().get("database", "unknown"))
    except Exception:  # noqa: BLE001
        database = "unknown"
    if database not in {"ok", "unknown"}:
        add("database", "fail" if database != "permission_denied" else "warn", f"The database check says {database.replace('_', ' ')}.", "overview")
    if chain and all(c["paused"] for c in chain):
        add("providers_paused", "fail", "Every AI provider is paused, so everyone gets the calm message.", "ai")
    recent = ops_telemetry.memory_events(now - WINDOW)
    ai, api = ops_metrics.ai_summary(recent), ops_metrics.api_summary(recent, now - WINDOW, now)
    if (ai.get("replies") or 0) >= MIN_SAMPLE and (ai.get("success_rate") or 0) < 0.5:
        add("ai_failing", "fail", "Most AI replies in the last 15 minutes could not be answered.", "ai")
    elif (ai.get("replies") or 0) >= MIN_SAMPLE and ai.get("degraded"):
        add("ai_degraded", "warn", f"{ai['degraded']} AI replies in the last 15 minutes got the calm message.", "ai")
    rate = api.get("error_rate") or 0
    if (api.get("requests") or 0) >= MIN_SAMPLE * 2 and rate > ERROR_RATE:
        add("server_errors", "fail" if rate > FAIL_ERROR_RATE else "warn", "More than 5% of requests in the last 15 minutes ended in a server error.", "api")
    if ops_telemetry.status["mode"] == "write_failing":
        add("logs_failing", "warn", "Saving technical logs is failing, so history may have gaps.", "overview")
    try:
        runs = admin_insights.runs_view(now - timedelta(days=3))
    except Exception:  # noqa: BLE001
        runs = None
    if runs:
        daily = runs["runs"]
        tried = daily["inspected"] + daily["failed"]
        if daily["tripped"]:
            add("inspector_tripped", "fail", "The nightly look stopped itself because too many people failed in one run.", "insights")
        elif tried >= MIN_SAMPLE and daily["failed"] / tried > 0.1:
            add("inspector_failures", "warn", "More than 10% of people failed in the nightly look over the last 3 days.", "insights")
        elif (ops_telemetry.status["mode"] == "stored" and os.getenv("BUBBLES_CRON_SECRET", "").strip() and admin_settings.get("inspector_enabled") is not False
              and not daily["count"] and now - ops_telemetry.STARTED_AT > STALE):
            add("inspector_stale", "warn", "The nightly look has not written a result in the last 3 days.", "todo")
        canary = runs["canary"]
        if canary["alert"]:
            add("canary", "warn", f"The false-insight canary found a false alarm rate above {round(admin_insights.CANARY_LIMIT * 100)}% last night.", "insights")
    return sorted(out, key=lambda a: (a["level"] != "fail", a["id"]))


def notify(db: Any, alerts: list[dict[str, Any]], *, send: Callable[..., Any] | None = None) -> int:
    """Send the owner's phone one fixed message when an alert turns on that was not on at the last check. Returns how many phones were told (0 when the
    switch is off, nothing is new, or no admin has phone reminders on)."""
    ids = {a["id"] for a in alerts}
    fresh = ids - _known
    _known.clear()
    _known.update(ids)
    if not fresh or admin_settings.get("alerts_push") is not True:
        return 0
    import notifications
    import push_fcm
    told = 0
    for uid in sorted(request_guard.admin_ids()):
        try:
            if push_fcm.allowed(db, uid, notifications.load_settings(db, uid)):
                told += int((send or push_fcm.send_to_user)(db, uid, "system", PHONE_TITLE, PHONE_BODY).get("sent", 0))
        except Exception:  # noqa: BLE001 - an alert about a failure must not become one
            continue
    return told


def check_and_notify(db: Any) -> int:
    """The cron's look every few minutes: the alerts that can be judged without a page open (the database is judged by the console itself)."""
    import admin_settings as settings
    chain = [{"provider": n, "paused": settings.is_paused(n)} for n in settings.chain_names()]
    return notify(db, evaluate(lambda: {}, chain))


def reset_for_tests() -> None:
    _known.clear()
