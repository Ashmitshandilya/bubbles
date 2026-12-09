"""Caring for a parent: a small, separate record a carer keeps for up to two adults they look after (Renovation 2, Phase F).

What is kept, as signed documents under the CARER's account (``doc_store``, no schema change) and apart from the carer's own data:

  * ``care_person`` / key = person id   a name or role ("Mum"), an age band, sex, conditions from a fixed list, a short note, the
                                        medicines (schedules, reusing ``med_schedule``), the questions for the next visit
  * ``care_entry``  / key = "<person id>:<YYYY-MM-DD>"   one document per person per day: readings (blood pressure, blood sugar,
                                        weight, pulse), symptoms from a fixed list, visits, and the "given" ticks for medicines

Rules this module keeps (tests pin each one):

  * ISOLATION. Nothing here is read by the carer's own insights, the inspector, the Person Model, Orbit, partner sharing, Wrapped or any
    model prompt, and it is not in chat. ``tests/test_family_care.py`` reads every module and fails if another one names these kinds.
  * CONSENT. Every read and write needs a current yes to ``family_care`` (consent.py). The reminders check it every time.
  * 18 AND OVER. The carer picks an age band that starts at 18, never a birth date.
  * URGENT READINGS. A reading past the urgent thresholds in ``clinical_constants`` shows the third-person urgent copy below, never a model
    reply. A reading inside the usual range is not called healthy: Bubbles only repeats what it was given. Missing data is a gap.
  * REMINDERS never name a condition or a medicine ("A reminder for Mum"), and go through ``notifications`` so quiet hours, the daily cap
    and the two phone yeses (push_fcm.py) still apply.
  * DATA RIGHTS. Removing a person deletes every document about them and the reminders made for them. The carer's export
    (``data_rights.export_documents``) and "delete all my data" (``doc_store.delete_everything``) cover these kinds without a special case.
"""
from __future__ import annotations

import re
import uuid
from datetime import date, datetime, timedelta, timezone
from typing import Any

import clinical_constants as K
import consent
import doc_store
import med_schedule as M
import notifications as N
from safety_engine import assess_safety, emergency_response, urgent_fallback_response
from wellness_common import InputError, fmt_hhmm, local_now, number, parse_date, parse_hhmm, text

PERSON_KIND = "care_person"
ENTRY_KIND = "care_entry"
PURPOSE = "family_care"
PID = re.compile(r"^[a-f0-9]{12}$")
EID = re.compile(r"^[a-f0-9]{8}$")
SEXES = ("female", "male", "prefer_not")
SEX_LABELS = {"female": "Female", "male": "Male", "prefer_not": "Not said"}
READING_TYPES = ("bp", "sugar", "weight", "pulse")
ENTRY_TYPES = READING_TYPES + ("symptom", "visit")
MEDICINE_KINDS = ("regular", "as_needed")
DOSE_STATUS = {"given": "taken", "skipped": "skipped"}   # what the carer taps, and what med_schedule stores
MAX_MEDICINES = 20
MAX_QUESTIONS = 20
MAX_PER_DAY = 40                  # entries of every kind on one day for one person
BACK_DAYS = 90                    # how far back a reading, symptom or visit can be dated
SUMMARY_DAYS = (30, 90)
NAME_OK = re.compile(r"^[^\W\d_](?:[^\W\d_]|[ '.\-]){0,23}$", re.UNICODE)

# ---- the third-person urgent copy (NEW wording: it goes into the clinical packet; the carer's own safety copy is not touched) -----------------
URGENT_TITLE = "This may need urgent care"
URGENT_ACTION = "Call 112 or take {name} to the nearest emergency department now."
URGENT_MORE = ("Stay with {name} until help arrives.",
               "Tell the doctor the reading and the time it was taken.",
               "Bubbles cannot tell what is causing this, and one reading is only part of the picture.")
SOON_LINE = "Worth mentioning to {name}'s doctor soon. Bubbles cannot tell what is causing a reading."
NOT_A_DIAGNOSIS = "Recorded by a family member in the Bubbles app. This is not a diagnosis, a prescription or medical advice."


def urgent_copy(name: str, reason: str | None = None) -> dict[str, Any]:
    return {"level": "urgent", "title": URGENT_TITLE, "action": URGENT_ACTION.format(name=name), "reason": reason,
            "lines": [line.format(name=name) for line in URGENT_MORE]}


