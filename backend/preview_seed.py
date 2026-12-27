"""DEV ONLY. Seeds the preview database through the real endpoints: about 60 days of believable SYNTHETIC history for a demo person.

Real patterns are planted on purpose (longer sleep goes with a better mood; activity goes with better sleep the next night) so the
association engine has something true to find. Nothing here is real data.
"""
from __future__ import annotations

import random
from datetime import datetime, timedelta, timezone

from fastapi.testclient import TestClient

DAYS = 60
H = {"Authorization": "Bearer preview"}


def seed(app, db, user_id: str) -> dict:
    rng = random.Random(7)
    client = TestClient(app, raise_server_exceptions=False)
    today = datetime.now(timezone.utc).date()
    counts: dict[str, int] = {}

    def post(path: str, body: dict, key: str) -> None:
        r = client.post(path, json=body, headers=H)
        if r.status_code < 300:
            counts[key] = counts.get(key, 0) + 1

    db.table("profiles").insert({"id": user_id, "display_name": "Sushu", "date_of_birth": "1999-03-14", "height_cm": 162, "gender": "female",
                                 "timezone": "Asia/Kolkata", "created_at": (today - timedelta(days=75)).isoformat()}).execute()

    meals = [("Poha with peanuts and a cup of chai", 320, "breakfast"), ("Dal, 2 rotis, sabzi and curd", 520, "lunch"), ("Idli with sambar", 300, "breakfast"),
             ("Paneer bhurji and a roti", 410, "dinner"), ("Rajma chawal", 560, "lunch"), ("Khichdi with ghee", 430, "dinner"), ("Fruit and nuts", 180, "snack")]
    for i in range(DAYS, 0, -1):
        d = today - timedelta(days=i)
        iso = d.isoformat()
        active = rng.random() < 0.55
        minutes = rng.choice([20, 30, 40, 45, 60]) if active else 0
        # planted pattern 1: activity yesterday goes with better sleep tonight
        prev_active = (today - timedelta(days=i + 1)).toordinal() % 2 == 0
        hours = round(max(4.5, min(9.2, 6.4 + (0.9 if prev_active else -0.2) + rng.uniform(-0.8, 0.8))), 1)
        quality = max(1, min(10, round(4 + (hours - 6) * 1.1 + rng.uniform(-1, 1))))
        # planted pattern 2: longer sleep goes with a better mood
        mood = max(1, min(10, round(2.5 + hours * 0.75 + rng.uniform(-1.2, 1.2))))
        # bedtime and wake time as well (the body clock reads them): up at 07:00 on weekdays, 09:00 on Saturday and Sunday, bed = wake minus the hours
        wake_min = (9 if d.weekday() >= 5 else 7) * 60
        bed_min = (wake_min - round(hours * 60)) % 1440
        post("/wellness/sleep/log", {"date": iso, "duration": hours, "quality": quality, "bedtime": f"{bed_min // 60:02d}:{bed_min % 60:02d}",
                                     "wake": f"{wake_min // 60:02d}:00"}, "sleep")
        post("/health/mood", {"date": iso, "mood": mood}, "mood")
        if minutes:
            post("/health/activity", {"date": iso, "type": rng.choice(["Walk", "Yoga", "Cycling", "Dance workout"]), "duration": minutes, "intensity": "moderate"}, "activity")
        for _ in range(rng.randint(2, 5)):
            post("/health/hydration", {"date": iso, "volume": rng.choice([250, 300, 500]), "type": "water"}, "hydration")
        for desc, kcal, meal in rng.sample(meals, 3):
            post("/health/nutrition", {"date": iso, "description": desc, "calories": kcal, "meal_type": meal}, "nutrition")
        if i % 5 == 0:
            post("/health/weight", {"date": iso, "weight": round(129 + rng.uniform(-1.2, 1.2), 1)}, "weight")
        if i % 4 == 0:
            post("/health/vitals", {"date": iso, "heart_rate": rng.randint(66, 78), "blood_pressure": "112/72"}, "vitals")
        if rng.random() < 0.12:
            post("/health/symptoms", {"date": iso, "symptom": "Headache", "severity": rng.randint(2, 5)}, "symptoms")

    # a chosen bedtime, and calm time on about half the evenings (longer sleep the morning after, so the engine has something true to find)
    post("/wellness/sleep/goal", {"hours": 8, "bedtime": "23:00"}, "sleep_goal")
    import doc_store
    for i in range(DAYS, 1, -1):
        if rng.random() < 0.5:
            night = today - timedelta(days=i)
            doc_store.put(db, user_id, "calm_session", f"seed{i:03d}abcdef", {"kind": rng.choice(["paced", "box", "winddown", "rain"]), "minutes": rng.choice([3, 5, 10, 20]),
                                                                             "date": night.isoformat(), "night": night.isoformat(),
                                                                             "mood_before": rng.choice([2, 3, 3, 4]), "mood_after": rng.choice([3, 4, 4, 5])})
    counts["calm_sessions"] = len(doc_store.list_docs(db, user_id, "calm_session", 400))

    # long screen days with tired eyes, so the eyes show a status on the body map
    for i in (1, 2, 4, 6):
        post("/health/eyes", {"date": (today - timedelta(days=i)).isoformat(), "screen_hours": 8, "comfort": 2, "symptoms": ["dry", "strained"]}, "eyes")

    # a regular 28 day cycle, today is mid-cycle (day 14)
    for k in range(7):
        start = today - timedelta(days=13 + 28 * k)
        post("/health/cycle", {"date": start.isoformat(), "phase": "period"}, "cycle")

    post("/health/medications", {"name": "Folic acid", "dosage": "as prescribed", "reason": "Supplement"}, "medications")
    post("/health/conditions", {"condition_name": "Mild iron deficiency", "status": "Managed", "diagnosed_date": "2025-11-02"}, "conditions")
    post("/health/allergies", {"allergen": "Penicillin", "reaction_type": "Rash", "severity": "Moderate"}, "allergies")
    post("/health/labs", {"test_name": "Ferritin", "value": "21", "unit": "ng/mL", "reference_range": "15-150", "test_date": (today - timedelta(days=30)).isoformat()}, "labs")
    post("/health/labs", {"test_name": "TSH", "value": "2.4", "unit": "mIU/L", "reference_range": "0.4-4.0", "test_date": (today - timedelta(days=30)).isoformat()}, "labs")
    post("/health/visits", {"visit_date": (today - timedelta(days=21)).isoformat(), "doctor_name": "Dr. Mehta", "specialty": "Gynaecology", "reason": "Routine check"}, "visits")

    # a short conversation, written straight into the chat tables
    now = datetime.now(timezone.utc)
    conv = "11111111-1111-1111-1111-111111111111"
    db.table("chat_conversations").insert({"id": conv, "user_id": user_id, "title": "Headaches and sleep", "created_at": (now - timedelta(hours=3)).isoformat(),
                                           "updated_at": (now - timedelta(hours=3)).isoformat()}).execute()
    thread = [("user", "I have had headaches this week and I'm sleeping badly."),
              ("bubbles", "That sounds draining. Poor sleep and headaches often feed each other, so it helps to look at both together.\n\nIn your logs, the nights you slept longer were followed by better moods. Want me to line up your headache days with your sleep?")]
    for n, (role, text) in enumerate(thread):
        db.table("chat_messages").insert({"id": f"22222222-2222-2222-2222-22222222220{n}", "conversation_id": conv, "user_id": user_id, "role": role, "content": text,
                                          "metadata": {}, "created_at": (now - timedelta(hours=3, minutes=-n)).isoformat()}).execute()
    counts["chat_messages"] = len(thread)
    # the demo person has finished first-run setup (a female body), so every screen is reachable in the preview
    # The answers follow the current question bank (backend/onboarding.py); a failed save stops the preview loudly instead of leaving
    # every screen on /onboarding.
    answers = {"preferred_name": "Sushu", "birth_date": "1999-03-14", "body": "female", "language": "english", "main_goal": "sleep",
               "conditions_any": "no", "sleep_pattern": "six_seven", "stress_level": "sometimes", "tone": "gentle_warm", "periods": "regular"}
    saved = client.put("/onboarding/answers", json={"answers": answers}, headers=H)
    done = client.post("/onboarding/complete", headers=H)
    if saved.status_code >= 300 or done.status_code >= 300:
        raise RuntimeError(f"preview setup did not finish: {saved.status_code} {saved.text[:200]} / {done.status_code} {done.text[:200]}")
    counts["onboarding"] = 1
    counts.update(seed_family(client, today, rng))
    counts.update(seed_quit(client, today))
    counts.update(seed_launch(db))
    return counts


