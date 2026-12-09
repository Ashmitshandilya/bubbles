"""What Phase I2 adds to the daily look (plan 5.4 to 5.7): the chooser's questions, tests on yourself, the weekly review and the monthly letter, reminders that
follow the person, a drafted note for a visit, and what the look learns about the person.

``inspector.inspect`` calls ``extras`` in a full look and ``learn`` after the day's run is written. Everything here returns candidates or writes the
person's own signed documents; nothing reaches a model, a partner or a phone (the one phone notification is still ``inspector``'s, generic and sensitive-free).
"""
from __future__ import annotations

from datetime import date, datetime, timedelta
from typing import Any

import association_loader
import care_draft
import doc_store
import experiments as X
import inbox_rank as rank
import person_model
import question_chooser as Q
import rag_links
import reviews
import routines
import wellness_common as W
from health_logs import DOMAINS, list_domain

PROPOSE_REF = "experiment:propose:"
EXPERIENCE = ("experience", "main")
SOURCE_AREAS = {"sleep_hours": "sleep", "mood": "mood", "activity_minutes": "move", "hydration_ml": "water", "calories": "food"}
AREA_LOGGED_DAYS = 10     # of the last 30, before an area counts as one the person uses
USEFUL_MIN, USEFUL_SHARE = 3, 0.6
REVIEW_FRESH_DAYS = 10    # a review is offered in "For you" for this long after its period ended
LEARNED_SOURCES = (("active_time", "app_opens"), ("areas_used", "regular_logs"), ("useful_kinds", "inbox"))
KIND_OF = {"insight": "insight", "question": "question", "nudge": "nudge", "review": "review"}


def experience_of(db: Any, uid: str) -> dict[str, Any]:
    doc = doc_store.get(db, uid, *EXPERIENCE)
    return doc if isinstance(doc, dict) else {}


def blocked(db: Any, uid: str) -> frozenset[str]:
    """What rules a test out for this person (a care team's fluid plan rules out the water test)."""
    try:
        flags = W.load_condition_flags(db, uid, W.load_profile(db, uid))
    except Exception:  # noqa: BLE001 - if it cannot be read, the cautious answer is to rule the test out
        return frozenset({"fluid_restricted"})
    return frozenset({"fluid_restricted"} if flags.get("fluid_restricted") else ())


# --- tests on yourself ------------------------------------------------------------------------------------------------------------------

def _running_candidates(exp: dict[str, Any], today: date) -> list[dict[str, Any]]:
    cat = X.CATALOGUE[exp["cat"]]
    part = X.part_of(exp, today)
    if part is None or exp["status"] != "running":
        return []
    pub = X.public(exp, today)
    why = {"evidence": f"You are on day {pub['day']} of {pub['of']} of \"{cat['title']}\".", "sure": "This is a count of days.",
           "note": "Bubbles compares your days with and without it. You can stop whenever you want, from Patterns.", "sources": []}
    first_of_part = next(first for p, first, _last in X.schedule(date.fromisoformat(exp["start"]), exp["design"]) if first <= today <= _last) == today
    if part == "A":
        if not first_of_part:
            return []
        text = (f"Your test \"{cat['title']}\" starts today. For the next {X.BASELINE_DAYS} days, do what you usually do and keep logging {pub['measures']}."
                if today.isoformat() == exp["start"] else
                f"Back to what you usually do for {X.BASELINE_DAYS} days. Keep logging {pub['measures']}.")
        return [{"ref": f"exp:{exp['id']}:{today.isoformat()}", "kind": "nudge", "area": None, "sensitive": False, "text": text, "value": 0.35, "confidence": 1.0, "why": why}]
    if pub["today_answer"]:
        return []
    return [{"ref": f"exp:{exp['id']}:{today.isoformat()}", "kind": "nudge", "area": None, "sensitive": False, "value": 0.55, "confidence": 1.0,
             "text": f"Day {pub['day']} of {pub['of']}. {cat['ask']}", "ask": {"options": [{"id": "did", "label": "Yes"}, {"id": "skip", "label": "Not today"}]}, "why": why}]


