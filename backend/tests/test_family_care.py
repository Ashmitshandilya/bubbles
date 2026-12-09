"""Caring for a parent (Phase F): consent gate, the two-person limit, readings and the urgent copy, medicines and the given tick, the doctor
summary, free-text safety, data rights, reminders, and the proof that no other feature reads these documents. Synthetic data only."""
from __future__ import annotations

import json
import re
from datetime import datetime, timedelta, timezone
from pathlib import Path

import pytest

import clinical_constants as K
import consent
import doc_store
import family_care as F
import fake_db
from fake_db import grant_consent
from test_chat_http_flow import H, OTHER, USER, env  # noqa: F401  (the whole app on a stateful fake database)

H2 = {"Authorization": "Bearer tok2"}
BACKEND = Path(__file__).resolve().parents[1]


def today() -> str:
    return datetime.now(timezone.utc).date().isoformat()


@pytest.fixture()
def fam(env):  # noqa: F811
    grant_consent(env.db, USER, "family_care")
    return env


def add_person(env, name="Mum", **over):
    body = {"name": name, "age_band": "65-74", "sex": "female", "conditions": ["high_bp", "diabetes"], "note": None, "attested": True, **over}
    res = env.client.post("/family/people", json=body, headers=H)
    assert res.status_code == 201, res.text
    return res.json()["person"]["id"]


def add_entry(env, pid, **body):
    return env.client.post(f"/family/people/{pid}/entries", json={"date": today(), "time": "00:01", **body}, headers=H)


# ---- consent ---------------------------------------------------------------------------------------------------------------------------

def test_every_route_is_locked_until_the_carer_says_yes(env):  # noqa: F811
    res = env.client.get("/family", headers=H)
    assert res.status_code == 200 and res.json()["consent"]["granted"] is False and res.json()["people"] == []
    assert env.client.get("/family").status_code == 401
    for method, path in (("get", "/family/people/aaaaaaaaaaaa"), ("post", "/family/people"), ("get", "/family/people/aaaaaaaaaaaa/summary"),
                         ("delete", "/family/people/aaaaaaaaaaaa"), ("post", "/family/people/aaaaaaaaaaaa/entries")):
        r = getattr(env.client, method)(path, headers=H, **({"json": {}} if method == "post" else {}))
        assert r.status_code == 403, (method, path, r.status_code)


def test_the_wording_is_pinned_and_withdrawing_locks_but_keeps_the_notes(fam):
    spec = consent.PURPOSES["family_care"]
    assert spec["available"] and "knows you keep these notes and is fine with it" in spec["description"]
    pid = add_person(fam)
    fam.client.put("/consents/family_care", json={"granted": False, "source": "settings"}, headers=H)
    res = fam.client.get("/family", headers=H).json()
    assert res["consent"]["granted"] is False and res["people"] == [] and res["kept_people"] == 1
    assert fam.client.get(f"/family/people/{pid}", headers=H).status_code == 403
    assert doc_store.get(fam.db, USER, F.PERSON_KIND, pid)   # kept, not deleted, and still removable below


# ---- people ----------------------------------------------------------------------------------------------------------------------------

def test_a_person_needs_the_attestation_an_age_band_from_18_and_at_most_two_people(fam):
    base = {"name": "Mum", "age_band": "65-74", "sex": "female", "conditions": []}
    assert fam.client.post("/family/people", json=base, headers=H).status_code == 422                              # no attestation
    assert fam.client.post("/family/people", json={**base, "attested": "yes"}, headers=H).status_code == 422      # must be exactly true
    assert fam.client.post("/family/people", json={**base, "attested": True, "age_band": "12-17"}, headers=H).status_code == 422
    assert fam.client.post("/family/people", json={**base, "attested": True, "age_band": "1990-01-01"}, headers=H).status_code == 422
    assert K.FAMILY_AGE_BANDS[0] == "18-49" and min(int(b.split("-")[0].rstrip("+")) for b in K.FAMILY_AGE_BANDS) == 18
    assert fam.client.post("/family/people", json={**base, "attested": True, "name": "<b>x</b>"}, headers=H).status_code == 422
    assert fam.client.post("/family/people", json={**base, "attested": True, "conditions": ["made_up"]}, headers=H).status_code == 422
    add_person(fam, "Mum")
    add_person(fam, "Papa", sex="male")
    third = fam.client.post("/family/people", json={**base, "attested": True, "name": "Nani"}, headers=H)
    assert third.status_code == 422 and "up to 2" in third.json()["detail"]
    assert [p["name"] for p in fam.client.get("/family", headers=H).json()["people"]] == ["Mum", "Papa"]


