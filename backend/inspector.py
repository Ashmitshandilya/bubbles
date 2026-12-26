"""The daily inspector: once a day Bubbles looks over a person's logs and puts one to three explained items in their "For you" inbox.

Deterministic Python with fixed wording: no model, no cost, nothing invented. Every step is a pure function with its own tests (``baselines``,
``inbox_rank``, ``candidates`` below); the functions that read and write only call them.

What is stored (signed documents in ``doc_store``, so no schema change, and "delete all my data" removes them):
  * ``inbox_item`` / ``<day>:<hash>``: one item, its wording, its evidence and what the person did with it;
  * ``inbox_prefs`` / ``me``: the on/off switch, what the person finds useful (a Beta count per kind and area), what was said when, when they open the app;
  * ``inspector_run`` / ``last``: the local day, the stage, the ids of the day's items and counts. It is written LAST, and the inbox shows only the items
    it names, so a run that fails half way shows nothing, and a run twice in a day changes nothing.

Two triggers, both idempotent: ``run_batch`` (the guarded cron endpoint, fair and resumable batches with a time budget and a circuit breaker) and
``today`` (opening Today: the cheap steps run inline, the full look runs in a background thread for the next open).
"""
from __future__ import annotations

import hashlib
import os
import re
import threading
import time
from datetime import date, datetime, timedelta, timezone
from typing import Any, Callable

import association_insights as ai
import association_loader
import baselines
import correlation_core as cc
import admin_settings
import admin_wording
import doc_store
import experiments
import feature_flags
import inbox_rank as rank
import inspector_loop
import mind_checkins as Mind
import open_threads
import orbit_knowledge
import parallel
import ops_telemetry
import pattern_notices
import prediction_api
import prediction_ledger
import question_chooser as Q
import routines
import thread_note
import wellness_common as W
from health_logs import DOMAINS, list_domain, save_domain
from health_semantics import display_name

ITEM, PREFS, RUN = "inbox_item", "inbox_prefs", "inspector_run"
KEEP_DAYS = 14
PERSON_BUDGET_S = 2.0            # one person's look; past it only the cheap steps are kept and the rest waits for the next run
MAX_FULL_TRIES = 2               # full looks per person per day (a slow person is not retried on every open)
BATCH = int(os.getenv("BUBBLES_INSPECT_BATCH", "200"))   # the default of the admin setting `inspector_batch`
BUDGET_S = float(os.getenv("BUBBLES_INSPECT_BUDGET_S", "90"))
BREAKER_RATE, BREAKER_MIN = 0.10, 10   # stop a run when more than 10% of the people tried so far failed (a bad deploy writes nothing for everyone)
ACTIVE_DAYS = 30                 # only people who opened the app in this many days are looked at
FULL_EVERY_DAYS = 7              # a person with nothing new gets a full look at most this often
SCAN_CAP = 20_000
QUIET_GAP_DAYS = 14              # "Quiet on purpose" is respected this long
GAP_SERIES = ("sleep_hours", "mood", "activity_minutes", "hydration_ml")
PARTNER = re.compile(r"\b(partner|wife|husband|boyfriend|girlfriend|spouse|fianc\w*)\b", re.I)

AREA = {"sleep_hours": "sleep", "sleep_quality": "sleep", "mood": "mind", "activity_minutes": "move", "hydration_ml": "water", "symptom_severity": "symptoms",
        "calories": "food", "resting_hr": "body", "luteal": "cycle", "screen_hours": "eyes", "eye_comfort": "eyes", "orbit_tension": "orbit",
        "orbit_connection": "orbit", "craving": "quit", "alcohol_units": "quit", "caffeine_drinks": "water", "alcohol_drinks": "alcohol", "steps": "move"}
GAP_TEXT = {"sleep_hours": "your sleep", "mood": "how you have been feeling", "activity_minutes": "any movement", "hydration_ml": "any drinks"}
GAP_HREF = {"sleep_hours": "/sleep?log=1", "activity_minutes": "/activity?log=1", "hydration_ml": "/hydration?log=1"}
GAP_AREA = {"sleep_hours": "sleep", "mood": "mind", "activity_minutes": "move", "hydration_ml": "water"}
QUIET_OPTION = {"id": "quiet", "label": "Quiet on purpose"}
FOLLOW_OPTIONS = [{"id": "better", "label": "Better"}, {"id": "same", "label": "About the same"}, {"id": "worse", "label": "Worse"}]
FOLLOW_REPLY = {"better": "Glad it is easing. I will stop asking about it.",
                "same": "Thanks for telling me. I will check in again if it is still around.",
                "worse": "Thanks for telling me. If it is getting worse or you are worried, it is worth telling a clinician, and your care page can put your notes together."}
TALK_OPTIONS = [{"id": "better", "label": "It went well"}, {"id": "harder", "label": "It was hard"}, {"id": "not_yet", "label": "Not had it yet"}, {"id": "off", "label": "Don't ask about this"}]
TALK_REPLY = {"better": "I'm glad. I won't ask about this again.",
              "harder": "That sounds heavy. Whenever you want to go through it, Heart-to-heart is there.",
              "not_yet": "That's okay, there is no hurry. I'll ask once more in a couple of days.",
              "off": "Okay, I won't ask about this again."}
TALK_WHO = {"partner": "your partner", "family": "your family", "friend": "them"}
TALK_WINDOW = 2          # a follow-up can show on its due day and for two days after, then it is dropped
SENSITIVE = rank.SENSITIVE_AREAS
PUSH_TITLE, PUSH_BODY = "Bubbles", "Bubbles has something for you."


# --- candidates (pure) --------------------------------------------------------------------------------------------------------------

def _sure(n: int, of: int) -> str:
    return "fairly sure" if n >= of else "fairly sure, though it is a short run"


