"""The operational settings an administrator may change from the console (plan, Phase A "Settings 2"). Nothing else is editable there.

Every setting is typed and bounded (``_spec``), grouped, described in plain words, and read from process memory by the code it changes, so reading one never
touches the database. A change is validated, applied, written through to ``bubbles_admin_settings`` so it survives a restart, and audited with who, when,
the old and the new value and the reason the administrator typed; ``rollback`` puts the previous value back in one step. Percentage feature flags
(``flag.<name>``) are settings of type ``percent`` read through ``feature_flags``.

Not editable here by design: secrets, safety rules, Safe Harbor and clinical constants, consent wording, sign-in, RLS, DNS, billing, model allow-lists, and the
paid and keyless switches (the ``$0 AI`` policy). Text is never edited here either: fixed wording changes in code, through a pull request, because the
copy rules and clinical review apply. The one place a person reads admin-chosen words is the maintenance notice, chosen from ``BANNERS``.

Single-instance assumption (DEPLOY.md: one Render instance): a change is visible to the whole API at once. With several instances each would need to
reload the table.
"""
from __future__ import annotations

import re
import threading
from datetime import datetime, timedelta, timezone
from functools import lru_cache
from typing import Any

import clinical_constants as K
import ops_telemetry

TABLE = "bubbles_admin_settings"
CACHE_NAMES = ("sign_in", "consent", "profile_sync", "embedding", "rag_policy", "style_block", "profile_context", "identity", "person_model")
CACHE_LABELS = {"sign_in": "Remember sign-in checks", "consent": "Remember the AI consent answer",
                "profile_sync": "Remember that a name is saved",
                "embedding": "Remember the meaning-search form of recent questions (no names)",
                "rag_policy": "Remember each reading page's handling rule",
                "style_block": "Remember each person's tone settings",
                "identity": "Remember each person's country and gender answers",
                "person_model": "Remember what Bubbles has learned about each person",
                "profile_context": "Remember each person's profile for replies"}
# The lifetime each cache is built with (seconds) and the longest an administrator may set. Pinned to the real caches by a test.
CACHE_TTL = {"sign_in": (30, 120), "consent": (300, 900), "profile_sync": (3600, 7200), "embedding": (3600, 7200), "rag_policy": (3600, 7200),
             "style_block": (120, 600), "profile_context": (60, 300), "identity": (120, 600), "person_model": (30, 300)}
GROUPS = ("Intelligence", "Notifications", "Chat", "Caches", "Maintenance")
# What a person sees as the maintenance notice. Fixed words, chosen here, never typed. "" is no notice.
BANNERS = {"": "No notice",
           "slow": "Bubbles is running slowly right now. Your logs are safe.",
           "updating": "Bubbles is being updated, so some things may take a little longer for a few minutes.",
           "back_soon": "Bubbles is taking a short break and will be back soon. Your logs are safe."}
LINK_GATE_CURRENT = 3.6    # inspector.LINK_MIN_T: the value the daily look shipped with; an administrator can only make the gate stricter
_TIME = re.compile(r"^([01]\d|2[0-3]):[0-5]\d$")

_lock = threading.Lock()
_values: dict[str, Any] = {}
_meta: dict[str, dict[str, Any]] = {}
state = {"loaded": False, "persisted": None}


def chain_names() -> list[str]:
    """The chat chain in order, read from the code (Gemini first, then the keyed fallback pool). Never the keyless pool."""
    from ai_provider import AUTHENTICATED_PROVIDERS
    return ["Gemini"] + [name for name, _fn in AUTHENTICATED_PROVIDERS]