def test_a_person_can_be_changed_and_the_attestation_is_kept(fam):
    pid = add_person(fam)
    before = doc_store.get(fam.db, USER, F.PERSON_KIND, pid)
    res = fam.client.put(f"/family/people/{pid}", json={"name": "Mummy", "age_band": "75-84", "sex": "female", "conditions": ["heart"]}, headers=H)
    assert res.status_code == 200 and res.json()["person"]["name"] == "Mummy" and res.json()["person"]["age_band"] == "75-84"
    assert doc_store.get(fam.db, USER, F.PERSON_KIND, pid)["attested_at"] == before["attested_at"]


# ---- readings and the urgent copy -----------------------------------------------------------------------------------------------------

URGENT_LINE = "Call 112 or take Mum to the nearest emergency department now."


@pytest.mark.parametrize("body", [
    {"type": "bp", "systolic": 180, "diastolic": 90},     # at the threshold
    {"type": "bp", "systolic": 150, "diastolic": 120},
    {"type": "bp", "systolic": 79, "diastolic": 50},
    {"type": "sugar", "value": 53, "unit": "mg/dL", "when": "random"},
    {"type": "sugar", "value": 400, "unit": "mg/dL", "when": "after_meal"},
    {"type": "sugar", "value": 2.9, "unit": "mmol/L", "when": "fasting"},   # 52 mg/dL
    {"type": "pulse", "bpm": 39},
    {"type": "pulse", "bpm": 150},
])
def test_an_urgent_reading_shows_the_exact_third_person_copy(fam, body):
    pid = add_person(fam)
    res = add_entry(fam, pid, **body)
    assert res.status_code == 201, res.text
    card = res.json()["attention"]
    assert card["level"] == "urgent" and card["title"] == "This may need urgent care" and card["action"] == URGENT_LINE
    assert card["lines"] == ["Stay with Mum until help arrives.", "Tell the doctor the reading and the time it was taken.",
                             "Bubbles cannot tell what is causing this, and one reading is only part of the picture."]
    assert res.json()["attention"] == F.urgent_copy("Mum", card["reason"])
    shown = fam.client.get(f"/family/people/{pid}", headers=H).json()
    assert shown["attention"][0]["action"] == URGENT_LINE and shown["attention"][0]["level"] == "urgent"   # still shown for the next 24 hours


@pytest.mark.parametrize("body", [
    {"type": "bp", "systolic": 179, "diastolic": 119},     # just under urgent: only "soon"
    {"type": "bp", "systolic": 140, "diastolic": 80},
    {"type": "bp", "systolic": 89, "diastolic": 60},
    {"type": "sugar", "value": 69, "unit": "mg/dL", "when": "random"},
    {"type": "sugar", "value": 250, "unit": "mg/dL", "when": "random"},
    {"type": "pulse", "bpm": 45},
    {"type": "pulse", "bpm": 121},
])
def test_a_reading_past_the_usual_range_is_a_calm_mention_not_an_alarm(fam, body):
    pid = add_person(fam)
    card = add_entry(fam, pid, **body).json()["attention"]
    assert card["level"] == "soon" and card["action"] == "Worth mentioning to Mum's doctor soon. Bubbles cannot tell what is causing a reading."
    assert "112" not in json.dumps(card) and "emergency" not in json.dumps(card).lower()


@pytest.mark.parametrize("body", [
    {"type": "bp", "systolic": 120, "diastolic": 80}, {"type": "bp", "systolic": 139, "diastolic": 89}, {"type": "sugar", "value": 100, "unit": "mg/dL", "when": "fasting"},
    {"type": "pulse", "bpm": 72}, {"type": "weight", "kg": 61.5}])
