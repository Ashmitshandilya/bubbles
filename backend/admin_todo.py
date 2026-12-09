"""The owner to-do (plan, Phase A): one list of the things only the owner can do, checked live.

Everything here is a name or a time, never a value: which migrations the database has not recorded (``schema_status``), which environment variables the
server cannot see (names only), whether the cron secret is set, and when the keep-awake job, the reminder run and the nightly look last reached the API.
"""
from __future__ import annotations

import os
from datetime import datetime, timedelta, timezone
from typing import Any

import admin_settings
import ops_telemetry
import schema_status

STALE_HOURS = 36
# name -> (needed or optional, what it turns on). Names only: the value of one is never read into a response.
ENV: dict[str, tuple[bool, str]] = {
    "SUPABASE_URL": (True, "The database"),
    "SUPABASE_SECRET_KEY": (True, "The database (server key)"),
    "BUBBLES_ADMIN_USER_IDS": (True, "This console (empty means nobody is an admin)"),
    "BUBBLES_FRONTEND_ORIGINS": (True, "The website is allowed to call the API (the default is localhost only)"),
    "BUBBLES_CRON_SECRET": (True, "Phone reminders, the nightly look and the canary (the keep-awake job sends it)"),
    "BUBBLES_DOC_SIGNING_KEY": (False, "Signing of stored documents (falls back to the database key)"),
    "GEMINI_API_KEY": (False, "Replies by Gemini, the first provider"),
    "GROQ_API_KEY": (False, "Replies by Groq, the first fallback"),
    "NVIDIA_API_KEY": (False, "Replies by NVIDIA, the second fallback"),
    "MISTRAL_API_KEY": (False, "Replies by Mistral, the third fallback"),
    "FIREBASE_SERVICE_ACCOUNT_JSON": (False, "Phone reminders and alerts to your phone"),
    "COMMUNITY_ALIAS_SECRET": (False, "Community names (without it Community is off)"),
}
LOOKS = (("/health", "The keep-awake job", 30), ("/internal/push/run", "The phone reminder run", 30), ("/internal/inspect/run", "The nightly look", 30))


def _ago(iso: str | None, now: datetime) -> str:
    if not iso:
        return "never seen by this server"
    minutes = int((now - datetime.fromisoformat(iso)).total_seconds() // 60)
    return f"{minutes} min ago" if minutes < 120 else f"{minutes // 60} h ago" if minutes < 48 * 60 else f"{minutes // 1440} days ago"


def build(db: Any, now: datetime | None = None) -> dict[str, Any]:
    now = now or datetime.now(timezone.utc)
    items: list[dict[str, Any]] = []

    def add(group: str, title: str, ok: bool, detail: str, how: str | None = None) -> None:
        items.append({"group": group, "title": title, "ok": ok, "detail": detail, "how": None if ok else how})

    schema = schema_status.report(db)
    if not schema["registered"]:
        add("Database", "Register of applied migrations", False, "The table that records which migrations ran does not exist yet, so nothing below can be checked.",
            "Run supabase/migrations/20261016_bubbles_schema_migrations.sql in the Supabase SQL editor, first.")
    for m in schema["missing"] if schema["registered"] else []:
        add("Database", m["name"], False, m["why"], f"Run supabase/migrations/{m['name']}.sql in the Supabase SQL editor once.")
    if schema["registered"] and not schema["missing"]:
        add("Database", "Every migration the app knows is applied", True, f"{len(schema['applied'])} recorded.")

    for name, (needed, what) in ENV.items():
        present = bool(os.getenv(name, "").strip())
        if present:
            add("Server settings", name, True, what)
        elif needed:
            add("Server settings", name, False, f"{what}. Missing on the server.", f"Add {name} in the Render environment and let it restart.")
        else:
            add("Server settings", name, True, f"{what}. Not set, which is allowed.")
    keyed = [n for n in ("GEMINI_API_KEY", "GROQ_API_KEY", "NVIDIA_API_KEY", "MISTRAL_API_KEY") if os.getenv(n, "").strip()]
    if not keyed:
        add("Server settings", "At least one AI provider key", False, "No provider key is set, so every reply is the calm fallback.", "Add a free-tier key for one provider in Render.")

    for route, label, _warn in LOOKS:
        seen = ops_telemetry.last_api(route)
        if route == "/health":
            ok = bool(seen) and now - datetime.fromisoformat(seen) < timedelta(hours=1)
            add("Scheduled jobs", label, ok, f"Last successful ping: {_ago(seen, now)}.", "Check the keep-awake workflow in GitHub Actions is enabled and its repository secret is set.")
        else:
            secret = bool(os.getenv("BUBBLES_CRON_SECRET", "").strip())
            ok = secret and bool(seen) and now - datetime.fromisoformat(seen) < timedelta(hours=STALE_HOURS)
            add("Scheduled jobs", label, ok, f"Last successful run: {_ago(seen, now)}." if secret else "The cron secret is not set on the server.",
                "Set BUBBLES_CRON_SECRET in Render and the same value as the repository secret BUBBLES_CRON_SECRET in GitHub.")
    batch, _capped, _source = ops_telemetry.stored_events(now - timedelta(days=3), ["inspector"])
    last_batch = next((e["at"] for e in batch if (e.get("data") or {}).get("event") == "batch"), None)
    off = admin_settings.get("inspector_enabled") is False
    add("Scheduled jobs", "The nightly look has written a result", off or bool(last_batch), "Switched off in Settings." if off else f"Last batch: {_ago(last_batch, now)}.",
        "Run the keep-awake workflow by hand in GitHub Actions and watch the third step.")
    return {"items": items, "open": sum(1 for i in items if not i["ok"]), "generated_at": now.isoformat()}