def _finished_candidates(rows: list[dict[str, Any]], today: date) -> list[dict[str, Any]]:
    out = []
    for exp in rows:
        if exp.get("status") != "finished" or not exp.get("result"):
            continue
        try:
            done = datetime.fromisoformat(str(exp["finished_at"]).replace("Z", "+00:00")).date()
        except (KeyError, ValueError):
            continue
        if (today - done).days > 3:
            continue
        out.append({"ref": f"milestone:exp:{exp['id']}", "kind": "milestone", "area": None, "sensitive": False, "value": 0.8, "confidence": 1.0,
                    "text": f"Your test \"{X.CATALOGUE[exp['cat']]['title']}\" is finished. {exp['result']['text']}",
                    "why": {"evidence": f"From the days you logged between {exp['start']} and {X.last_day(exp).isoformat()}.", "sure": "A test compares your own days with and without it.",
                            "note": "It is not a cause and not a diagnosis.", "sources": []}})
    return out


def _proposal_candidate(proposal: dict[str, str], series: dict[str, Any], today: date) -> dict[str, Any]:
    cat = X.CATALOGUE[proposal["cat"]]
    logged = X.logged_recently(series, proposal["outcome"], today)
    return {"ref": f"{PROPOSE_REF}{proposal['cat']}", "kind": "nudge", "area": None, "sensitive": False, "quiet_days": X.PROPOSE_GAP_DAYS, "value": 0.5, "confidence": 0.8,
            "meta": proposal, "pair": cat["pair"], "text": f"Want to try a small test? \"{cat['title']}\". {cat['why']}",
            "ask": {"options": [{"id": "start2", "label": "Try it for two weeks"}, {"id": "start4", "label": "Try the four-week version"}, {"id": "decline", "label": "Not for me"}]},
            "why": {"evidence": f"You logged {X.OUTCOME_NAME[proposal['outcome']]} on {logged} of the last 28 days, enough to compare. {cat['how']}",
                    "sure": "A test compares your own days with and without it. The four-week version repeats it, which makes the answer firmer.",
                    "note": f"{X.NOT_PROOF} Nothing medical, and you can stop whenever you like.", "sources": []}}


def experiment_candidates(db: Any, uid: str, series: dict[str, Any], today: date, now: datetime, off: int, prefs: dict[str, Any], goal: str | None
                          ) -> tuple[list[dict[str, Any]], dict[str, str] | None]:
    """(the day's candidates about tests, the test that could be offered). A running test whose last day has passed is analysed here."""
    rows = X.load_all(db, uid)
    live = X.running(rows)
    if live and live["outcome"] == "headache":
        series["headache"] = association_loader.headache_days(db, uid, 90, off, series)
    if live and X.is_over(live, today) and X.finish_due(db, uid, series, today, now):
        rows, live = X.load_all(db, uid), None
    out = _finished_candidates(rows, today)
    if live:
        return out + _running_candidates(live, today), None
    no = blocked(db, uid)
    if "fluid_restricted" not in no:
        series["headache"] = association_loader.headache_days(db, uid, 90, off, series)
    skip = frozenset(c for c in X.CATALOGUE if not rank.eligible(prefs, {"ref": f"{PROPOSE_REF}{c}", "kind": "nudge", "quiet_days": X.PROPOSE_GAP_DAYS}, today, False))
    proposal = X.proposal(series, today, goal, no, skip)
    if proposal:
        out.append(_proposal_candidate(proposal, series, today))
    return out, proposal


# --- the whole of it --------------------------------------------------------------------------------------------------------------------

def extras(db: Any, uid: str, *, series: dict[str, Any], ledger: dict[str, Any], today: date, now: datetime, off: int, prefs: dict[str, Any]) -> list[dict[str, Any]]:
    """The candidates a full look adds to the ones the first phase builds. Writes only the person's own documents (a finished test's result, a new
    review), each idempotent. A question about something the person does not use is dropped."""
    experience = experience_of(db, uid)
    out: list[dict[str, Any]] = []
    out += Q.test_candidates(ledger, series, today)
    answered = {str(d["key"]) for d in doc_store.list_docs(db, uid, Q.CONTEXT_KIND, 60)}
    out += Q.guess_candidates(series, answered, today)
    exp_cands, proposal = experiment_candidates(db, uid, series, today, now, off, prefs, experience.get("goal"))
    out += exp_cands
    out += _review_candidates(db, uid, series, ledger, today, now, proposal)
    import notifications
    settings = notifications.load_settings(db, uid)
    drink_rows = routines.drinks(list_domain(db, "hydration", DOMAINS["hydration"], uid, 15)["entries"], off, _normalize)
    out += routines.review_reminders(db, uid, now, off, settings, drink_rows)
    return [c for c in out if Q.allowed(c.get("area"), experience)]