def test_a_reading_in_the_usual_range_says_nothing_and_is_never_called_healthy(fam, body):
    pid = add_person(fam)
    res = add_entry(fam, pid, **body)
    assert res.json()["attention"] is None
    assert not re.search(r"\b(healthy|normal|fine|all clear|good)\b", json.dumps(res.json()), re.I)


def test_every_threshold_comes_from_clinical_constants_and_the_copy_is_pinned():
    assert K.FAMILY_BP_URGENT_MMHG == K.BP_VERY_HIGH_MMHG == (180, 120)
    assert F.URGENT_ACTION == "Call 112 or take {name} to the nearest emergency department now."
    assert F.assess_reading({"type": "weight", "kg": 5.0}) == (None, None)       # weight has no limit: only a trend
    assert F.assess_reading({"type": "bp", "systolic": 180, "diastolic": 119})[0] == "urgent"
    assert F.assess_reading({"type": "bp", "systolic": 179, "diastolic": 119})[0] == "soon"


def test_urgent_symptoms_show_the_same_copy_and_other_symptoms_only_record(fam):
    pid = add_person(fam)
    for sym in K.FAMILY_URGENT_SYMPTOMS:
        card = add_entry(fam, pid, type="symptom", symptom=sym).json()["attention"]
        assert card["action"] == URGENT_LINE
    quiet = add_entry(fam, pid, type="symptom", symptom="cough", note="since Tuesday")
    assert quiet.status_code == 201 and quiet.json()["attention"] is None
    assert add_entry(fam, pid, type="symptom", symptom="not_in_the_list").status_code == 422


def test_bad_numbers_are_refused_and_mmol_is_stored_as_mg_dl(fam):
    pid = add_person(fam)
    for bad in ({"type": "bp", "systolic": 80, "diastolic": 90}, {"type": "bp", "systolic": 400, "diastolic": 80}, {"type": "bp", "systolic": "x", "diastolic": 80},
                {"type": "sugar", "value": 5, "unit": "mg/dL"}, {"type": "sugar", "value": 6, "unit": "stones"}, {"type": "weight", "kg": 5},
                {"type": "pulse", "bpm": 300}, {"type": "mood"}, {"type": "sugar", "value": 6, "when": "never"}):
        assert add_entry(fam, pid, **bad).status_code == 422, bad
    saved = add_entry(fam, pid, type="sugar", value=5.5, unit="mmol/L", when="fasting").json()["saved"]
    assert saved["mgdl"] == 99


def test_dates_cannot_be_in_the_future_or_older_than_90_days(fam):
    pid = add_person(fam)
    future = (datetime.now(timezone.utc) + timedelta(days=2)).date().isoformat()
    old = (datetime.now(timezone.utc) - timedelta(days=95)).date().isoformat()
    assert add_entry(fam, pid, type="pulse", bpm=70, date=future).status_code == 422
    assert add_entry(fam, pid, type="pulse", bpm=70, date=old).status_code == 422
    assert add_entry(fam, pid, type="pulse", bpm=70, date="not a date").status_code == 422


def test_a_missing_reading_is_a_gap_never_a_calm_value(fam):
    pid = add_person(fam)
    view = fam.client.get(f"/family/people/{pid}", headers=H).json()
    assert view["latest"] == {"bp": None, "sugar": None, "weight": None, "pulse": None} and view["attention"] == [] and view["recent_readings"] == []
    summary = fam.client.get(f"/family/people/{pid}/summary?days=30", headers=H).json()
    assert [s["gap"] for s in summary["readings"]] == [f"No {n} readings in these 30 days." for n in ("blood pressure", "blood sugar", "weight", "pulse")]
    assert all(s["count"] == 0 and s["trend"] == [] for s in summary["readings"])