def seed_family(client: TestClient, today, rng: random.Random) -> dict:
    """The carer's notes for a made-up parent ("Mum"), so /family and the doctor summary have something to show. Synthetic."""
    hash_ = next(p["text_hash"] for p in client.get("/consents", headers=H).json()["purposes"] if p["id"] == "family_care")
    if client.put("/consents/family_care", json={"granted": True, "source": "settings", "text_hash": hash_}, headers=H).status_code >= 300:
        return {}
    made = client.post("/family/people", headers=H, json={"name": "Mum", "age_band": "65-74", "sex": "female", "conditions": ["high_bp", "diabetes"], "attested": True})
    if made.status_code >= 300:
        return {}
    pid = made.json()["person"]["id"]
    n = 0

    def add(**body) -> None:
        nonlocal n
        n += client.post(f"/family/people/{pid}/entries", json=body, headers=H).status_code < 300

    for back in range(29, -1, -1):
        day = (today - timedelta(days=back)).isoformat()
        if back % 3 == 2:
            continue   # a few missing days stay missing: the chart shows a gap, not a guess
        add(type="bp", date=day, time="08:10", systolic=round(148 - (29 - back) * 0.6 + rng.uniform(-4, 4)), diastolic=round(92 - (29 - back) * 0.3 + rng.uniform(-3, 3)))
        if back % 2 == 0:
            add(type="sugar", date=day, time="07:30", value=round(112 + rng.uniform(-10, 14)), unit="mg/dL", when="fasting")
        if back % 5 == 0:
            add(type="weight", date=day, time="07:00", kg=round(61.8 - back * 0.02 + rng.uniform(-0.2, 0.2), 1))
        add(type="pulse", date=day, time="08:12", bpm=round(74 + rng.uniform(-5, 5)))
    add(type="symptom", symptom="dizzy", date=(today - timedelta(days=4)).isoformat(), time="10:00")
    add(type="symptom", symptom="tired", date=(today - timedelta(days=2)).isoformat(), time="16:00", note="After the walk")
    add(type="visit", date=(today - timedelta(days=12)).isoformat(), time="11:00", **{"with": "Dr. Rao"}, note="Routine check. Asked for a sugar test next month.")
    client.post(f"/family/people/{pid}/questions", json={"text": "Should the morning walk be longer?"}, headers=H)
    for name, dose, times in (("Amlodipine", "1 tablet", ["08:00"]), ("Metformin", "1 tablet", ["08:30", "20:30"])):
        client.post(f"/family/people/{pid}/medicines", json={"name": name, "dose_label": dose, "times": times}, headers=H)
    return {"family_entries": n}