def _link_area(x: str, y: str) -> str:
    for name in (x, y):
        if AREA.get(name) in SENSITIVE:
            return str(AREA[name])
    return AREA.get(y, "body")


LINK_MIN_PAIRS = 21     # days with both things logged before the inbox says a link out loud (the Patterns page shows candidates from 10)
LINK_MIN_T = 3.6        # how clear the link must be after allowing for days that follow each other; the inbox is stricter than Patterns on purpose


def link_gate_t() -> float:
    """The gate in force: the shipped value, or a stricter one an administrator chose (never below the shipped value)."""
    try:
        return max(LINK_MIN_T, float(admin_settings.get("link_gate_t")))
    except Exception:  # noqa: BLE001
        return LINK_MIN_T
LINK_MIN_EFFECTIVE = 12


def link_holds(series: dict[str, baselines.Series], x: str, y: str, lag: int, gate: float | None = None) -> bool:
    """A second, stricter look before a link is said in the inbox. Days that follow each other (a good week, a bad week) make two wandering series
    look related by chance, so the number of days is reduced by how much each series wanders (the Bartlett effective sample size) and the link
    must still be clear. Pure."""
    pairs = cc.paired(series.get(x) or {}, series.get(y) or {}, lag)
    n = len(pairs)
    if n < LINK_MIN_PAIRS:
        return False
    xs, ys = [p[0] for p in pairs], [p[1] for p in pairs]
    rho = cc.spearman(xs, ys)
    if rho is None:
        return False
    both = baselines.lag1(xs) * baselines.lag1(ys)
    effective = n * (1 - both) / (1 + both)
    return effective >= LINK_MIN_EFFECTIVE and abs(rho) * ((effective - 2) / max(1e-9, 1 - rho * rho)) ** 0.5 >= (link_gate_t() if gate is None else gate)


LINK_FAMILY = {"sleep_quality": "sleep_hours"}


def link_candidates(result: dict[str, Any] | None, ledger: dict[str, Any], active_ids: set[str],
                    series: dict[str, baselines.Series] | None = None, gate: float | None = None) -> list[dict[str, Any]]:
    """A link between two things the person logs, stated only when it held up in both halves of their logs after the false-discovery correction,
    is still clear after allowing for days that follow each other, and has not been doubted by the person's own record of Bubbles' guesses."""
    out: list[dict[str, Any]] = []
    best: dict[tuple[str, str], int] = {}   # one item per pair of things: sleep hours and sleep ratings against mood say the same thing twice
    for ins in (result or {}).get("insights", []):
        x, y = ins["domains"]
        if ins.get("status") != "repeated_pattern" or ins["id"] not in active_ids or not link_holds(series or {}, x, y, int(ins.get("lag_days", 0)), gate):
            continue
        if prediction_ledger.trust(ledger, x, y)["status"] == "doubted":
            continue
        text = ins["text"].split(" (")[0].strip().rstrip(".") + "."
        if PARTNER.search(text):
            continue   # an item from Orbit data never mentions the partner
        topic = ai.TOPIC
        earned = prediction_ledger.trust(ledger, x, y)["status"] == "earned"
        area = _link_area(x, y)
        family = tuple(sorted(LINK_FAMILY.get(d, d) for d in (x, y)))
        row = {
            "ref": f"link:{ins['id']}", "kind": "insight", "area": area, "sensitive": area in SENSITIVE, "text": text,
            "value": {"strong": 0.9, "moderate": 0.7}.get(ins.get("strength"), 0.55), "confidence": 0.95 if earned else 0.85,
            "why": {"evidence": f"From {ins['n_days']} days when you logged both {topic.get(x, x)} and {topic.get(y, y)}.",
                    "sure": f"{str(ins.get('strength', 'a')).capitalize()} link, and it held in both halves of your logs.",
                    "note": "From your own logs. It is not a cause.",
                    "sources": [{"title": s.get("title"), "name": s.get("source_name"), "url": s.get("source_url")} for s in (ins.get("sources") or [])[:2]]}}
        if family in best:
            if row["value"] * row["confidence"] <= out[best[family]]["value"] * out[best[family]]["confidence"]:
                continue
            out[best[family]] = row
        else:
            best[family] = len(out)
            out.append(row)
    return out


def baseline_candidates(series: dict[str, baselines.Series], today: date) -> list[dict[str, Any]]:
    out = []
    for ch in baselines.changes(series, today):
        if not ch.get("text"):
            continue
        area = ch["area"]
        unit = baselines.SERIES[ch["series"]]["unit"]
        out.append({
            "ref": f"baseline:{ch['series']}:{ch['direction']}", "kind": "insight", "area": area, "sensitive": area in SENSITIVE or ch["kind"] == "body",
            "support": ch["series"] == "mood" and ch["direction"] == "low", "text": ch["text"],
            "value": 0.7, "confidence": round(0.6 + 0.15 * (ch["n"] - baselines.NEEDED), 2),
            "why": {"evidence": f"From your last {ch['of']} logged {unit}, compared with your usual over about four weeks ({ch['base_days']} days logged).",
                    "sure": _sure(ch["n"], ch["of"]).capitalize() + ".", "note": baselines.NOT_A_CAUSE, "sources": []}})
    return out