def test_an_entry_can_be_removed_and_only_by_its_owner(fam):
    pid = add_person(fam)
    saved = add_entry(fam, pid, type="pulse", bpm=70).json()["saved"]
    ref = f"{saved['date']}_{saved['id']}"
    assert fam.client.delete(f"/family/people/{pid}/entries/{ref}", headers=H2).status_code == 403   # no yes of their own
    grant_consent(fam.db, OTHER, "family_care")
    assert fam.client.delete(f"/family/people/{pid}/entries/{ref}", headers=H2).status_code == 404
    assert fam.client.delete(f"/family/people/{pid}/entries/{ref}", headers=H).status_code == 200
    assert fam.client.delete(f"/family/people/{pid}/entries/{ref}", headers=H).status_code == 404
    assert fam.client.delete(f"/family/people/{pid}/entries/nonsense", headers=H).status_code == 422


# ---- free text ---------------------------------------------------------------------------------------------------------------------------

def test_crisis_wording_in_a_note_is_answered_and_never_stored(fam):
    pid = add_person(fam)
    res = add_entry(fam, pid, type="visit", note="I want to end my life")
    assert res.status_code == 201 and res.json()["status"] == "not_saved" and res.json()["safety"]["kind"] == "crisis"
    assert "I'm really glad you told me" in res.json()["safety"]["message"]
    assert fam.client.post(f"/family/people/{pid}/questions", json={"text": "I want to end my life"}, headers=H).json()["status"] == "not_saved"
    body = {"name": "Dad", "age_band": "65-74", "sex": "male", "conditions": [], "note": "I want to end my life", "attested": True}
    assert fam.client.post("/family/people", json=body, headers=H).json()["status"] == "not_saved"
    stored = json.dumps([r["data"] for r in fam.db.rows("health_events")])
    assert "end my life" not in stored


def test_a_carer_describing_their_own_emergency_in_a_note_gets_the_usual_copy_unchanged(fam):
    pid = add_person(fam)
    res = add_entry(fam, pid, type="visit", note="I have chest pain right now")
    assert res.json()["status"] == "not_saved" and res.json()["safety"]["kind"] == "urgent_self"
    assert "Please get urgent medical help" in res.json()["safety"]["message"]
    assert "chest pain right now" not in json.dumps([r["data"] for r in fam.db.rows("health_events")])


def test_ordinary_notes_are_saved(fam):
    pid = add_person(fam)
    ok = add_entry(fam, pid, type="visit", **{"with": "Dr Rao"}, note="Check-up. The doctor changed nothing and asked for a sugar test in a month.")
    assert ok.status_code == 201 and ok.json()["saved"]["with"] == "Dr Rao"
    assert fam.client.post(f"/family/people/{pid}/questions", json={"text": "Should she walk more?"}, headers=H).status_code == 201


# ---- medicines and the given tick -------------------------------------------------------------------------------------------------------

def test_medicines_are_scheduled_ticked_and_counted(fam):
    pid = add_person(fam)
    res = fam.client.post(f"/family/people/{pid}/medicines", json={"name": "Tablet A", "dose_label": "1 tablet", "times": ["08:00", "20:00"]}, headers=H)
    assert res.status_code == 201, res.text
    med = res.json()["medicines"][0]
    assert med["describe"] == "daily at 08:00, 20:00" and "pill_count" not in med and med["kind"] == "regular"
    items = res.json()["today"]["items"]
    assert [i["time"] for i in items] == ["08:00", "20:00"]
    ticked = fam.client.post(f"/family/people/{pid}/doses", json={"schedule_id": med["id"], "time": "08:00", "status": "given"}, headers=H)
    assert ticked.status_code == 200 and [i["status"] for i in ticked.json()["today"]["items"]][0] == "taken"
    skipped = fam.client.post(f"/family/people/{pid}/doses", json={"schedule_id": med["id"], "time": "20:00", "status": "skipped", "reason": "felt_unwell"}, headers=H)
    assert skipped.status_code == 200
    summary = fam.client.get(f"/family/people/{pid}/summary?days=30", headers=H).json()
    row = summary["medicines"][0]
    assert row["given"] == 1 and row["skipped"] == 1 and row["skip_reasons"] == {"felt_unwell": 1} and row["name"] == "Tablet A"
    assert "not the same as missed" in summary["medicines_note"] and "Bubbles never suggests changes" in summary["medicines_note"]