def soon_copy(name: str, reason: str | None = None) -> dict[str, Any]:
    return {"level": "soon", "title": "Worth a mention", "action": SOON_LINE.format(name=name), "reason": reason, "lines": []}


# ---- consent ----------------------------------------------------------------------------------------------------------------------------

def allowed(db: Any, uid: str) -> bool:
    return consent.is_granted(db, uid, PURPOSE)


# ---- storage ----------------------------------------------------------------------------------------------------------------------------

def load_people(db: Any, uid: str) -> list[dict]:
    docs = doc_store.list_docs(db, uid, PERSON_KIND, limit=10, newest_first=False)
    return [{**d["payload"], "id": str(d["key"])} for d in docs if PID.match(str(d["key"]))][:K.FAMILY_MAX_PEOPLE + 3]


def load_person(db: Any, uid: str, pid: str) -> dict | None:
    if not PID.match(pid):
        return None
    payload = doc_store.get(db, uid, PERSON_KIND, pid)
    return {**payload, "id": pid} if payload else None


def save_person(db: Any, uid: str, person: dict) -> dict:
    doc_store.put(db, uid, PERSON_KIND, person["id"], {k: v for k, v in person.items() if k != "id"})
    return person


def _day_payload(pid: str, day: str, existing: dict | None) -> dict:
    base = {"person_id": pid, "date": day, "readings": [], "symptoms": [], "visits": [], "dose_docs": {}}
    return {**base, **(existing or {})}


def load_day(db: Any, uid: str, pid: str, day: str) -> dict:
    return _day_payload(pid, day, doc_store.get(db, uid, ENTRY_KIND, f"{pid}:{day}"))


def save_day(db: Any, uid: str, payload: dict) -> None:
    doc_store.put(db, uid, ENTRY_KIND, f"{payload['person_id']}:{payload['date']}", payload, when=f"{payload['date']}T12:00:00+00:00")


def load_days(db: Any, uid: str, pid: str, since: str) -> dict[str, dict]:
    """{date: day document} for one person from ``since`` on (newest 500 documents of the carer, which is far more than 90 days of two people)."""
    out: dict[str, dict] = {}
    for d in doc_store.list_docs(db, uid, ENTRY_KIND, limit=doc_store.LIST_LIMIT):
        p = d["payload"]
        if p.get("person_id") == pid and str(p.get("date") or "") >= since:
            out[p["date"]] = _day_payload(pid, p["date"], p)
    return out


def _delete_titles(db: Any, uid: str, kind: str, prefix: str) -> int:
    """Remove every document of ``kind`` whose key starts with ``prefix`` (a few passes, in chunks, until none is left)."""
    removed = 0
    for _ in range(5):
        rows = (db.table(doc_store.TABLE).select("id,title").eq("user_id", uid).eq("event_type", doc_store.EVENT_TYPE).eq("data->>kind", kind)
                .limit(2000).execute().data or [])
        ids = [r["id"] for r in rows if str(r.get("title") or "").startswith(f"{kind}:{prefix}")]
        if not ids:
            break
        for i in range(0, len(ids), doc_store.DELETE_CHUNK):
            db.table(doc_store.TABLE).delete().eq("user_id", uid).eq("event_type", doc_store.EVENT_TYPE).in_("id", ids[i:i + doc_store.DELETE_CHUNK]).execute()
        removed += len(ids)
    return removed


def delete_person(db: Any, uid: str, pid: str) -> dict[str, int]:
    """Everything about one person: the person, every day of entries and the reminders made for them."""
    entries = _delete_titles(db, uid, ENTRY_KIND, f"{pid}:")
    reminders = 0
    for d in doc_store.list_docs(db, uid, "notification", limit=doc_store.LIST_LIMIT):
        if str((d["payload"] or {}).get("dedupe_key") or "").startswith(f"care:{pid}:"):
            reminders += int(doc_store.delete(db, uid, "notification", str(d["key"])))
    doc_store.delete(db, uid, PERSON_KIND, pid)
    return {"entries": entries, "reminders": reminders}


# ---- the person -------------------------------------------------------------------------------------------------------------------------

def clean_name(raw: Any) -> str:
    name = (text(raw, 60, "name") or "").strip()
    if not name:
        raise InputError("Enter a name or a role, like Mum or Papa")
    if not NAME_OK.match(name):
        raise InputError("Use up to 24 letters for the name, like Mum or Papa")
    return name


