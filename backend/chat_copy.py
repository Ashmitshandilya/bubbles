"""Removing or correcting a tracker entry that came from chat also takes away what chat kept of it, and Undo under a chat reply takes away both.

Saving from chat writes the event chat proposed, a ledger row linked to it, and the tracker row, and the tracker row carries no link back. It is found
here by writing each linked ledger row out again the way projection did and comparing. Only one event is retracted, and only when more live events
describe the old row than rows like it are left, so one of two equal entries never clears both, and an entry the person typed into a tracker never
touches anything chat kept. A corrected row is not matched again: its chat copy went when it was corrected, and its new value has its own copy
(health_logs mirrors it). Weight and meals are matched in health_logs; this also drops what memory learned from any of them.
"""
from __future__ import annotations

import re
from datetime import date, datetime, timedelta
from typing import Any

from event_filters import DEAD_STATUSES
from health_event_projection import _plan

CHAT_SOURCE = "bubbles_confirmed_extraction"
# tracker table -> (event types that write it, the column stamped with the event's own moment, the column that narrows the rows left behind)
TABLES: dict[str, tuple[tuple[str, ...], str | None, str]] = {
    "sleep_logs": (("sleep",), None, "sleep_date"),
    "symptoms": (("symptom", "menstrual_symptom"), "started_at", "started_at"),
    "hydration_logs": (("hydration",), "logged_at", "logged_at"),
    "activity_logs": (("activity", "exercise"), "activity_date", "activity_date"),
    "mood_logs": (("mood", "stress"), "logged_at", "logged_at"),
    "vital_signs": (("vital_sign",), "measured_at", "measured_at"),
    "lab_results": (("lab_result",), "tested_at", "tested_at"),
    "doctor_visits": (("doctor_visit",), "visit_date", "visit_date"),
    "medications": (("medication",), None, "medication_name"),
    "medical_conditions": (("medical_condition",), None, "condition_name"),
    "allergies": (("allergy",), None, "allergen"),
    "menstrual_cycles": (("menstrual_symptom",), None, "start_date"),
}
L3_MINIMUM = 3   # memory_promotion makes a repeated pattern from three events


def _value(value: Any) -> Any:
    """A column as either side writes it: moments compared as moments, numbers as numbers."""
    if isinstance(value, bool) or value is None:
        return value
    if isinstance(value, (int, float)):
        return round(float(value), 2)
    if isinstance(value, str) and "T" in value:
        try:
            return datetime.fromisoformat(value.replace("Z", "+00:00"))
        except ValueError:
            return value
    return value


def _matches(wanted: dict[str, Any], row: dict[str, Any]) -> bool:
    # a column projection left empty may hold the database's own default, so it says nothing
    return all(_value(value) == _value(row.get(column)) for column, value in wanted.items() if value is not None)


def _as_projected(uid: str, table: str, stamp: str | None, ledger: dict[str, Any]) -> dict[str, Any] | None:
    """The tracker row this ledger row's event wrote, or None when it wrote to another table or cannot be rebuilt."""
    data, moment = ledger.get("data") or {}, str(ledger.get("event_date") or "")
    try:
        _ledger, written_to, row, positive = _plan(user_id=uid, event_id=str(ledger["source_extracted_event_id"]), event_type=str(ledger["event_type"]),
                                                   extracted_data=data, confidence=0.0, message_id=None)
    except (ValueError, KeyError, TypeError):
        return None
    if not positive or written_to != table or not row:
        return None
    wanted = {k: v for k, v in row.items() if k not in ("user_id", "source", "user_confirmed")}
    if stamp:
        wanted[stamp] = moment
    elif table == "sleep_logs" and not data.get("date"):
        wanted["sleep_date"] = moment[:10]
    return wanted


def _event_behind(db: Any, uid: str, table: str, old: dict[str, Any], corrected: set[str]) -> str | None:
    types, stamp, narrow = TABLES[table]
    query = (db.table("health_events").select("source_extracted_event_id,event_type,event_date,data").eq("user_id", uid)
             .eq("source", CHAT_SOURCE).in_("event_type", list(types)))
    if stamp:
        query = query.eq("event_date", old.get(stamp))
    elif narrow.endswith("_date") and old.get(narrow):
        day = date.fromisoformat(str(old[narrow])[:10])
        query = query.gte("event_date", (day - timedelta(days=1)).isoformat()).lt("event_date", (day + timedelta(days=2)).isoformat())
    ledger = [r for r in query.order("event_date", desc=True).limit(500).execute().data or [] if r.get("source_extracted_event_id")]
    if not ledger:
        return None
    ids = [str(r["source_extracted_event_id"]) for r in ledger]
    live = {str(r["id"]) for r in db.table("extracted_health_events").select("id,extraction_status").eq("user_id", uid).in_("id", ids).execute().data or []
            if (r.get("extraction_status") or "pending") not in DEAD_STATUSES}
    rebuilt = [(str(r["source_extracted_event_id"]), _as_projected(uid, table, stamp, r)) for r in ledger if str(r["source_extracted_event_id"]) in live]
    matching = [(event_id, wanted) for event_id, wanted in rebuilt if wanted and _matches(wanted, old)]
    if not matching:
        return None
    left = db.table(table).select("*").eq("user_id", uid).eq("source", CHAT_SOURCE).eq(narrow, old.get(narrow)).execute().data or []
    left = [row for row in left if str(row.get("id")) != str(old.get("id")) and str(row.get("id")) not in corrected]
    # the fullest description first, so the plainer of two entries is not taken for the detailed one
    for event_id, wanted in sorted(matching, key=lambda m: -sum(v is not None for v in m[1].values())):
        twins = sum(1 for _id, other in matching if other == wanted)
        if twins > sum(1 for row in left if _matches(wanted, row)):
            return event_id
    return None