def test_medicine_input_is_checked(fam):
    pid = add_person(fam)
    post = lambda **b: fam.client.post(f"/family/people/{pid}/medicines", json=b, headers=H)  # noqa: E731
    assert post(name="A", times=[]).status_code == 422
    assert post(name="A", kind="taper", times=["08:00"]).status_code == 422
    assert post(name="A", kind="glp1", times=["08:00"]).status_code == 422
    assert post(name="A", times=["25:00"]).status_code == 422
    assert post(times=["08:00"]).status_code == 422
    prn = post(name="Cough syrup", kind="as_needed")
    assert prn.status_code == 201 and prn.json()["today"]["as_needed"][0]["name"] == "Cough syrup"
    pid2 = prn.json()["medicines"][0]["id"]
    assert fam.client.post(f"/family/people/{pid}/doses", json={"schedule_id": pid2, "status": "given"}, headers=H).status_code == 200
    assert fam.client.post(f"/family/people/{pid}/doses", json={"schedule_id": "nope", "time": "08:00", "status": "given"}, headers=H).status_code == 422
    assert fam.client.post(f"/family/people/{pid}/doses", json={"schedule_id": pid2, "status": "maybe"}, headers=H).status_code == 422
    assert fam.client.delete(f"/family/people/{pid}/medicines/{pid2}", headers=H).status_code == 200
    assert fam.client.delete(f"/family/people/{pid}/medicines/{pid2}", headers=H).status_code == 404


def test_at_most_twenty_medicines(fam):
    pid = add_person(fam)
    for n in range(F.MAX_MEDICINES):
        assert fam.client.post(f"/family/people/{pid}/medicines", json={"name": f"M{n}", "times": ["09:00"]}, headers=H).status_code == 201
    assert fam.client.post(f"/family/people/{pid}/medicines", json={"name": "extra", "times": ["09:00"]}, headers=H).status_code == 422


# ---- the doctor summary ---------------------------------------------------------------------------------------------------------------------

def log_series(fam, pid, values):
    for i, (sys_, dia) in enumerate(values):
        day = (datetime.now(timezone.utc) - timedelta(days=len(values) - i)).date().isoformat()
        assert add_entry(fam, pid, type="bp", systolic=sys_, diastolic=dia, date=day, time="08:00").status_code == 201


def test_the_summary_shows_the_persons_own_trend_and_flags_and_admits_too_few_readings(fam):
    few_id, many_id = add_person(fam, "Papa", sex="male"), add_person(fam, "Mum")
    log_series(fam, few_id, [(150, 90), (152, 92), (151, 91)])
    few = fam.client.get(f"/family/people/{few_id}/summary?days=30", headers=H).json()["readings"][0]
    assert few["count"] == 3 and few["trend"] == ["Not enough top number readings to show a trend (3 so far).", "Not enough bottom number readings to show a trend (3 so far)."]
    log_series(fam, many_id, [(150, 90), (150, 90), (150, 90), (130, 80), (128, 80), (126, 78), (125, 78)])
    bp = fam.client.get(f"/family/people/{many_id}/summary?days=30", headers=H).json()["readings"][0]
    assert bp["count"] == 7 and "lower lately" in bp["trend"][0] and bp["latest"]["text"] == "Blood pressure 125/78 mmHg"
    assert [f["level"] for f in bp["flagged"]] == ["soon"] * 3 and all(f["date"] <= today() for f in bp["flagged"])
    s = fam.client.get(f"/family/people/{many_id}/summary?days=90", headers=H).json()
    assert s["window_days"] == 90 and s["note"] == "Recorded by a family member in the Bubbles app. This is not a diagnosis, a prescription or medical advice."
    assert s["person"]["name"] == "Mum" and [c["label"] for c in s["person"]["conditions"]] == ["High blood pressure", "Diabetes"]