def gap_candidates(series: dict[str, baselines.Series], today: date) -> list[dict[str, Any]]:
    out = []
    for q in baselines.quiet_series(series, today, GAP_SERIES):
        name = q["series"]
        options = ([{"id": f"face:{f['face']}", "label": f["label"]} for f in Mind.FACES] if name == "mood"
                   else [{"id": "open", "label": "Log it now", "href": GAP_HREF[name]}]) + [QUIET_OPTION]
        out.append({
            "ref": f"gap:{name}", "kind": "question", "area": GAP_AREA[name], "sensitive": GAP_AREA[name] in SENSITIVE,
            "text": f"It has been {q['quiet_days']} days since you logged {GAP_TEXT[name]}. A quiet stretch is not read as good or bad, it is just a gap.",
            "value": Q.VALUE["fill_gap"], "confidence": 0.8, "ask": {"options": options},
            "why": {"evidence": f"You usually log this ({q['logged_30']} of the last 30 days) and the last log was {q['quiet_days']} days ago.",
                    "sure": "This is a count of what you logged.", "note": "Bubbles never reads a missing log as a good sign.", "sources": []}})
    return out


def care_candidates(symptom_days: dict[str, set[date]], today: date) -> list[dict[str, Any]]:
    out = []
    for s in baselines.persistent_symptoms(symptom_days, today):
        how = (f"on {s['days']} of the last {s['window']} days" if s["rule"] == "three_of_seven" else f"on and off for the last two weeks ({s['days']} days)")
        out.append({
            "ref": f"care:symptom:{s['symptom']}", "kind": "care", "area": "symptoms", "sensitive": True,
            "text": (f"You have logged {s['symptom']} {how}. A symptom that keeps coming back is worth mentioning to a clinician, and your care page can put your "
                     "notes together for the visit. If it ever feels sudden or severe, please get urgent care rather than waiting."),
            "value": 1.0, "confidence": 0.9, "ask": {"options": [{"id": "care", "label": "Prepare for a visit", "href": "/care"}]},
            "why": {"evidence": f"From your symptom log: {how}.", "sure": "This is a count of what you logged.",
                    "note": "Bubbles does not know what is behind it. This is not a diagnosis.", "sources": []}})
    return out


def follow_candidates(threads: list[dict[str, Any]]) -> list[dict[str, Any]]:
    out = []
    for t in threads:
        name = display_name(str(t.get("concept") or ""))
        out.append({
            "ref": f"follow:{t['concept']}", "kind": "question", "area": "symptoms", "sensitive": True, "support": True, "closes_loop": True, "quiet_days": 1,
            "text": f"A few days ago you mentioned {name}. How is it now?", "value": Q.VALUE["follow_up"], "confidence": 0.9, "ask": {"options": list(FOLLOW_OPTIONS)},
            "why": {"evidence": "You told Bubbles about it in a chat and it has not been closed.", "sure": "This is something you said, not a finding.",
                    "note": "One tap closes it or keeps it open.", "sources": []}})
    return out


def talk_follow_candidates(talks: list[dict[str, Any]], today: date) -> list[dict[str, Any]]:
    """One gentle follow-up after a hard talk: "How did the talk with your partner go?" It is in-app only, about one thread, and only while the thread's own follow-up is open."""
    due: list[tuple[str, dict[str, Any]]] = []
    for t in talks:
        f = t.get("follow") or {}
        if f.get("state") != "open" or not t.get("conversation_id"):
            continue
        try:
            when = date.fromisoformat(str(f.get("due")))
        except ValueError:
            continue
        if when <= today <= when + timedelta(days=TALK_WINDOW):
            due.append((str(f.get("due")), t))
    if not due:
        return []
    t = sorted(due, key=lambda row: row[0])[-1][1]
    who = TALK_WHO.get(str(t.get("role")), "them")
    return [{"ref": f"talk_follow:{t['conversation_id']}", "kind": "question", "area": "orbit", "sensitive": True, "support": True, "closes_loop": True, "quiet_days": 1,
             "text": f"How did the talk with {who} go?" if who != "them" else "How did that talk go?", "value": 0.65, "confidence": 0.9, "ask": {"options": list(TALK_OPTIONS)},
             "why": {"evidence": "You said in a Heart-to-heart that a hard talk was coming or had happened.", "sure": "This is something you said, not a finding.",
                     "note": "It is asked once, here only, and never in a phone notification. \u201cDon't ask about this\u201d stops it.", "sources": []}}]


def pattern_candidates(talks: list[dict[str, Any]], today: date, allowed: bool) -> list[dict[str, Any]]:
    """A pattern that came up in three or more of the person's Heart-to-hearts this month, offered as something to look at together. Only with the yes to saving details noticed in chat;
    never shared with a partner, and taking a talk out of the count is one tap (Forget on that talk)."""
    if not allowed:
        return []
    out = []
    for card_id, n in sorted(thread_note.recurring_cards(talks, today).items(), key=lambda row: (-row[1], row[0]))[:1]:
        card = orbit_knowledge.by_id(card_id)
        if not card:
            continue
        count = {3: "three", 4: "four", 5: "five"}.get(n, str(n))
        out.append({"ref": f"pattern:{card_id}", "kind": "insight", "area": "orbit", "sensitive": True, "support": False,
                    "text": f"\u201c{card['title']}\u201d has come up in {count} of your Heart-to-hearts this month. Want to look at it together?",
                    "value": 0.6, "confidence": 0.8, "ask": {"options": [{"id": "talk", "label": "Look at it together", "href": "/orbit/talk"}]},
                    "why": {"evidence": f"From what your own Heart-to-hearts were about in the last 30 days: this one came up in {n} of them.",
                            "sure": "This is a count of topics, not a finding about you or anyone else.",
                            "note": "It stays private to you and is never shown to a partner. Choosing Forget on a talk takes it out of the count.", "sources": []}})
    return out