def normalise_person(body: dict, existing: dict | None = None) -> dict[str, Any]:
    """The stored shape of a person from a request. ``existing`` keeps the medicines, questions and attestation on an edit."""
    now = datetime.now(timezone.utc).isoformat()
    cur = existing or {}
    band = str(body.get("age_band") or "").strip()
    if band not in K.FAMILY_AGE_BANDS:
        raise InputError("Choose an age band. Bubbles keeps notes for adults only (18 and over)")
    sex = str(body.get("sex") or "").strip().lower()
    if sex not in SEXES:
        raise InputError("Choose one of: female, male, not said")
    raw = body.get("conditions") or []
    if not isinstance(raw, list) or len(raw) > len(K.FAMILY_CONDITIONS) or any(c not in K.FAMILY_CONDITIONS for c in raw):
        raise InputError("Choose conditions from the list")
    if not cur and body.get("attested") is not True:
        raise InputError("Please confirm that this person knows you keep these notes and is fine with it")
    return {"name": clean_name(body.get("name")), "age_band": band, "sex": sex, "conditions": [c for c in K.FAMILY_CONDITIONS if c in raw],
            "note": text(body.get("note"), 200, "note"), "medicines": cur.get("medicines") or [], "questions": cur.get("questions") or [],
            "attested_at": cur.get("attested_at") or now, "created_at": cur.get("created_at") or now}


def public_person(person: dict) -> dict[str, Any]:
    return {"id": person["id"], "name": person["name"], "age_band": person["age_band"], "sex": person["sex"], "sex_label": SEX_LABELS[person["sex"]],
            "conditions": [{"id": c, "label": K.FAMILY_CONDITIONS[c]} for c in person.get("conditions", []) if c in K.FAMILY_CONDITIONS],
            "note": person.get("note")}


def screen_text(value: str | None) -> dict[str, Any] | None:
    """Free text goes through the safety engine before it is stored, as in setup. The engine reads what a person says about THEMSELVES, so
    this protects the carer: crisis wording or an urgent symptom they describe about themselves is answered with the usual copy (not changed
    here) and the text is not stored. A parent's urgent symptom is caught by the symptom list and the readings, not by free text.
    Returns None when the text is fine."""
    if not value:
        return None
    a = assess_safety(value)
    if a.crisis or a.state == "EMERGENCY":
        return {"kind": "crisis" if a.crisis else "urgent_self", "message": emergency_response(a)}
    if a.state == "URGENT":
        return {"kind": "urgent_self", "message": urgent_fallback_response(a)}
    return None


# ---- readings ---------------------------------------------------------------------------------------------------------------------------

def _num(body: dict, key: str, bounds: tuple[float, float], label: str) -> float:
    n = number(body.get(key), bounds[0], bounds[1], label, required=True)
    assert n is not None
    return n


def new_reading(kind: str, body: dict) -> dict[str, Any]:
    lim = K.FAMILY_READING_LIMITS
    if kind == "bp":
        sys_, dia = _num(body, "systolic", lim["systolic"], "top number"), _num(body, "diastolic", lim["diastolic"], "bottom number")
        if dia >= sys_:
            raise InputError("The top number should be higher than the bottom number")
        return {"type": "bp", "systolic": int(sys_), "diastolic": int(dia)}
    if kind == "sugar":
        when = str(body.get("when") or "random").strip().lower().replace(" ", "_")
        if when not in K.FAMILY_GLUCOSE_WHEN:
            raise InputError("Choose when it was taken: fasting, after a meal or any time")
        unit = str(body.get("unit") or "mg/dL").strip()
        if unit not in ("mg/dL", "mmol/L"):
            raise InputError("Choose mg/dL or mmol/L")
        raw = number(body.get("value"), 0.1, 1000, "blood sugar", required=True)
        assert raw is not None
        mg = raw * K.FAMILY_MMOL_TO_MGDL if unit == "mmol/L" else raw
        if not lim["glucose_mgdl"][0] <= mg <= lim["glucose_mgdl"][1]:
            raise InputError("That blood sugar looks like a typing slip. Please check it")
        return {"type": "sugar", "mgdl": int(round(mg)), "when": when}
    if kind == "weight":
        return {"type": "weight", "kg": round(_num(body, "kg", lim["weight_kg"], "weight"), 1)}
    return {"type": "pulse", "bpm": int(_num(body, "bpm", lim["pulse_bpm"], "pulse"))}