def seed_quit(client: TestClient, today) -> dict:
    """A made-up tobacco plan with a week of check-ins (a slip, a gap and an urge), so /quit has something to show. Synthetic."""
    hash_ = next(p["text_hash"] for p in client.get("/consents", headers=H).json()["purposes"] if p["id"] == "quit_support")
    if client.put("/consents/quit_support", json={"granted": True, "source": "settings", "text_hash": hash_}, headers=H).status_code >= 300:
        return {}
    made = client.put("/quit/plans/tobacco", headers=H, json={"goal": "quit", "forms": ["smoking"], "reasons": ["More breath for the stairs", "My family"],
                                                              "if_then": [{"when": "I finish lunch", "then": "I walk for five minutes"}], "daily_spend": 120})
    if made.status_code >= 300:
        return {}
    n = 0
    for back, status in ((6, "on_track"), (5, "on_track"), (4, "on_track"), (3, "urge"), (2, "slip"), (0, "on_track")):   # day 1 is left unchecked: a gap
        n += client.post("/quit/checkin", json={"habit": "tobacco", "status": status, "date": (today - timedelta(days=back)).isoformat()}, headers=H).status_code < 300
    client.post("/quit/urges", json={"habit": "tobacco", "intensity": 7, "trigger": "after_meal", "helped": "breathing"}, headers=H)
    return {"quit_checkins": n}