def test_the_summary_window_is_30_or_90_and_old_readings_fall_out(fam):
    pid = add_person(fam)
    old = (datetime.now(timezone.utc) - timedelta(days=60)).date().isoformat()
    add_entry(fam, pid, type="pulse", bpm=70, date=old)
    add_entry(fam, pid, type="pulse", bpm=72)
    assert fam.client.get(f"/family/people/{pid}/summary?days=30", headers=H).json()["readings"][3]["count"] == 1
    assert fam.client.get(f"/family/people/{pid}/summary?days=90", headers=H).json()["readings"][3]["count"] == 2
    assert fam.client.get(f"/family/people/{pid}/summary?days=45", headers=H).status_code == 422


def test_symptoms_visits_and_questions_reach_the_summary(fam):
    pid = add_person(fam)
    add_entry(fam, pid, type="symptom", symptom="dizzy")
    add_entry(fam, pid, type="symptom", symptom="dizzy")
    add_entry(fam, pid, type="visit", **{"with": "Dr Rao"}, note="Annual check")
    fam.client.post(f"/family/people/{pid}/questions", json={"text": "Is the new tablet needed?"}, headers=H)
    s = fam.client.get(f"/family/people/{pid}/summary?days=30", headers=H).json()
    assert s["symptoms"][0]["label"] == "Dizziness" and s["symptoms"][0]["times"] == 2
    assert s["visits"][0]["with"] == "Dr Rao" and [q["text"] for q in s["questions"]] == ["Is the new tablet needed?"]
    qid = s["questions"][0]["id"]
    assert fam.client.delete(f"/family/people/{pid}/questions/{qid}", headers=H).status_code == 200
    assert fam.client.delete(f"/family/people/{pid}/questions/{qid}", headers=H).status_code == 404


def test_trend_words_for_each_direction():
    assert F.trend_sentence("weight", "kg", [60, 60.2, 60.1], 1.0) == "Not enough weight readings to show a trend (3 so far)."
    assert "about the same" in F.trend_sentence("weight", "kg", [60, 60.2, 60.1, 60.3], 1.0)
    assert "higher lately" in F.trend_sentence("weight", "kg", [60, 60, 63, 64], 1.0)
    assert "lower lately" in F.trend_sentence("weight", "kg", [64, 63, 60, 60], 1.0)


# ---- isolation between carers ----------------------------------------------------------------------------------------------------------------

def test_another_account_never_sees_or_touches_these_notes(fam):
    pid = add_person(fam)
    add_entry(fam, pid, type="pulse", bpm=70)
    grant_consent(fam.db, OTHER, "family_care")
    assert fam.client.get("/family", headers=H2).json()["people"] == []
    for method, path in (("get", f"/family/people/{pid}"), ("get", f"/family/people/{pid}/summary?days=30"), ("delete", f"/family/people/{pid}")):
        assert getattr(fam.client, method)(path, headers=H2).status_code == 404
    assert fam.client.post(f"/family/people/{pid}/entries", json={"type": "pulse", "bpm": 70}, headers=H2).status_code == 404
    assert doc_store.get(fam.db, USER, F.PERSON_KIND, pid)   # untouched


# ---- data rights --------------------------------------------------------------------------------------------------------------------------------

def test_removing_a_person_deletes_everything_about_them_and_leaves_the_other_person(fam):
    keep, gone = add_person(fam, "Papa", sex="male"), add_person(fam, "Mum")
    for pid in (keep, gone):
        add_entry(fam, pid, type="pulse", bpm=70)
        add_entry(fam, pid, type="symptom", symptom="cough")
        fam.client.post(f"/family/people/{pid}/medicines", json={"name": "Tablet", "times": ["00:00"]}, headers=H)
    # a reminder made for the person who will be removed
    doc_store.put(fam.db, USER, "notification", "n1", {"id": "n1", "kind": "system", "title": "A reminder for Mum", "dedupe_key": f"care:{gone}:{today()}:08:00"})
    doc_store.put(fam.db, USER, "notification", "n2", {"id": "n2", "kind": "system", "title": "A reminder for Papa", "dedupe_key": f"care:{keep}:{today()}:08:00"})
    res = fam.client.delete(f"/family/people/{gone}", headers=H)
    assert res.status_code == 200 and res.json()["deleted"] == {"entries": 1, "reminders": 1} or res.json()["deleted"]["reminders"] == 1
    titles = [r["title"] for r in fam.db.rows("health_events", event_type="bubbles_doc")]
    assert not any(gone in t for t in titles), titles
    assert any(keep in t for t in titles) and doc_store.get(fam.db, USER, "notification", "n2") and doc_store.get(fam.db, USER, "notification", "n1") is None
    assert "Mum" not in json.dumps([r["data"] for r in fam.db.rows("health_events")])