def milestone_candidates(series: dict[str, baselines.Series], today: date) -> list[dict[str, Any]]:
    """A first week of logging, said once, and only to someone who is new (their first log is under three weeks old)."""
    logged = {d for s in series.values() for d, v in s.items() if v is not None and d <= today}
    days = {d for d in logged if (today - d).days < 14}
    if len(days) < 7 or (today - min(logged)).days >= 21:
        return []
    return [{"ref": "milestone:first_week", "kind": "milestone", "area": None, "sensitive": False,
             "text": "You have logged on 7 different days now. That is enough for Bubbles to start learning what is usual for you.",
             "value": 0.3, "confidence": 1.0,
             "why": {"evidence": f"From {len(days)} days with something logged in the last two weeks.", "sure": "This is a count of what you logged.",
                     "note": "A first week is a start, not a score.", "sources": []}}]


QUIT_OPTIONS = [{"id": "open", "label": "Open Quit", "href": "/quit"}, QUIET_OPTION]
QUIET_QUIT_DAYS = 4   # days without a check-in before Quit is mentioned (a gap is said as a gap, never read as good or bad)


def quit_candidates(view: list[dict[str, Any]]) -> list[dict[str, Any]]:
    """Quit support (Phase Q), fixed wording, in the app only. A milestone just reached is said once; a plan that has been quiet for a few days gets one calm
    question. Neither names a habit in a phone notification: the inbox push is generic, and ``area`` quit is sensitive. Pure."""
    out = []
    for p in view:
        label = {"tobacco": "tobacco", "alcohol": "alcohol", "porn": "this habit"}.get(p["habit"], "this habit")
        for m in p.get("new_milestones") or []:
            out.append({"ref": f"milestone:quit:{p['habit']}:{m['days']}", "kind": "milestone", "area": "quit", "sensitive": True,
                        "text": f"{m['word']} of days on track with {label}. " + (m.get("fact") or "That is yours."),
                        "value": 0.5, "confidence": 1.0,
                        "why": {"evidence": "From the days you checked in on Quit.", "sure": "This is a count of your own check-ins.",
                                "note": "A slip does not take it away. Reached stays reached.", "sources": []}})
        q = p.get("quiet_days")
        if q is not None and q >= QUIET_QUIT_DAYS and p.get("started_days", 0) >= QUIET_QUIT_DAYS:
            out.append({"ref": f"quit:quiet:{p['habit']}", "kind": "question", "area": "quit", "sensitive": True, "support": True, "quiet_days": 3,
                        "text": f"It has been {q} days since your last Quit check-in. No pressure: a quiet stretch is just a gap, not a good or bad sign.",
                        "value": 0.4, "confidence": 0.8, "ask": {"options": list(QUIT_OPTIONS)},
                        "why": {"evidence": f"Your last check-in was {q} days ago.", "sure": "This is a count of what you logged.",
                                "note": "Bubbles never reads a missing check-in as a good sign.", "sources": []}})
    return out


def candidates(series: dict[str, baselines.Series], symptom_days: dict[str, set[date]], today: date, *, full: bool,
               result: dict[str, Any] | None = None, ledger: dict[str, Any] | None = None, active_ids: set[str] | None = None,
               threads: list[dict[str, Any]] | None = None, talks: list[dict[str, Any]] | None = None, pattern_ok: bool = False,
               gate: float | None = None, quit_view: list[dict[str, Any]] | None = None) -> list[dict[str, Any]]:
    """Every typed candidate for one person today. The cheap steps (gaps, symptoms that persist, follow-ups, a first week) always run;
    the baselines and the earned links only in a full look. ``gate`` is the link gate (the one in force when None). Pure."""
    out = (gap_candidates(series, today) + care_candidates(symptom_days, today) + follow_candidates(threads or []) + talk_follow_candidates(talks or [], today)
           + pattern_candidates(talks or [], today, pattern_ok) + milestone_candidates(series, today) + quit_candidates(quit_view or []))
    if full:
        out += baseline_candidates(series, today) + link_candidates(result, ledger or {}, active_ids or set(), series, gate)
    return out


# --- reading and writing --------------------------------------------------------------------------------------------------------------

def item_id(day: str, ref: str) -> str:
    return f"{day}:{hashlib.sha256(ref.encode()).hexdigest()[:10]}"


def load_prefs(db: Any, uid: str) -> dict[str, Any]:
    return {**rank.default_prefs(), **(doc_store.get(db, uid, PREFS, "me") or {})}


def save_prefs(db: Any, uid: str, prefs: dict[str, Any], today: date | None = None) -> None:
    doc_store.put(db, uid, PREFS, "me", rank.prune(prefs, today) if today else prefs)


def _offset(db: Any, uid: str, prefs: dict[str, Any], tz: int | None) -> int:
    if tz is not None:
        return W.tz_offset(tz)
    if isinstance(prefs.get("tz"), int):
        return W.tz_offset(prefs["tz"])
    import notifications
    return W.tz_offset(notifications.load_settings(db, uid).get("tz_offset_minutes", 0))


def symptom_days(db: Any, uid: str, off: int, today: date) -> dict[str, set[date]]:
    """The days each symptom was logged in the last two weeks, by the person's own name for it."""
    out: dict[str, set[date]] = {}
    for e in list_domain(db, "symptoms", DOMAINS["symptoms"], uid, 15)["entries"]:
        name = " ".join(str(e.get("symptom") or "").lower().split())[:40]
        day = W.local_date_of(e.get("date"), off)
        if not name or not day:
            continue
        try:
            out.setdefault(name, set()).add(date.fromisoformat(day[:10]))
        except ValueError:
            continue
    return out


def support_hold(db: Any, uid: str, today: date) -> bool:
    """After a positive PHQ-2 or GAD-2 check-in, a hard moment in Orbit or a safety pause, only support items are shown for 7 days."""
    def recent(day: Any) -> bool:
        try:
            return 0 <= (today - date.fromisoformat(str(day)[:10])).days < rank.HOLD_DAYS
        except ValueError:
            return False
    if any(d["payload"].get("positive") and recent(d["payload"].get("date")) for d in doc_store.list_docs(db, uid, "mind_screen", 20)):
        return True
    if any(recent(d["key"]) for d in doc_store.list_docs(db, uid, "orbit_tension", 20)):
        return True
    pause = doc_store.get(db, uid, "safety_pause", "last") or {}
    if recent(pause.get("since")):
        return True
    try:   # a hard week in Quit (slips on two days, or strong urges on three) lowers the inbox to support items too
        import quit as quit_support
        return quit_support.hard_week(db, uid, today)
    except Exception:  # noqa: BLE001
        return False