def seed_launch(db) -> dict:
    """DEV ONLY. The evidence store holds every cited source except the last page's, and the first three pages are marked reviewed, so the admin Launch tab and
    the open and hidden states of /learn can be seen."""
    import learn_pages
    pages = learn_pages.pages()
    for page in pages[:-1]:
        for url in page["urls"]:
            db.table("rag_documents").insert({"source_url": url, "scope": "global", "title": page["title"]}).execute()
    for page in pages[:3]:
        db.table("bubbles_learn_review").insert({"slug": page["slug"], "reviewed": True}).execute()
    return {"learn_reviewed": 3}


def seed_crowd(db, people: int = 140) -> dict:
    """DEV ONLY. A synthetic crowd for the admin Insights preview: accounts that exist only as numbered ids with a daily-look preferences document, three items in
    different states and a ledger each, plus a week of nightly batches and canary results as technical events. No real person, no words, no health data."""
    import doc_store
    import inbox_rank as rank
    import inspector
    import ops_telemetry

    rng = random.Random(11)
    today = datetime.now(timezone.utc).date()
    for i in range(people):
        uid = f"00000000-0000-4000-8000-{i + 1000:012d}"
        day = today.isoformat()
        sent = [(today - timedelta(days=k)).isoformat() for k in range(14) if rng.random() < 0.35]
        prefs = {**rank.default_prefs(), "enabled": rng.random() > 0.12, "last_open": day, "pushes": sent, "opens": [{"d": d, "m": 600} for d in sent if rng.random() < 0.55]}
        doc_store.put(db, uid, inspector.PREFS, "me", prefs)
        for ref, kind, area in (("link:sleep_hours->mood", "insight", "sleep"), ("gap:mood", "question", "mind"), ("care:symptom:headache", "care", "body")):
            if rng.random() < 0.15:
                continue
            status = rng.choices(["useful", "answered", "later", "fewer", "new"], [5, 3, 2, 1, 4])[0]
            if kind == "care":
                status = "new"
            iid = inspector.item_id(day, ref)
            doc_store.put(db, uid, inspector.ITEM, iid, {"id": iid, "day": day, "ref": ref, "kind": kind, "area": area, "text": "synthetic", "why": {}, "status": status})
        doc_store.put(db, uid, "prediction_ledger", "main", {"stats": {"sleep_hours->mood": {"hit": rng.randint(3, 9), "miss": rng.randint(1, 4)},
                                                                       "activity_minutes->sleep_hours": {"hit": rng.randint(2, 7), "miss": rng.randint(1, 5)}}, "entries": []})
    now = datetime.now(timezone.utc)
    for k in range(7, 0, -1):
        at = (now - timedelta(days=k, hours=2)).isoformat()
        seq = 10_000 + k * 2
        batch = {"event": "batch", "people": people, "inspected": people - rng.randint(0, 2), "skipped": rng.randint(0, 6), "failed": rng.randint(0, 2), "items": people * 2 + rng.randint(-8, 8),
                 "pushed": rng.randint(20, 45), "duration_ms": rng.randint(40_000, 90_000)}
        ops_telemetry._ring.append({"seq": seq, "at": at, "kind": "inspector", "request_id": None, "data": batch})
        ops_telemetry._ring.append({"seq": seq + 1, "at": at, "kind": "inspector", "request_id": None,
                                    "data": {"event": "canary", "canary_people": 200, "canary_false": rng.randint(1, 8)}})
    return {"crowd": people}
