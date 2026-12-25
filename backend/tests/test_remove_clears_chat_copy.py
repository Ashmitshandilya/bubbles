"""Remove on a tracker entry that came from chat takes chat's copy of that entry with it, and nothing else."""
from __future__ import annotations

import sys
from datetime import datetime, timezone
from pathlib import Path

import pytest

BACKEND = Path(__file__).resolve().parents[1]
for path in (BACKEND, BACKEND / "tests"):
    if str(path) not in sys.path:
        sys.path.insert(0, str(path))

import health_logs  # noqa: E402
from fake_db import FakeDB  # noqa: E402
from health_event_projection import project_confirmed_event  # noqa: E402

UID, OTHER = "u1", "u2"
PAST = "2026-09-19"   # a past day: every entry told about it carries the same moment
TODAY = datetime.now(timezone.utc).date().isoformat()


def _confirm(db: FakeDB, event_id: str, event_type: str, data: dict, uid: str = UID) -> None:
    db.table("extracted_health_events").insert({"id": event_id, "user_id": uid, "event_type": event_type, "extracted_data": data,
                                                "extraction_status": "confirmed", "user_confirmed": True}).execute()
    project_confirmed_event(db=db, user_id=uid, event_id=event_id, event_type=event_type, extracted_data=data, confidence=0.9)


def _status(db: FakeDB) -> dict[str, str]:
    return {r["id"]: r["extraction_status"] for r in db.tables["extracted_health_events"]}


def _remove(db: FakeDB, slug: str, pick=lambda entry: True) -> None:
    domain = health_logs.DOMAINS[slug]
    entry = next(e for e in health_logs.list_domain(db, slug, domain, UID, 3650)["entries"] if pick(e))
    assert health_logs.delete_entry(db, slug, domain, UID, entry["id"])


EVENTS = {
    "sleep": ("sleep", {"name": "sleep", "duration_minutes": 360}),
    "symptoms": ("symptom", {"name": "headache", "severity": 4}),
    "hydration": ("hydration", {"name": "water", "amount_ml": 500}),
    "activity": ("activity", {"name": "walking", "steps": 4000}),
    "mood": ("mood", {"name": "low", "severity": 3}),
    "vitals": ("vital_sign", {"name": "heart rate", "value": 72, "unit": "bpm"}),
    "weight": ("weight", {"name": "weight", "weight_kg": 70, "value": 70}),
    "nutrition": ("food", {"name": "dal", "meal": "lunch"}),
    "medications": ("medication", {"name": "paracetamol"}),
    "conditions": ("medical_condition", {"name": "asthma"}),
    "allergies": ("allergy", {"name": "penicillin"}),
    "labs": ("lab_result", {"name": "TSH", "value": 2.5}),
    "visits": ("doctor_visit", {"name": "Dr Rao"}),
}


@pytest.mark.parametrize("day", [PAST, TODAY])
@pytest.mark.parametrize("slug", sorted(EVENTS))
def test_remove_takes_chats_copy_of_that_entry_and_no_other(slug, day):
    event_type, data = EVENTS[slug]
    db = FakeDB({})
    _confirm(db, "gone", event_type, {**data, "date": day})
    _confirm(db, "theirs", event_type, {**data, "date": day}, uid=OTHER)
    for other, (other_type, other_data) in EVENTS.items():
        if other != slug:
            _confirm(db, other, other_type, {**other_data, "date": day})
    _remove(db, slug)
    status = _status(db)
    assert status.pop("gone") == "retracted"
    assert set(status.values()) == {"confirmed"}, status


@pytest.mark.parametrize("slug", sorted(EVENTS))
def test_of_two_equal_entries_only_one_copy_goes(slug):
    event_type, data = EVENTS[slug]
    if slug == "weight":
        pytest.skip("weight retracts every same-day copy of that figure, as it did before")
    db = FakeDB({})
    _confirm(db, "a", event_type, {**data, "date": PAST})
    _confirm(db, "b", event_type, {**data, "date": PAST})
    _remove(db, slug)
    assert sorted(_status(db).values()) == ["confirmed", "retracted"]
    _remove(db, slug)
    assert sorted(_status(db).values()) == ["retracted", "retracted"]