def items_of_day(db: Any, uid: str, day: str) -> list[dict[str, Any]]:
    return [d["payload"] for d in doc_store.list_docs(db, uid, ITEM, 60) if d["payload"].get("day") == day]


def public(item: dict[str, Any]) -> dict[str, Any]:
    return {"id": item["id"], "kind": item["kind"], "area": item.get("area"), "text": item["text"], "why": item["why"], "status": item.get("status", "new"),
            "ask": item.get("ask"), "answer": item.get("answer"), "reply": item.get("reply"), "draft": item.get("draft")}


def read(db: Any, uid: str, day: str, run: dict[str, Any] | None = None) -> list[dict[str, Any]]:
    """The day's visible items: only those the day's run names (a run that did not finish shows nothing), without the ones set aside."""
    run = run if run is not None else (doc_store.get(db, uid, RUN, "last") or {})
    if run.get("day") != day:
        return []
    by_id = {i["id"]: i for i in items_of_day(db, uid, day)}
    return [public(by_id[i]) for i in run.get("ids", []) if i in by_id and by_id[i].get("status") not in ("later", "fewer")]


# --- one person ---------------------------------------------------------------------------------------------------------------------

def inspect(db: Any, uid: str, *, now: datetime | None = None, stage: str = "full", push: bool = False, tz: int | None = None,
            budget_s: float = PERSON_BUDGET_S, clock: Callable[[], float] = time.monotonic, force_settled: bool = False) -> dict[str, Any]:
    """Look over one person's logs and write today's inbox. Returns counts only. Raises on a failure (the caller records it and goes on);
    nothing is shown from a run that raised, because the run document is written last."""
    t0 = clock()
    now = now or datetime.now(timezone.utc)
    prefs = load_prefs(db, uid)
    if not prefs["enabled"]:
        return {"skipped": "off"}
    off = _offset(db, uid, prefs, tz)
    today = W.local_now(now, off).date()
    day = today.isoformat()
    run = doc_store.get(db, uid, RUN, "last") or {}
    same_day = run.get("day") == day
    if same_day and (run.get("stage") == "full" or run.get("settled") or stage == "cheap"):
        return {"skipped": "done"}
    tries = int(run.get("tries", 0)) if same_day else 0
    if stage == "full" and tries >= MAX_FULL_TRIES:
        return {"skipped": "tries"}
    series = association_loader.load_series(db, uid, 90, off) if stage == "full" else association_loader.load_some(db, uid, set(GAP_SERIES), 35, off)[0]
    symptoms = symptom_days(db, uid, off, today)
    threads = open_threads.load_due(db, uid, now)
    talks = [{**t, "conversation_id": k} for k, t in thread_note.all_threads_keyed(db, uid)]
    over = stage == "full" and clock() - t0 > budget_s
    result = ledger = None
    active: set[str] = set()
    if stage == "full" and not over:
        result = association_loader.compute(db, uid, 90, off, with_sources=True, series=series)
        prediction_api.run(db, uid)   # score the old guesses, make today's (the same call Today makes)
        ledger = doc_store.get(db, uid, "prediction_ledger", "main") or {}
        active = {str(n["id"]) for n in pattern_notices.active(db, uid)}
    full = result is not None
    cands = admin_wording.filter_paused(candidates(series, symptoms, today, full=full, result=result, ledger=ledger, active_ids=active, threads=threads,
                                                   talks=talks, pattern_ok=bool(talks) and _may_use_chat_topics(db, uid), quit_view=_quit_view(db, uid, today)))
    if full:
        cands += admin_wording.filter_paused(inspector_loop.extras(db, uid, series=series, ledger=ledger or {}, today=today, now=now, off=off, prefs=prefs))
        inspector_loop.attach_drafts(db, uid, cands, today, off)
    existing = items_of_day(db, uid, day)
    pinned = [i for i in existing if i.get("status", "new") != "new"]   # something was done with it: it keeps its place and its slot
    for provisional in (i for i in existing if i.get("status", "new") == "new"):
        prefs["seen"].pop(provisional["ref"], None)   # a first look is being redone: what it showed does not count as already said
    chosen = rank.select(prefs, cands, today, hold=support_hold(db, uid, today), pinned=pinned, limit=_setting("inbox_items", rank.MAX_ITEMS))
    fresh = [c for c in chosen if "id" not in c]
    inspector_loop.attach_sources(fresh)
    ids = [c.get("id") or item_id(day, c["ref"]) for c in chosen]
    written = []
    for c in fresh:   # built in memory above; the run document, written last, is what makes them visible
        payload = {"id": item_id(day, c["ref"]), "day": day, "ref": c["ref"], "kind": c["kind"], "area": c.get("area"), "text": c["text"], "why": c["why"],
                   "ask": c.get("ask"), "status": "new", "support": bool(c.get("support")), "sensitive": bool(c.get("sensitive")),
                   "created_at": now.isoformat(), **({"draft": c["draft"]} if c.get("draft") else {}), **({"meta": c["meta"]} if c.get("meta") else {})}
        doc_store.put(db, uid, ITEM, payload["id"], payload, when=now.isoformat())
        written.append(payload)
    keep = set(ids)
    for old in existing:
        if old["id"] not in keep:
            doc_store.delete(db, uid, ITEM, old["id"])   # a provisional item a better look replaced
    pushed = False
    rank.mark_shown(prefs, fresh, today)
    due = rank.due_window(prefs)
    local_minute = (W.local_now(now, off).hour * 60) + W.local_now(now, off).minute
    if push and written and due[0] <= local_minute <= due[1] and feature_flags.enabled("inbox_push", uid):
        target = rank.pick_push(prefs, written + pinned, today, _setting("inbox_push_per_week", rank.PUSH_PER_WEEK))
        pushed = bool(target) and _send_push(db, uid, day, now)
        if pushed:
            prefs["pushes"] = [*prefs.get("pushes", []), day]
    prefs["tz"] = off if tz is not None else prefs.get("tz")
    save_prefs(db, uid, prefs, today)
    doc_store.put(db, uid, RUN, "last", {"day": day, "stage": "full" if full else "cheap", "at": now.isoformat(), "ids": ids, "tries": tries + (1 if stage == "full" else 0),
                                         "settled": bool(force_settled), "over_budget": over, "counts": {"candidates": len(cands), "items": len(ids)}})
    open_threads.mark_asked(db, uid, [c["ref"].split(":", 1)[1] for c in fresh if c["ref"].startswith("follow:")], now)
    routines.mark_asked(db, uid, [c["ref"].split(":", 1)[1] for c in fresh if c["ref"].startswith("reminder:")])
    if full:
        inspector_loop.learn(db, uid, prefs, series, today, now)
    for c in fresh:
        if c["ref"].startswith("talk_follow:"):
            _set_talk_follow(db, uid, c["ref"].split(":", 1)[1], {"state": "asked", "asked_on": day})   # asked once; "Not had it yet" can open it one more time
    _forget_old(db, uid, today)
    return {"stage": "full" if full else "cheap", "items": len(ids), "candidates": len(cands), "pushed": pushed, "over_budget": over}