@lru_cache(maxsize=1)
def _spec() -> dict[str, dict[str, Any]]:
    import admin_wording
    import feature_flags
    spec: dict[str, dict[str, Any]] = {}

    def add(key: str, group: str, type_: str, label: str, default: Any, help_: str = "", **extra: Any) -> None:
        spec[key] = {"group": group, "type": type_, "label": label, "default": default, "help": help_, **extra}

    add("inspector_enabled", "Intelligence", "bool", "Daily look over people's logs", True,
        "Off stops the nightly batch and new looks when someone opens Today. What was already written stays.")
    add("inspector_batch", "Intelligence", "int", "People looked at per run", 200, "Larger runs finish sooner but hold the server longer.", min=10, max=1000, unit="people")
    add("inbox_items", "Intelligence", "int", "Items a day in For you", 3, "Three is the most. A care item still wins its day.", min=1, max=3, unit="items")
    add("link_gate_t", "Intelligence", "float", "How clear a link must be before it is said", LINK_GATE_CURRENT,
        "Stricter only: a higher number says fewer links. The current value is the least strict allowed.", min=LINK_GATE_CURRENT, max=6.0, step=0.1)
    for name, text in feature_flags.FLAGS.items():
        add(f"flag.{name}", "Intelligence", "percent", f"Share of people who get: {text}", 100, "0 turns it off for everyone, 100 for everyone. People stay in or out as the number moves.",
            min=0, max=100, unit="%")
    for kind in admin_wording.KINDS:
        add(f"kind_paused.{kind}", "Intelligence", "bool", f"Pause every \"{kind}\" item", False, "A kill switch: the daily look stops writing this kind. Audited.")
    for key, row in admin_wording.KEYS.items():
        if row["pausable"]:
            add(f"wording_paused.{key}", "Intelligence", "bool", f"Pause: {row['label']}", False, "A kill switch for one fixed wording. Audited.", hidden=True)
    add("inbox_push_per_week", "Notifications", "int", "Phone notifications from the daily look, per person per week", 3,
        "0 stops them. A person with them off, or no phone, never gets one.", min=0, max=3, unit="a week")
    add("push_daily_cap_default", "Notifications", "int", "Reminders a day, for people who have not chosen", K.NOTIFY_DAILY_CAP_DEFAULT,
        "Only the starting value: anyone who saved their own choice keeps it.", min=0, max=K.NOTIFY_DAILY_CAP_MAX, unit="a day")
    add("quiet_hours_start", "Notifications", "time", "Quiet hours start, for people who have not chosen", K.NOTIFY_QUIET_HOURS_DEFAULT[0], "24 hour time, local to each person.")
    add("quiet_hours_end", "Notifications", "time", "Quiet hours end, for people who have not chosen", K.NOTIFY_QUIET_HOURS_DEFAULT[1], "24 hour time, local to each person.")
    add("alerts_push", "Notifications", "bool", "Tell my phone when an alert starts", False,
        "A short fixed message to your own phone, only if you turned on phone reminders for your account.")
    for name in chain_names():
        add(f"provider_paused.{name}", "Chat", "bool", name, False,
            "Skips this provider. It can only remove one from the chain, never add one. If every provider is paused, everyone gets the calm fallback message.")
    for name in CACHE_NAMES:
        add(f"cache_enabled.{name}", "Caches", "bool", CACHE_LABELS[name], True, "Off empties it and every request does the full lookup.")
        ttl, longest = CACHE_TTL[name]
        add(f"cache_ttl.{name}", "Caches", "int", f"How long: {CACHE_LABELS[name].lower()}", ttl, "Seconds. Entries already stored keep their old expiry.", min=1, max=longest, unit="s")
    add("telemetry_retention_days", "Maintenance", "int", "Keep technical logs for", 14, "Older events are removed.", min=1, max=90, unit="days")
    add("maintenance_banner", "Maintenance", "enum", "Notice shown to everyone on Today", "", "Fixed wording only. Remember to turn it off afterwards.", options=BANNERS)
    return spec


def spec_for(key: str) -> dict[str, Any] | None:
    return _spec().get(key)


def get(key: str) -> Any:
    """Memory only. Read by the code a setting changes, on any path, so it never raises and never waits."""
    with _lock:
        if key in _values:
            return _values[key]
    spec = _spec().get(key)
    return spec["default"] if spec else None


def is_paused(provider: str) -> bool:
    """Read on the chat path: memory only, and any problem means "not paused"."""
    try:
        return _values.get(f"provider_paused.{provider}") is True
    except Exception:  # noqa: BLE001
        return False


def banner() -> dict[str, str] | None:
    """The maintenance notice for Today, or None."""
    try:
        key = get("maintenance_banner")
        return {"id": key, "text": BANNERS[key]} if key else None
    except Exception:  # noqa: BLE001
        return None


def _validate(key: str, value: Any) -> Any:
    spec = _spec().get(key)
    if spec is None:
        raise ValueError("unknown_setting")
    kind = spec["type"]
    if kind == "bool":
        if not isinstance(value, bool):
            raise ValueError("expected_true_or_false")
        return value
    if kind == "enum":
        if not isinstance(value, str) or value not in spec["options"]:
            raise ValueError("expected_one_of_the_listed_choices")
        return value
    if kind == "time":
        if not isinstance(value, str) or not _TIME.match(value):
            raise ValueError("expected_a_time_like_23:00")
        return value
    if kind == "float":
        if isinstance(value, bool) or not isinstance(value, (int, float)) or not spec["min"] <= float(value) <= spec["max"]:
            raise ValueError(f"expected_a_number_{spec['min']}_to_{spec['max']}")
        return round(float(value), 1)
    if isinstance(value, bool) or not isinstance(value, int) or not spec["min"] <= value <= spec["max"]:
        raise ValueError(f"expected_whole_number_{spec['min']}_to_{spec['max']}")
    return value