@pytest.mark.parametrize("removed, kept, pick", [
    ({"duration_minutes": 420}, {"duration_minutes": 360}, lambda e: e["duration"] == 7),
    ({"duration_minutes": 360}, {"duration_minutes": 420}, lambda e: e["duration"] == 6),
])
def test_the_entry_removed_is_the_one_whose_copy_goes(removed, kept, pick):
    db = FakeDB({})
    _confirm(db, "removed", "sleep", {**removed, "date": PAST})
    _confirm(db, "kept", "sleep", {**kept, "date": PAST})
    _remove(db, "sleep", pick)
    assert _status(db) == {"removed": "retracted", "kept": "confirmed"}


def test_the_plainer_of_two_entries_does_not_take_the_detailed_ones_copy():
    db = FakeDB({})
    _confirm(db, "plain", "allergy", {"name": "penicillin"})
    _confirm(db, "detailed", "allergy", {"name": "penicillin", "severity": "severe"})
    _remove(db, "allergies", lambda e: e.get("severity") == "severe")
    assert _status(db) == {"plain": "confirmed", "detailed": "retracted"}


def test_an_entry_typed_into_a_tracker_never_touches_what_chat_kept():
    db = FakeDB({})
    _confirm(db, "chat", "allergy", {"name": "penicillin"})
    health_logs.save_domain(db, "allergies", health_logs.DOMAINS["allergies"], UID, {"allergen": "penicillin"})
    typed = next(r["id"] for r in db.tables["allergies"] if r["source"] == health_logs.SOURCE)
    _remove(db, "allergies", lambda e: e["id"] == str(typed))
    assert _status(db)["chat"] == "confirmed"


def test_memory_forgets_what_it_learned_from_that_entry_only():
    db = FakeDB({})
    _confirm(db, "gone", "allergy", {"name": "penicillin"})
    _confirm(db, "stays", "allergy", {"name": "latex"})

    def remember(memory_id: str, memory_type: str, sources: list[str], uid: str = UID) -> None:
        db.table("memory_items").insert({"id": memory_id, "user_id": uid, "memory_type": memory_type, "source_type": "extracted_health_event",
                                         "source_id": sources[-1], "is_active": True, "content": f"it has appeared ({len(sources)} recorded events)",
                                         "structured_data": {"source_event_ids": sources, "occurrence_count": len(sources)}}).execute()

    remember("fact-gone", "L2", ["gone"])
    remember("fact-stays", "L2", ["stays"])
    remember("pattern-thin", "L3", ["x", "y", "gone"])
    remember("pattern-full", "L3", ["gone", "x", "y", "z"])
    remember("someone-elses", "L2", ["gone"], uid=OTHER)
    _remove(db, "allergies", lambda e: e["allergen"] == "penicillin")
    memory = {r["id"]: r for r in db.tables["memory_items"]}
    assert {i: r["is_active"] for i, r in memory.items()} == {"fact-gone": False, "fact-stays": True, "pattern-thin": False,
                                                              "pattern-full": True, "someone-elses": True}
    assert memory["pattern-full"]["structured_data"]["source_event_ids"] == ["x", "y", "z"]
    assert memory["pattern-full"]["content"] == "it has appeared (3 recorded events)"


def test_editing_an_entry_retracts_nothing():
    db = FakeDB({})
    _confirm(db, "chat", "hydration", {"amount_ml": 500, "date": PAST})
    domain = health_logs.DOMAINS["hydration"]
    entry = health_logs.list_domain(db, "hydration", domain, UID, 3650)["entries"][0]
    assert health_logs.update_entry(db, "hydration", domain, UID, entry["id"], {"volume": 250, "date": PAST})
    assert _status(db)["chat"] == "confirmed"