def assess_reading(r: dict) -> tuple[str | None, str | None]:
    """(level, reason): level is "urgent", "soon" or None. Weight has no limit: it is only shown with its trend."""
    t = r["type"]
    if t == "bp":
        s, d = r["systolic"], r["diastolic"]
        if s >= K.FAMILY_BP_URGENT_MMHG[0] or d >= K.FAMILY_BP_URGENT_MMHG[1]:
            return "urgent", "This blood pressure is very high."
        if s < K.FAMILY_BP_URGENT_LOW_SYSTOLIC_MMHG:
            return "urgent", "This blood pressure is very low."
        if s >= K.FAMILY_BP_SOON_HIGH_MMHG[0] or d >= K.FAMILY_BP_SOON_HIGH_MMHG[1]:
            return "soon", "This blood pressure is above the usual range."
        if s < K.FAMILY_BP_SOON_LOW_SYSTOLIC_MMHG:
            return "soon", "This blood pressure is below the usual range."
    elif t == "sugar":
        mg = r["mgdl"]
        if mg < K.FAMILY_GLUCOSE_URGENT_LOW_MGDL:
            return "urgent", "This blood sugar is very low."
        if mg >= K.FAMILY_GLUCOSE_URGENT_HIGH_MGDL:
            return "urgent", "This blood sugar is very high."
        if mg < K.FAMILY_GLUCOSE_SOON_LOW_MGDL:
            return "soon", "This blood sugar is below the usual range."
        if mg >= K.FAMILY_GLUCOSE_SOON_HIGH_MGDL:
            return "soon", "This blood sugar is above the usual range."
    elif t == "pulse":
        bpm = r["bpm"]
        if bpm < K.FAMILY_PULSE_URGENT_BPM[0] or bpm >= K.FAMILY_PULSE_URGENT_BPM[1]:
            return "urgent", "This pulse is very slow or very fast."
        if bpm < K.FAMILY_PULSE_SOON_BPM[0] or bpm > K.FAMILY_PULSE_SOON_BPM[1]:
            return "soon", "This pulse is outside the usual range."
    return None, None


def symptom_level(symptom: str) -> tuple[str | None, str | None]:
    if symptom in K.FAMILY_URGENT_SYMPTOMS:
        return "urgent", f"{K.FAMILY_SYMPTOMS[symptom]} was noted."
    return None, None


def attention_for(level: str | None, reason: str | None, name: str) -> dict[str, Any] | None:
    if level == "urgent":
        return urgent_copy(name, reason)
    if level == "soon":
        return soon_copy(name, reason)
    return None


def describe_reading(r: dict) -> str:
    t = r["type"]
    if t == "bp":
        return f"Blood pressure {r['systolic']}/{r['diastolic']} mmHg"
    if t == "sugar":
        return f"Blood sugar {r['mgdl']} mg/dL ({r['when'].replace('_', ' ')})"
    if t == "weight":
        return f"Weight {r['kg']:g} kg"
    return f"Pulse {r['bpm']} per minute"


# ---- adding and removing entries -------------------------------------------------------------------------------------------------------

def pick_day(raw: Any, today: date) -> date:
    if raw in (None, ""):
        return today
    d = parse_date(raw, "date")
    if d > today:
        raise InputError("The date can't be in the future")
    if (today - d).days > BACK_DAYS:
        raise InputError(f"The date can be at most {BACK_DAYS} days ago")
    return d