def _quit_view(db: Any, uid: str, today: date) -> list[dict[str, Any]]:
    try:
        import quit as quit_support
        return quit_support.inspector_view(db, uid, today)
    except Exception:  # noqa: BLE001 - Quit unreadable: nothing about it today
        return []


def _setting(key: str, fallback: int) -> int:
    """An administrator's whole-number setting, read from memory; any problem leaves the shipped value."""
    try:
        value = admin_settings.get(key)
        return int(value) if isinstance(value, int) and not isinstance(value, bool) else fallback
    except Exception:  # noqa: BLE001
        return fallback


def enabled_globally() -> bool:
    try:
        return admin_settings.get("inspector_enabled") is not False
    except Exception:  # noqa: BLE001
        return True


def _may_use_chat_topics(db: Any, uid: str) -> bool:
    """What a talk was about is counted across talks only with the same yes as the other details noticed in chat."""
    try:
        from consent import is_granted
        return bool(is_granted(db, uid, "health_memory_from_chat"))
    except Exception:  # noqa: BLE001 - no clear yes means no pattern item
        return False


def _set_talk_follow(db: Any, uid: str, conversation_id: str, follow: dict[str, Any]) -> None:
    state = thread_note.load(db, uid, conversation_id)
    if state:
        state["follow"] = follow
        thread_note.save(db, uid, conversation_id, state)


def _forget_old(db: Any, uid: str, today: date) -> None:
    """Items older than two weeks are removed (a few per run), so a person's documents stay small."""
    cutoff = (today - timedelta(days=KEEP_DAYS)).isoformat()
    for d in [d for d in doc_store.list_docs(db, uid, ITEM, 120) if str(d["payload"].get("day", "")) < cutoff][:6]:
        doc_store.delete(db, uid, ITEM, str(d["key"]))


def _send_push(db: Any, uid: str, day: str, now: datetime) -> bool:
    """The one phone notification of the day: generic words only, only with both yeses (the switch and the consent log), inside quiet hours rules."""
    try:
        import notifications
        import push_fcm
        settings = notifications.load_settings(db, uid)
        if not (push_fcm.configured() and push_fcm.wanted(db, uid, settings)):
            return False
        return notifications.create_notification(db, uid, "system", title=PUSH_TITLE, body=PUSH_BODY, dedupe_key=f"inbox:{day}", now=now, settings=settings) is not None
    except Exception:  # noqa: BLE001 - a notification can never break the look
        return False


# --- answers --------------------------------------------------------------------------------------------------------------------------

def respond(db: Any, uid: str, item_key: str, action: str, option: str | None = None, *, tz: int | None = None, now: datetime | None = None) -> dict[str, Any]:
    """Useful, Not now, Fewer like this, or an answer to a question. Raises LookupError for an item that is not this person's, ValueError for a bad action
    or an item that was already answered."""
    now = now or datetime.now(timezone.utc)
    item = doc_store.get(db, uid, ITEM, item_key)
    if not item:
        raise LookupError("item")
    prefs = load_prefs(db, uid)
    today = W.local_now(now, _offset(db, uid, prefs, tz)).date()
    reply: str | None = None
    if item.get("status", "new") != "new":
        raise ValueError("done")
    if action in rank.ACTIONS:
        rank.feedback(prefs, item, action, today)
        item["status"] = action
        ops_telemetry.record("inspector", event="feedback", action=action, item_kind=item["kind"])
    elif action == "answer":
        opts = {o["id"]: o for o in ((item.get("ask") or {}).get("options") or []) if not o.get("href")}
        if option not in opts:
            raise ValueError("option")
        reply = _answer(db, uid, item, str(option), prefs, today, now)
        item.update(status="answered", answer=option, reply=reply)
        ops_telemetry.record("inspector", event="feedback", action="answered", item_kind=item["kind"])
    else:
        raise ValueError("action")
    doc_store.put(db, uid, ITEM, item_key, item)
    save_prefs(db, uid, prefs, today)
    return {"status": "success", "item": public(item), "reply": reply}