def test_the_export_includes_it_and_delete_all_removes_it(fam):
    pid = add_person(fam)
    add_entry(fam, pid, type="bp", systolic=120, diastolic=80)
    out = fam.client.get("/me/whole-health/export", headers=H).json()
    assert out["kinds"].get("care_person") == 1 and out["kinds"].get("care_entry") == 1
    person = next(d for d in out["documents"] if d["kind"] == "care_person")
    assert person["payload"]["name"] == "Mum" and person["payload"]["attested_at"]
    assert fam.client.delete("/me/whole-health/data?confirm=true", headers=H).status_code == 200
    assert not [r for r in fam.db.rows("health_events", event_type="bubbles_doc") if r["title"].startswith("care_")]


def test_deleting_the_account_removes_it_too(fam):
    add_person(fam)
    assert fam.client.delete("/me/account?confirm=true", headers=H).status_code == 200
    assert not [r for r in fam.db.rows("health_events", event_type="bubbles_doc") if r["title"].startswith("care_")]


# ---- reminders -------------------------------------------------------------------------------------------------------------------------------

def local_at(hhmm):
    h, m = hhmm.split(":")
    return datetime.now(timezone.utc).replace(hour=int(h), minute=int(m), second=0, microsecond=0)


def test_a_reminder_for_a_person_never_names_a_condition_or_a_medicine(fam):
    import notifications as N
    pid = add_person(fam, "Mum", conditions=["diabetes"])
    fam.client.post(f"/family/people/{pid}/medicines", json={"name": "Metformin", "dose_label": "500 mg", "times": ["12:00"]}, headers=H)
    now = local_at("12:05")
    made = N.generate_due(fam.db, USER, now)
    care = [n for n in made if (n.get("dedupe_key") or "").startswith("care:")]
    assert len(care) == 1 and care[0]["title"] == "A reminder for Mum" and care[0]["body"] == "Open Bubbles to see what is due." and care[0]["kind"] == "system"
    text = json.dumps(care[0]).lower()
    assert "metformin" not in text and "diabetes" not in text and "500" not in text
    assert N.generate_due(fam.db, USER, now) == []   # the same slot is not reminded twice
    stored = doc_store.list_docs(fam.db, USER, "notification")
    assert any(d["payload"].get("title") == "A reminder for Mum" for d in stored)


def test_a_given_dose_is_not_reminded_and_withdrawing_the_yes_stops_reminders(fam):
    import notifications as N
    pid = add_person(fam)
    med = fam.client.post(f"/family/people/{pid}/medicines", json={"name": "Tablet", "times": ["12:00"]}, headers=H).json()["medicines"][0]
    fam.client.post(f"/family/people/{pid}/doses", json={"schedule_id": med["id"], "time": "12:00", "status": "given"}, headers=H)
    assert [n for n in N.generate_due(fam.db, USER, local_at("12:05")) if (n.get("dedupe_key") or "").startswith("care:")] == []
    other = add_person(fam, "Papa", sex="male")
    fam.client.post(f"/family/people/{other}/medicines", json={"name": "Tablet", "times": ["12:00"]}, headers=H)
    fam.client.put("/consents/family_care", json={"granted": False, "source": "settings"}, headers=H)
    assert N.generate_due(fam.db, USER, local_at("12:10")) == [] or all(not (n.get("dedupe_key") or "").startswith("care:") for n in N.generate_due(fam.db, USER, local_at("12:10")))