def add_entry(db: Any, uid: str, person: dict, body: dict, local: datetime) -> dict[str, Any]:
    """Validate and store one reading, symptom or visit. Returns {"entry", "attention"}."""
    kind = str(body.get("type") or "")
    if kind not in ENTRY_TYPES:
        raise InputError("Choose what to add: blood pressure, blood sugar, weight, pulse, a symptom or a visit")
    day = pick_day(body.get("date"), local.date())
    when = fmt_hhmm(parse_hhmm(body["time"], "time")) if body.get("time") not in (None, "") else fmt_hhmm(local.hour * 60 + local.minute)
    if day == local.date() and parse_hhmm(when) > local.hour * 60 + local.minute + 5:
        raise InputError("The time can't be in the future")
    name = person["name"]
    level = reason = None
    if kind in READING_TYPES:
        entry = {**new_reading(kind, body), "time": when}
        level, reason = assess_reading(entry)
        slot = "readings"
    elif kind == "symptom":
        symptom = str(body.get("symptom") or "")
        if symptom not in K.FAMILY_SYMPTOMS:
            raise InputError("Choose a symptom from the list")
        entry = {"type": "symptom", "symptom": symptom, "note": text(body.get("note"), 200, "note"), "time": when}
        flagged = screen_text(entry["note"])
        if flagged:
            return {"entry": None, "safety": flagged}
        level, reason = symptom_level(symptom)
        slot = "symptoms"
    else:
        entry = {"type": "visit", "with": text(body.get("with"), 80, "who they saw"), "note": text(body.get("note"), 400, "note"), "time": when}
        if not entry["with"] and not entry["note"]:
            raise InputError("Add who they saw or a short note")
        flagged = screen_text(f"{entry['with'] or ''} {entry['note'] or ''}".strip())
        if flagged:
            return {"entry": None, "safety": flagged}
        slot = "visits"
    payload = load_day(db, uid, person["id"], day.isoformat())
    if sum(len(payload[s]) for s in ("readings", "symptoms", "visits")) >= MAX_PER_DAY:
        raise InputError("That is the most Bubbles can keep for one day")
    entry["id"] = uuid.uuid4().hex[:8]
    payload[slot].append(entry)
    save_day(db, uid, payload)
    return {"entry": {**entry, "date": day.isoformat()}, "attention": attention_for(level, reason, name)}


def parse_ref(ref: str) -> tuple[str, str]:
    day, _, eid = ref.partition("_")
    if not EID.match(eid):
        raise InputError("That entry was not found")
    return parse_date(day, "date").isoformat(), eid


def remove_entry(db: Any, uid: str, person: dict, ref: str) -> bool:
    day, eid = parse_ref(ref)
    payload = load_day(db, uid, person["id"], day)
    found = False
    for slot in ("readings", "symptoms", "visits"):
        kept = [e for e in payload[slot] if e.get("id") != eid]
        found = found or len(kept) != len(payload[slot])
        payload[slot] = kept
    if found:
        save_day(db, uid, payload)
    return found


def add_question(person: dict, raw: Any) -> dict:
    question = text(raw, 200, "question")
    if not question:
        raise InputError("Write the question first")
    if len(person["questions"]) >= MAX_QUESTIONS:
        raise InputError("That is the most questions Bubbles can keep. Remove one first")
    flagged = screen_text(question)
    if flagged:
        return {"person": person, "safety": flagged}
    return {"person": {**person, "questions": [*person["questions"], {"id": uuid.uuid4().hex[:8], "text": question}]}}


# ---- medicines and the "given" tick ---------------------------------------------------------------------------------------------------

def add_medicine(person: dict, body: dict, today: date) -> dict:
    if len(person["medicines"]) >= MAX_MEDICINES:
        raise InputError("That is the most medicines Bubbles can keep. Remove one first")
    kind = str(body.get("kind") or "regular")
    if kind not in MEDICINE_KINDS:
        raise InputError("Choose daily times, or as needed")
    sched = M.normalize_schedule({**body, "kind": kind}, today)
    keep = {k: sched[k] for k in ("name", "dose_label", "kind", "times", "weekdays", "start_date", "end_date", "active") if k in sched}
    return {**person, "medicines": [*person["medicines"], {**keep, "id": uuid.uuid4().hex[:12]}]}


def remove_medicine(person: dict, sid: str) -> dict | None:
    kept = [m for m in person["medicines"] if m["id"] != sid]
    return {**person, "medicines": kept} if len(kept) != len(person["medicines"]) else None


def record_given(db: Any, uid: str, person: dict, body: dict, local: datetime) -> dict[str, Any]:
    sched = next((m for m in person["medicines"] if m["id"] == body.get("schedule_id")), None)
    if sched is None:
        raise InputError("Choose one of the medicines you added")
    status = DOSE_STATUS.get(str(body.get("status") or ""))
    if status is None:
        raise InputError("Choose given or skipped")
    day = pick_day(body.get("date"), local.date())
    if (local.date() - day).days > 3:
        raise InputError("A dose can be ticked for today or the last three days")
    payload = load_day(db, uid, person["id"], day.isoformat())
    dose, rec, _delta = M.record_dose(sched, payload["dose_docs"].get(sched["id"]), day=day, time_key=body.get("time"), status=status,
                                     now_utc=datetime.now(timezone.utc), now_local=local, reason=body.get("reason"))
    payload["dose_docs"][sched["id"]] = dose
    save_day(db, uid, payload)
    return rec