def _answer(db: Any, uid: str, item: dict[str, Any], option: str, prefs: dict[str, Any], today: date, now: datetime) -> str | None:
    ref = str(item["ref"])
    if option == "quiet":
        prefs.setdefault("snooze", {})[ref] = (today + timedelta(days=QUIET_GAP_DAYS)).isoformat()
        return "Okay, I will leave it alone for a while."
    if (ref == "gap:mood" or (ref.startswith("test:") and "->mood:" in ref)) and option.startswith("face:"):
        entry = Mind.normalize_checkin({"face": int(option.split(":", 1)[1])})   # the same one-tap check-in the Mood page saves
        save_domain(db, "mood", DOMAINS["mood"], uid, Mind.tracker_body(entry, None))
        return Mind.ROUGH_DAY_NOTE if entry["mood"] <= 2 else "Thanks, that is logged."
    if ref.startswith("talk_follow:"):
        conversation_id = ref.split(":", 1)[1]
        prev = (thread_note.load(db, uid, conversation_id).get("follow") or {})
        if option == "not_yet" and not prev.get("again"):
            _set_talk_follow(db, uid, conversation_id, {"state": "open", "again": True, "due": (today + timedelta(days=2)).isoformat()})
        elif option == "off":
            _set_talk_follow(db, uid, conversation_id, {"state": "off"})
        return TALK_REPLY.get(option)
    if ref.startswith("follow:"):
        concept = ref.split(":", 1)[1]
        thread = doc_store.get(db, uid, open_threads.KIND, open_threads._key(concept))
        if thread and option == "better":
            doc_store.put(db, uid, open_threads.KIND, open_threads._key(concept), {**thread, "closed_at": now.isoformat()})
        return FOLLOW_REPLY.get(option)
    if ref.startswith("exp:"):
        experiments.mark_day(db, uid, ref[len("exp:"):].rsplit(":", 1)[0], today, option == "did")   # the ref is exp:<cat>:<start day>:<this day>
        return "Thanks, that is noted." if option == "did" else "Okay, I will leave today out of the comparison."
    if ref.startswith(inspector_loop.PROPOSE_REF):
        if option == "decline":
            prefs.setdefault("snooze", {})[ref] = (today + timedelta(days=rank.FEWER_DAYS)).isoformat()
            return "Okay, I will not suggest it for a while."
        meta = item.get("meta") or {}
        exp = experiments.start(db, uid, str(meta.get("cat")), str(meta.get("outcome")), "abab" if option == "start4" else "ab", today)
        return f"Okay, your test starts today. {experiments.CATALOGUE[exp['cat']]['how']}"
    if ref.startswith("context:") and option.startswith("ctx:"):
        tag = option.split(":", 1)[1]
        if tag not in Q.CONTEXT_WORDS:
            raise ValueError("option")
        doc_store.put(db, uid, Q.CONTEXT_KIND, ref.split(":", 1)[1], {"day": ref.split(":", 1)[1], "tag": tag})
        return Q.CONTEXT_REPLY
    if ref.startswith("reminder:"):
        return routines.answer(db, uid, ref.split(":", 1)[1], option, now)
    raise ValueError("option")


# --- Today ------------------------------------------------------------------------------------------------------------------------------

_running: set[str] = set()
_lock = threading.Lock()


def _background(db: Any, uid: str, tz: int | None) -> None:
    try:
        inspect(db, uid, stage="full", tz=tz)
    except Exception:  # noqa: BLE001 - nothing is half-written (the run document comes last); the next open or run tries again
        ops_telemetry.record("error", category="inspector", component="inspector", severity="warning")
    finally:
        with _lock:
            _running.discard(uid)


def today(db: Any, uid: str, tz: int | None = None, *, now: datetime | None = None, background: bool = True) -> dict[str, Any]:
    """What Today shows in "For you". The first open of a day runs the cheap steps inline; the full look follows in the background for the next open."""
    now = now or datetime.now(timezone.utc)
    if not feature_flags.enabled("inbox_for_you", uid):   # not rolled out to this person yet: Today looks as it did before the inbox
        return {"enabled": True, "items": []}
    docs = doc_store.get_pairs(db, uid, [(PREFS, "me"), (RUN, "last")])
    prefs = {**rank.default_prefs(), **docs.get((PREFS, "me"), {})}
    if not prefs["enabled"]:
        return {"enabled": False, "items": []}
    looking = enabled_globally()   # the administrator's switch: off means no new look, but what was already written is still shown
    off = _offset(db, uid, prefs, tz)
    local = W.local_now(now, off)
    day = local.date().isoformat()
    changed = rank.record_open(prefs, day, local.hour * 60 + local.minute)
    if tz is not None and prefs.get("tz") != off:
        prefs["tz"], changed = off, True
    if prefs.get("last_open") != day:
        prefs["last_open"], changed = day, True
    run = docs.get((RUN, "last"), {})
    try:
        if changed:
            save_prefs(db, uid, prefs, local.date())
        if run.get("day") != day and looking:
            inspect(db, uid, now=now, stage="cheap", tz=tz)
            run = doc_store.get(db, uid, RUN, "last") or {}
        if looking and background and run.get("day") == day and run.get("stage") != "full" and not run.get("settled") and int(run.get("tries", 0)) < MAX_FULL_TRIES:
            with _lock:
                start = uid not in _running
                _running.add(uid)
            if start and not parallel.later(_background, db, uid, tz):
                with _lock:
                    _running.discard(uid)
        return {"enabled": True, "items": read(db, uid, day, run)}
    except Exception:  # noqa: BLE001 - if the inspector fails for a person they see no inbox, never a half-written one
        ops_telemetry.record("error", category="inspector", component="inspector", severity="warning")
        return {"enabled": True, "items": []}