def _apply(key: str, value: Any) -> None:
    if key == "telemetry_retention_days":
        ops_telemetry.retention_days = int(value)
    elif key.startswith("cache_enabled.") or key.startswith("cache_ttl."):
        import ttl_cache
        cache = ttl_cache.get(key.split(".", 1)[1])
        if cache is None:
            return
        if key.startswith("cache_ttl."):
            cache.ttl_s = float(value)
        else:
            cache.enabled = bool(value)
            if not value:
                cache.clear()


def describe(*, include_hidden: bool = False) -> list[dict[str, Any]]:
    out = []
    for key, spec in _spec().items():
        if spec.get("hidden") and not include_hidden:
            continue
        with _lock:
            value = _values.get(key, spec["default"])
            meta = dict(_meta.get(key, {}))
        out.append({"key": key, **{k: v for k, v in spec.items() if k != "hidden"}, "value": value, "changed": value != spec["default"],
                    "updated_at": meta.get("updated_at"), "updated_by": meta.get("updated_by")})
    return out


def _write(key: str, value: Any, actor: str, now: str) -> bool:
    try:
        from supabase_client import supabase
        supabase.table(TABLE).upsert({"key": key, "value": value, "updated_at": now, "updated_by": actor}, on_conflict="key").execute()
        return True
    except Exception:  # noqa: BLE001 - the change still holds until the next restart
        return False


def update(key: str, value: Any, actor: str, reason: str | None = None, *, action: str = "setting_changed") -> dict[str, Any]:
    """Validates, applies, writes through and audits. Raises ValueError for anything outside the allow-list."""
    try:
        value = _validate(key, value)
    except ValueError as error:
        # only a known key is written back; anything typed that is not on the list is recorded as "unknown key", never verbatim
        ops_telemetry.record("audit", action="setting_rejected", target=key if key in _spec() else "unknown key",
                             outcome=str(error), actor=actor)
        raise
    old = get(key)
    now = datetime.now(timezone.utc).isoformat()
    with _lock:
        _values[key] = value
        _meta[key] = {"updated_at": now, "updated_by": actor}
    _apply(key, value)
    state["persisted"] = _write(key, value, actor, now)
    ops_telemetry.record("audit", action=action, target=key, old=old, new=value, actor=actor, reason=(reason or "")[:120] or None,
                         outcome="saved" if state["persisted"] else "applied_not_saved")
    return {"key": key, "value": value, "old": old, "persisted": state["persisted"]}


def history(key: str, days: int = 90, limit: int = 20) -> list[dict[str, Any]]:
    """The newest changes to one setting (who, when, old, new, reason), newest first, from the audit events."""
    since = datetime.now(timezone.utc) - timedelta(days=days)
    rows, _capped, _source = ops_telemetry.stored_events(since, ["audit"])
    out = []
    for e in rows:
        d = e.get("data") or {}
        if d.get("target") == key and d.get("action") in ("setting_changed", "setting_rolled_back"):
            out.append({"at": e["at"], "by": d.get("actor"), "old": d.get("old"), "new": d.get("new"), "reason": d.get("reason"),
                        "rolled_back": d.get("action") == "setting_rolled_back"})
        if len(out) >= limit:
            break
    return out


def rollback(key: str, actor: str, reason: str | None = None) -> dict[str, Any]:
    """Puts back the value before the latest change. Raises ValueError("nothing_to_roll_back") when the setting was never changed here."""
    if key not in _spec():
        raise ValueError("unknown_setting")
    current = get(key)
    last = next((h for h in history(key) if h["new"] == current and h["old"] is not None), None)
    if last is None:
        raise ValueError("nothing_to_roll_back")
    return update(key, last["old"], actor, reason, action="setting_rolled_back")


def load() -> None:
    """Startup: read stored values (known keys only, each re-validated). Never raises; defaults stay on any problem."""
    try:
        from supabase_client import supabase
        rows = supabase.table(TABLE).select("key,value,updated_at,updated_by").execute().data or []
        state["persisted"] = True
    except Exception:  # noqa: BLE001
        state["persisted"] = False
        rows = []
    for row in rows:
        try:
            key, value = row["key"], _validate(row["key"], row["value"])
        except Exception:  # noqa: BLE001 - an unknown or invalid stored row is ignored
            continue
        with _lock:
            _values[key] = value
            _meta[key] = {"updated_at": row.get("updated_at"), "updated_by": row.get("updated_by")}
        _apply(key, value)
    state["loaded"] = True


def reset_for_tests() -> None:
    with _lock:
        _values.clear()
        _meta.clear()
    state.update({"loaded": False, "persisted": None})