def due_today(db: Any, uid: str, person: dict, local: datetime) -> dict[str, Any]:
    if not person["medicines"]:
        return {"date": local.date().isoformat(), "items": [], "as_needed": [], "pill_free": [], "counts": {}}
    day = load_day(db, uid, person["id"], local.date().isoformat())
    return M.due_list(person["medicines"], day["dose_docs"], local)


def reminders_due(db: Any, uid: str, local: datetime) -> list[dict[str, str]]:
    """[{"key", "title"}] for the doses due now, one per person per time. The text never names a condition or a medicine."""
    if not allowed(db, uid):
        return []
    out = []
    for person in load_people(db, uid):
        if not person.get("medicines"):
            continue
        for time in sorted({i["time"] for i in due_today(db, uid, person, local)["items"] if i["status"] == "due" and not i["placebo"]}):
            who = person["name"] if N.is_generic(person["name"]) else "someone you care for"
            out.append({"key": f"care:{person['id']}:{local.date().isoformat()}:{time}", "title": f"A reminder for {who}"})
    return out


# ---- the person's view and the doctor summary --------------------------------------------------------------------------------------------

def _moment(day: str, time: str) -> datetime:
    return datetime.fromisoformat(f"{day}T{time}:00")


def _readings(days: dict[str, dict]) -> list[dict]:
    out = [{**r, "date": d} for d, p in days.items() for r in p["readings"]]
    return sorted(out, key=lambda r: (r["date"], r.get("time", "")), reverse=True)


def view(db: Any, uid: str, person: dict, local: datetime) -> dict[str, Any]:
    since = (local.date() - timedelta(days=BACK_DAYS)).isoformat()
    days = load_days(db, uid, person["id"], since)
    name = person["name"]
    readings = _readings(days)
    latest: dict[str, Any] = {t: None for t in READING_TYPES}
    for r in readings:
        if latest[r["type"]] is None:
            level, reason = assess_reading(r)
            latest[r["type"]] = {**r, "text": describe_reading(r), "attention": attention_for(level, reason, name)}
    cutoff = local - timedelta(hours=24)
    attention = []
    for r in readings:   # only what was entered in the last day raises the card, so an old high reading does not shout forever
        level, reason = assess_reading(r)
        if level and _moment(r["date"], r.get("time", "00:00")) >= cutoff:
            attention.append({**attention_for(level, reason, name), "what": describe_reading(r), "date": r["date"], "time": r.get("time")})
    symptoms = sorted(({**s, "date": d, "label": K.FAMILY_SYMPTOMS.get(s["symptom"], s["symptom"])} for d, p in days.items() for s in p["symptoms"]),
                      key=lambda s: (s["date"], s.get("time", "")), reverse=True)
    for s in symptoms:
        level, reason = symptom_level(s["symptom"])
        if level and _moment(s["date"], s.get("time", "00:00")) >= cutoff:
            attention.append({**urgent_copy(name, reason), "what": s["label"], "date": s["date"], "time": s.get("time")})
    visits = sorted(({**v, "date": d} for d, p in days.items() for v in p["visits"]), key=lambda v: (v["date"], v.get("time", "")), reverse=True)
    attention.sort(key=lambda a: (a["level"] != "urgent", ""))
    return {"person": public_person(person), "today": due_today(db, uid, person, local), "latest": latest, "attention": attention,
            "recent_readings": [{**r, "text": describe_reading(r), "level": assess_reading(r)[0]} for r in readings[:30]],
            "recent_symptoms": symptoms[:30], "visits": visits[:20], "questions": person["questions"],
            "medicines": [{**m, "describe": M.describe(m)} for m in person["medicines"]]}


SERIES = {"bp": (("systolic", "top number", "mmHg", 5.0), ("diastolic", "bottom number", "mmHg", 3.0)), "sugar": (("mgdl", "blood sugar", "mg/dL", 10.0),),
          "weight": (("kg", "weight", "kg", 1.0),), "pulse": (("bpm", "pulse", "per minute", 5.0),)}
MIN_FOR_TREND = 4
TYPE_LABEL = {"bp": "Blood pressure", "sugar": "Blood sugar", "weight": "Weight", "pulse": "Pulse"}