def _normalize(value: Any) -> str:
    import hydration_engine as H
    return H.normalize_type(value)


def _review_candidates(db: Any, uid: str, series: dict[str, Any], ledger: dict[str, Any], today: date, now: datetime, proposal: dict[str, str] | None
                       ) -> list[dict[str, Any]]:
    have = reviews.have(db, uid)
    rows = X.load_all(db, uid)
    if reviews.week_due(today, have):
        week = reviews.build_week(series, today, ledger, rows, proposal)
        if week:
            reviews.save(db, uid, week, now)
    if reviews.month_due(today, have):
        letter = reviews.build_month(series, today, ledger, rows)
        if letter:
            reviews.save(db, uid, letter, now)
    out = []
    for rv in (d["payload"] for d in doc_store.list_docs(db, uid, reviews.KIND, 8)):
        if isinstance(rv, dict) and rv.get("parts") and 0 <= (today - date.fromisoformat(rv["end"])).days <= REVIEW_FRESH_DAYS:
            out.append(reviews.candidate(rv))
    return sorted(out, key=lambda c: c["ref"])[-1:]   # one review card at a time: the newest


def attach_sources(chosen: list[dict[str, Any]]) -> None:
    """What published sources say about why a proposed test might help, looked up only for a test that was actually chosen for the day (the lookup is cached)."""
    for c in chosen:
        if c.get("pair") and "id" not in c:
            c["why"]["sources"] = [{"title": s.get("title"), "name": s.get("source_name"), "url": s.get("source_url")} for s in rag_links.evidence_for_pair(c["pair"])[:2]]


def attach_drafts(db: Any, uid: str, cands: list[dict[str, Any]], today: date, off: int) -> None:
    """Give each care item for a persistent symptom its drafted note for a visit (read only when there is one)."""
    care = [c for c in cands if c["kind"] == "care" and c["ref"].startswith("care:symptom:")]
    if not care:
        return
    entries = list_domain(db, "symptoms", DOMAINS["symptoms"], uid, care_draft.WINDOW_DAYS)["entries"]
    notes = care_draft.drafts(entries, [c["ref"].split(":", 2)[2] for c in care], today, off)
    for c in care:
        draft = notes.get(c["ref"].split(":", 2)[2])
        if draft:
            c["draft"] = draft


# --- what the look learns -----------------------------------------------------------------------------------------------------------------

def learned(prefs: dict[str, Any], series: dict[str, Any], today: date) -> list[tuple[str, str, str, str, float]]:
    """Person Model evidence from watching: when the person opens the app, which parts of Bubbles they log regularly, which kinds of item they mark useful.
    Only counts and times, never anything they wrote. Pure."""
    out: list[tuple[str, str, str, str, float]] = []
    if len(prefs.get("opens") or []) >= rank.MIN_OPENS:
        out.append(("active_time", person_model.hour_bucket(rank.usual_minute(prefs) // 60), "app_opens", "app_opens", 1.5))
    for name, area in SOURCE_AREAS.items():
        days = sum(1 for d, v in (series.get(name) or {}).items() if v is not None and 0 <= (today - d).days < 30)
        if days >= AREA_LOGGED_DAYS:
            out.append(("areas_used", area, "regular_logs", "regular_logs", 2.0))
    table = prefs.get("interest") or {}
    for kind in KIND_OF:
        counts = table.get(f"kind:{kind}") or {}
        useful, dismissed = int(counts.get("useful", 0)), int(counts.get("dismissed", 0))
        if useful >= USEFUL_MIN and useful / (useful + dismissed) >= USEFUL_SHARE:
            out.append(("useful_kinds", kind, "inbox", "found_useful", 2.0))
    return out


def learn(db: Any, uid: str, prefs: dict[str, Any], series: dict[str, Any], today: date, now: datetime) -> None:
    """Write what the look learned into the Person Model, replacing what the same look wrote before (a fact that stopped being true is taken out)."""
    person_model.observe_learned(db, uid, learned(prefs, series, today), now, replace=LEARNED_SOURCES)