def _quiet(db: Any, uid: str, event_ids: set[str]) -> None:
    """A fact remembered from a retracted event goes quiet; a repeated pattern loses that occurrence, and goes quiet below its minimum."""
    rows = (db.table("memory_items").select("id,memory_type,content,structured_data,source_id").eq("user_id", uid)
            .eq("source_type", "extracted_health_event").eq("is_active", True).execute().data or [])
    for row in rows:
        structured = row.get("structured_data") or {}
        sources = [str(i) for i in structured.get("source_event_ids") or []]
        if row.get("memory_type") == "L3" and event_ids.intersection(sources):
            kept = [i for i in sources if i not in event_ids]
            change: dict[str, Any] = {"is_active": False}
            if len(kept) >= L3_MINIMUM:
                change = {"structured_data": {**structured, "source_event_ids": kept, "occurrence_count": len(kept)},
                          "content": re.sub(r"\(\d+ recorded events\)", f"({len(kept)} recorded events)", str(row.get("content") or ""))}
        elif row.get("memory_type") == "L2" and str(row.get("source_id")) in event_ids:
            change = {"is_active": False}
        else:
            continue
        db.table("memory_items").update(change).eq("id", row["id"]).eq("user_id", uid).execute()


def _warn(operation: str, error: Exception) -> None:
    from logging_util import logger
    logger.warning(component="HEALTH_LOGS", operation=operation, error=error, fallback_action="entry_changed_chat_copy_kept")


def retract_behind(db: Any, uid: str, table: str, entry_id: str, old: dict[str, Any] | None, corrected: set[str]) -> list[str]:
    """Retract the chat event behind a tracker row that was just removed or corrected, and say which. ``old`` is the row as it was;
    ``corrected`` are the ids of rows corrected earlier. Never raises: the change to the tracker has already happened."""
    if not old or table not in TABLES or old.get("source") != CHAT_SOURCE or str(entry_id) in corrected:
        return []
    try:
        event_id = _event_behind(db, uid, table, old, corrected)
        if event_id:
            db.table("extracted_health_events").update({"extraction_status": "retracted", "user_confirmed": False}).eq("user_id", uid).eq("id", event_id).execute()
            return [event_id]
    except Exception as exc:  # noqa: BLE001
        _warn("retract_chat_copy", exc)
    return []


def undo_saved(db: Any, uid: str, event_id: str, ledger: list[dict[str, Any]]) -> None:
    """The person pressed Undo under a chat reply: take back the one tracker row that event wrote (one of any equal rows), its ledger
    row, and what memory learned from it, and retract the event so it is never saved again. Raises if the database does."""
    stamps = {table: stamp for table, (_types, stamp, _narrow) in TABLES.items()} | {"weight_logs": "logged_at"}
    for entry in ledger:
        for table, stamp in stamps.items():
            wanted = _as_projected(uid, table, stamp, {**entry, "source_extracted_event_id": event_id})
            if not wanted:
                continue
            query = db.table(table).select("*").eq("user_id", uid).eq("source", CHAT_SOURCE)
            narrow = stamp or TABLES[table][2]
            if wanted.get(narrow) is not None:
                query = query.eq(narrow, wanted[narrow])
            found = next((row for row in query.limit(500).execute().data or [] if _matches(wanted, row)), None)
            if found:
                db.table(table).delete().eq("user_id", uid).eq("id", found["id"]).execute()
            break
    db.table("health_events").delete().eq("user_id", uid).eq("source_extracted_event_id", event_id).execute()
    db.table("extracted_health_events").update({"extraction_status": "retracted", "user_confirmed": False}).eq("user_id", uid).eq("id", event_id).execute()
    forget_memory(db, uid, [event_id])


def forget_memory(db: Any, uid: str, event_ids: list[str]) -> None:
    """Memory stops using what it learned from retracted events. Never raises."""
    if not event_ids:
        return
    try:
        _quiet(db, uid, set(event_ids))
    except Exception as exc:  # noqa: BLE001
        _warn("forget_chat_memory", exc)