def _median(values: list[float]) -> float:
    v = sorted(values)
    mid = len(v) // 2
    return v[mid] if len(v) % 2 else (v[mid - 1] + v[mid]) / 2


def trend_sentence(label: str, unit: str, values: list[float], tolerance: float) -> str:
    """The person's own trend: the later half of the readings against the earlier half. Too few readings is a gap, not a calm line."""
    if len(values) < MIN_FOR_TREND:
        return f"Not enough {label} readings to show a trend ({len(values)} so far)."
    half = len(values) // 2
    before, after = _median(values[:half]), _median(values[-half:])
    diff = after - before
    if abs(diff) < tolerance:
        return f"{label.capitalize()} has been about the same lately (around {after:g} {unit})."
    word = "higher" if diff > 0 else "lower"
    return f"{label.capitalize()} has been {word} lately: around {before:g} {unit} earlier, around {after:g} {unit} now."


def summary(db: Any, uid: str, person: dict, local: datetime, window: int) -> dict[str, Any]:
    """The doctor summary for the last ``window`` days (30 or 90)."""
    if window not in SUMMARY_DAYS:
        raise InputError("Choose the last 30 days or the last 90 days")
    today = local.date()
    start = today - timedelta(days=window - 1)
    days = {d: p for d, p in load_days(db, uid, person["id"], start.isoformat()).items() if d <= today.isoformat()}
    name = person["name"]
    readings = list(reversed(_readings(days)))   # oldest first for the trend
    sections = []
    for t in READING_TYPES:
        rows = [r for r in readings if r["type"] == t]
        if not rows:
            sections.append({"type": t, "label": TYPE_LABEL[t], "count": 0, "gap": f"No {TYPE_LABEL[t].lower()} readings in these {window} days.", "trend": [], "readings": []})
            continue
        trends = [trend_sentence(label, unit, [r[key] for r in rows], tol) for key, label, unit, tol in SERIES[t]]
        flagged = []
        for r in rows:
            level, reason = assess_reading(r)
            if level:
                flagged.append({"date": r["date"], "text": describe_reading(r), "level": level})
        sections.append({"type": t, "label": TYPE_LABEL[t], "count": len(rows), "gap": None, "trend": trends, "flagged": flagged,
                         "latest": {**rows[-1], "text": describe_reading(rows[-1])},
                         "readings": [{"date": r["date"], "time": r.get("time"), "text": describe_reading(r)} for r in rows]})
    dose_docs = {(sid, p["date"]): dp for p in days.values() for sid, dp in p["dose_docs"].items() if dp.get("date")}
    adh = M.adherence(person["medicines"], dose_docs, local, window) if person["medicines"] else None
    meds = []
    for m in person["medicines"]:
        c = (adh or {"per_schedule": {}})["per_schedule"].get(m["id"], {"taken": 0, "skipped": 0, "not_recorded": 0})
        reasons: dict[str, int] = {}
        for (sid, _d), dp in dose_docs.items():
            if sid == m["id"]:
                for rec in (dp.get("doses") or {}).values():
                    if rec.get("status") == "skipped":
                        reasons[rec.get("reason", "other")] = reasons.get(rec.get("reason", "other"), 0) + 1
        meds.append({"name": m["name"], "dose_label": m.get("dose_label"), "schedule": M.describe(m), "given": c["taken"], "skipped": c["skipped"],
                     "not_recorded": c["not_recorded"], "skip_reasons": reasons})
    counts: dict[str, dict[str, Any]] = {}
    for d in sorted(days):
        for s in days[d]["symptoms"]:
            c = counts.setdefault(s["symptom"], {"label": K.FAMILY_SYMPTOMS.get(s["symptom"], s["symptom"]), "times": 0, "first": d, "last": d})
            c["times"] += 1
            c["last"] = d
    visits = [{"date": d, "with": v.get("with"), "note": v.get("note")} for d in sorted(days, reverse=True) for v in days[d]["visits"]]
    return {"person": public_person(person), "window_days": window, "from": start.isoformat(), "to": today.isoformat(), "generated_on": today.isoformat(),
            "readings": sections, "medicines": meds, "medicines_note": ("Doses are the ones ticked in the app. A dose with no tick is not recorded, which is not the same as missed. "
                                                                          + M.PRESCRIBER_NOTE),
            "symptoms": sorted(counts.values(), key=lambda c: (-c["times"], c["label"])), "visits": visits, "questions": person["questions"],
            "note": NOT_A_DIAGNOSIS}