def set_enabled(db: Any, uid: str, enabled: bool) -> dict[str, Any]:
    """The Settings switch. Turning it off stops the daily look and removes the inbox the look wrote (what was learned about what is useful stays)."""
    prefs = load_prefs(db, uid)
    prefs["enabled"] = bool(enabled)
    doc_store.put(db, uid, PREFS, "me", prefs)
    if not enabled:
        for d in doc_store.list_docs(db, uid, ITEM, 200):
            doc_store.delete(db, uid, ITEM, str(d["key"]))
        doc_store.delete(db, uid, RUN, "last")
    return {"status": "success", "enabled": bool(enabled)}


# --- everyone (the cron) ------------------------------------------------------------------------------------------------------------------

def active_people(db: Any, now: datetime, limit: int = SCAN_CAP) -> dict[str, dict[str, Any]]:
    """{user id: preferences} for people with the daily look on who opened the app in the last 30 days. Rows are checked for their signature."""
    cutoff = (now - timedelta(days=ACTIVE_DAYS)).date().isoformat()
    out: dict[str, dict[str, Any]] = {}
    start = 0
    while start < limit:
        rows = (db.table(doc_store.TABLE).select("*").eq("event_type", doc_store.EVENT_TYPE).eq("data->>kind", PREFS).order("created_at", desc=False)
                .range(start, start + 999).execute().data or [])
        for row in rows:
            payload = (row.get("data") or {}).get("payload") or {}
            if doc_store.row_is_valid(row) and payload.get("enabled", True) and str(payload.get("last_open") or "") >= cutoff:
                out[str(row["user_id"])] = {**rank.default_prefs(), **payload}
        if len(rows) < 1000:
            break
        start += 1000
    return out


def _runs(db: Any, uids: set[str]) -> dict[str, dict[str, Any]]:
    out: dict[str, dict[str, Any]] = {}
    start = 0
    while start < SCAN_CAP:
        rows = (db.table(doc_store.TABLE).select("*").eq("event_type", doc_store.EVENT_TYPE).eq("data->>kind", RUN).order("created_at", desc=False)
                .range(start, start + 999).execute().data or [])
        for row in rows:
            if str(row.get("user_id")) in uids and doc_store.row_is_valid(row):
                out[str(row["user_id"])] = (row.get("data") or {}).get("payload") or {}
        if len(rows) < 1000:
            break
        start += 1000
    return out


def run_batch(db: Any, now: datetime | None = None, *, batch: int | None = None, budget_s: float = BUDGET_S, push: bool = True,
              person_budget_s: float = PERSON_BUDGET_S, clock: Callable[[], float] = time.monotonic) -> dict[str, Any]:
    """Look over the people who are due: those whose local time is past their usual hour and who have not been looked at today. Oldest look first, so a run
    that stops early is continued by the next one and nobody is starved or done twice. Counts only."""
    now = now or datetime.now(timezone.utc)
    t0 = clock()
    batch = batch if batch is not None else _setting("inspector_batch", BATCH)
    if not enabled_globally():
        return {"people": 0, "inspected": 0, "skipped": 0, "over_budget": 0, "failed": 0, "items": 0, "pushed": 0, "tripped": False, "partial": False, "off": True}
    people = active_people(db, now)
    runs = _runs(db, set(people))
    order = sorted(people, key=lambda u: (str((runs.get(u) or {}).get("at") or ""), u))
    out = {"people": len(people), "inspected": 0, "skipped": 0, "over_budget": 0, "failed": 0, "items": 0, "pushed": 0, "tripped": False, "partial": False}
    for uid in order:
        if out["inspected"] + out["failed"] >= batch or clock() - t0 > budget_s:
            out["partial"] = True
            break
        prefs = people[uid]
        if not feature_flags.enabled("inbox_for_you", uid):
            out["skipped"] += 1
            continue
        off = W.tz_offset(prefs.get("tz") if isinstance(prefs.get("tz"), int) else 0)
        local = W.local_now(now, off)
        run = runs.get(uid) or {}
        first, last = rank.due_window(prefs)
        minute = local.hour * 60 + local.minute
        done = run.get("day") == local.date().isoformat() and (run.get("stage") == "full" or run.get("settled"))
        if done or minute < first:
            out["skipped"] += 1
            continue
        stale = not run.get("at") or (now - datetime.fromisoformat(str(run["at"]))).days >= FULL_EVERY_DAYS
        opened_since = str(prefs.get("last_open") or "") > str(run.get("day") or "")
        full = stale or opened_since   # nothing new since the last look: the cheap, date-driven steps only
        try:
            r = inspect(db, uid, now=now, stage="full" if full else "cheap", push=push, budget_s=person_budget_s, clock=clock, force_settled=not full)
        except Exception:  # noqa: BLE001 - one person's bad data never stops the others
            out["failed"] += 1
            ops_telemetry.record("error", category="inspector", component="inspector", severity="warning")
            tried = out["inspected"] + out["failed"]
            if tried >= BREAKER_MIN and out["failed"] / tried > BREAKER_RATE:
                out["tripped"], out["partial"] = True, True
                break
            continue
        if r.get("skipped"):
            out["skipped"] += 1
            continue
        out["inspected"] += 1
        out["items"] += int(r.get("items", 0))
        out["pushed"] += int(bool(r.get("pushed")))
        out["over_budget"] += int(bool(r.get("over_budget")))
    out["duration_ms"] = round((clock() - t0) * 1000)
    counts = {k: int(v) for k, v in out.items() if k in ops_telemetry.INSPECTOR_NUMBERS or k in ("tripped", "partial")}   # a stopped or partial run is a 1
    ops_telemetry.record("inspector", event="batch", **counts)
    return out