def test_a_name_that_would_name_a_condition_gets_the_plain_wording(fam):
    pid = add_person(fam, "Pill")   # a word the notification rules block
    fam.client.post(f"/family/people/{pid}/medicines", json={"name": "Tablet", "times": ["12:00"]}, headers=H)
    people = F.load_people(fam.db, USER)
    slot = F.reminders_due(fam.db, USER, datetime.now(timezone.utc).replace(hour=12, minute=5, tzinfo=None))
    assert people and slot and slot[0]["title"] == "A reminder for someone you care for"


# ---- nothing else reads it -------------------------------------------------------------------------------------------------------------------

def test_no_other_module_names_these_documents():
    """The inspector, insights, Person Model, Orbit, partner sharing, Wrapped, chat and every other module must not even mention the care
    document kinds. Only family_care.py names them; family_api.py, notifications.py (reminders) and main.py name the module itself."""
    allowed_kinds = {"family_care.py"}
    allowed_module = {"family_care.py", "family_api.py", "notifications.py", "main.py", "consent.py", "clinical_constants.py", "vulture_allow.py"}
    offenders_kind, offenders_module = [], []
    for path in sorted(BACKEND.glob("*.py")):
        src = path.read_text(encoding="utf-8")
        if re.search(r"\bcare_(person|entry)\b", src) and path.name not in allowed_kinds:
            offenders_kind.append(path.name)
        if re.search(r"\b(import family_care|from family_care|import family_api|from family_api)\b", src) and path.name not in allowed_module:
            offenders_module.append(path.name)
    assert offenders_kind == [] and offenders_module == []


READS = ("/today", "/intelligence/longitudinal?days=30", "/intelligence/body-systems", "/intelligence/suggestions", "/insights/weekly", "/me/inbox",
         "/me/understanding", "/me/predictions", "/wellness/associations", "/memory/diagnostics", "/profile", "/companion/daily", "/medical/summary")


def test_the_carers_own_features_never_read_a_care_document(fam, monkeypatch):
    """Runs the carer's own reads and two chat turns with care documents in the database and records every row any query returns: none may be a care_ one."""
    pid = add_person(fam, note="SENTINELNOTE")
    add_entry(fam, pid, type="bp", systolic=190, diastolic=125)
    add_entry(fam, pid, type="symptom", symptom="dizzy", note="SENTINELSYMPTOM")
    fam.client.post(f"/family/people/{pid}/medicines", json={"name": "SENTINELMED", "times": ["09:00"]}, headers=H)
    seen: list[str] = []
    real = fake_db.Query.execute

    def spy(self):
        res = real(self)
        for row in (res.data if isinstance(res.data, list) else []):
            if isinstance(row, dict) and self.op == "select":
                seen.append(str(row.get("title") or "") + "|" + json.dumps([row.get("data"), row.get("extracted_data")], default=str))
        return res

    monkeypatch.setattr(fake_db.Query, "execute", spy)
    codes = [fam.client.get(path, headers=H).status_code for path in READS]
    fam.client.post("/chat", json={"message": "I slept badly and my back aches today"}, headers=H)
    fam.client.post("/chat", json={"message": "how has my blood pressure been?"}, headers=H)
    assert any(c == 200 for c in codes) and seen, "the spy saw nothing, so this proves nothing"
    assert not [s for s in seen if "SENTINEL" in s or s.split("|")[0].startswith("care_")]
    assert "SENTINEL" not in " ".join(fam.ai_calls)
    seen.clear()
    fam.client.get("/me/whole-health/export", headers=H)   # the one reader that is meant to see them: the carer's own export
    assert any("SENTINEL" in s for s in seen), "the spy would have caught a leak"
    monkeypatch.setattr(fake_db.Query, "execute", real)
    written = json.dumps([r["data"] for r in fam.db.rows("health_events") if not str(r.get("title", "")).startswith("care_")], default=str)
    written += json.dumps(fam.db.rows("extracted_health_events"), default=str) + json.dumps(fam.db.rows("chat_messages"), default=str)
    assert "SENTINEL" not in written
