"""The weekly review and the monthly letter (plan 5.5): a short, fixed-wording look back at the person's own logs. No model, no cost, nothing invented.

A week review has up to five parts, a month letter up to six. Every sentence is a fixed template filled with numbers counted from the logs, the
ledger of Bubbles' own guesses and the experiments the person ran, so a number can be checked against the data (tests do). A part with nothing true to
say is left out rather than padded; a quiet week is said as a gap, never read as good or bad; nothing here names a condition, says "normal", or gives a
score or a streak.

Each review is a signed ``review`` document (one per week or month), so there is no schema change and "delete all my data" removes them. The weekly
review also goes into "For you" as one card that opens it in Patterns. Pure functions first; the functions that read and write documents are at the end.
"""
from __future__ import annotations

import calendar
from datetime import date, datetime, timedelta, timezone
from typing import Any

import baselines
import doc_store
import experiments as X
import prediction_ledger as pl

KIND = "review"
KEEP_WEEKS, KEEP_MONTHS = 12, 12
CATCH_UP_DAYS = 3                      # a review that was not made on its day is still made up to this many days later
MIN_LOGGED_WEEK = 3                    # a week with fewer logged days has no review
MIN_LOGGED_MONTH = 7                   # a month with fewer logged days has no letter
LABEL = {"sleep_hours": "sleep", "mood": "mood", "activity_minutes": "movement", "hydration_ml": "drinks", "calories": "meals"}
NOTE_WEEK = "This is from your own logs. It is not a diagnosis and not a cause."


# --- time (pure) ------------------------------------------------------------------------------------------------------------------------

def week_of(today: date) -> tuple[date, date]:
    """(first, last) day of the week that ended before ``today``'s own week began: the Monday to Sunday the review looks back on."""
    this_monday = today - timedelta(days=today.weekday())
    return this_monday - timedelta(days=7), this_monday - timedelta(days=1)


def month_of(today: date) -> tuple[date, date]:
    """(first, last) day of the calendar month before ``today``'s."""
    last = today.replace(day=1) - timedelta(days=1)
    return last.replace(day=1), last


def week_id(first: date) -> str:
    return f"week:{first.isoformat()}"


def month_id(first: date) -> str:
    return f"month:{first.strftime('%Y-%m')}"


def week_due(today: date, have: set[str]) -> bool:
    """On Monday, or up to three days late when the person had not opened the app, and only once per week."""
    first, _last = week_of(today)
    return today.weekday() <= CATCH_UP_DAYS and week_id(first) not in have


def month_due(today: date, have: set[str]) -> bool:
    first, _last = month_of(today)
    return today.day <= CATCH_UP_DAYS + 1 and month_id(first) not in have


# --- counting (pure) -------------------------------------------------------------------------------------------------------------------

def _days_logged(series: dict[str, baselines.Series], name: str, first: date, last: date) -> int:
    return sum(1 for d, v in (series.get(name) or {}).items() if v is not None and first <= d <= last)


def _any_day(series: dict[str, baselines.Series], first: date, last: date) -> int:
    return len({d for name in LABEL for d, v in (series.get(name) or {}).items() if v is not None and first <= d <= last})


def _list(parts: list[str]) -> str:
    return parts[0] if len(parts) == 1 else ", ".join(parts[:-1]) + " and " + parts[-1]


def logged_part(series: dict[str, baselines.Series], first: date, last: date, noun: str) -> dict[str, str] | None:
    """What was logged, and what went quiet. The count is of days, never of values."""
    days = (last - first).days + 1
    seen = _any_day(series, first, last)
    if seen == 0:
        return {"id": "logged", "text": f"Nothing was logged last {noun}, so there is nothing to look over. A few quick logs each day would give the next one something to work with."}
    counts = [(LABEL[n], _days_logged(series, n, first, last)) for n in LABEL]
    shown = [f"{label} on {k}" for label, k in sorted(counts, key=lambda c: -c[1])[:3] if k > 0]
    text = f"You logged something on {seen} of {days} days last {noun}: {_list(shown)}."
    quiet = []
    for name, label in ((n, LABEL[n]) for n in LABEL):
        before = sum(1 for d, v in (series.get(name) or {}).items() if v is not None and 0 < (first - d).days <= 30)
        if before >= 5 and _days_logged(series, name, first, last) <= (1 if noun == "week" else 3):
            quiet.append(label)
    if quiet:
        text += f" {_list(quiet).capitalize()} went quiet. A quiet stretch is a gap, not a good or bad sign."
    return {"id": "logged", "text": text}


def _guess_meta(link: list[str]) -> tuple[str, str, str, str] | None:
    meta = next((m for m in pl.LINKS if [m[0], m[1]] == link), None)
    return None if meta is None else (meta[3], meta[4], meta[5], f"{meta[0]}->{meta[1]}")


def guess_parts(ledger: dict[str, Any], first: date, last: date) -> list[dict[str, str]]:
    """One thing that held up and one that did not, from guesses whose day fell in the period. A miss is said as plainly as a hit."""
    tally: dict[str, dict[str, Any]] = {}
    for e in ledger.get("entries", []):
        if e.get("scored") not in ("hit", "miss"):
            continue
        target = date.fromisoformat(e["target"])
        if not first <= target <= last:
            continue
        row = tally.setdefault(f"{e['link'][0]}->{e['link'][1]}", {"link": e["link"], "hit": 0, "miss": 0, "last": e})
        row[e["scored"]] += 1
        row["last"] = e
    out: list[dict[str, str]] = []
    for want, field_ in (("hit", "held"), ("miss", "missed")):
        rows = [r for r in tally.values() if r[want] > 0]
        if not rows:
            continue
        row = max(rows, key=lambda r: (r[want], r["link"]))
        meta = _guess_meta(row["link"])
        if not meta:
            continue
        ylabel, low, high, _key = meta
        last_guess = row["last"]
        lead = low if last_guess["x_now"] < last_guess["x_usual"] else high
        trust = pl.trust(ledger, *row["link"])
        said = f"Bubbles guessed your {ylabel} would run {last_guess['expected']} than usual after {lead}"
        if want == "hit":
            text = f"One thing that held up: {said}, and it was right {row['hit']} of {row['hit'] + row['miss']} times last {'week' if (last - first).days < 10 else 'month'}."
            if trust["status"] == "earned":
                text += f" Over all of your logs it has been right {trust['right']} of {trust['of']} times."
        else:
            text = f"One thing that did not hold: {said}, and it was wrong {row['miss']} of {row['hit'] + row['miss']} times last {'week' if (last - first).days < 10 else 'month'}."
            text += (" Over all of your logs it has been right too seldom, so Bubbles has stopped saying it." if trust["status"] == "doubted"
                     else f" Over all of your logs it has been right {trust['right']} of {trust['of']} times, so Bubbles is still only learning it.")
        out.append({"id": field_, "text": text})
    return out


def change_part(series: dict[str, baselines.Series], last: date) -> dict[str, str] | None:
    """One change from the person's usual (the same fixed sentence the inbox uses), or a plain line that nothing moved far in what was logged."""
    found = baselines.changes(series, last)
    if found:
        item = next((c for c in found if c.get("text")), None)
        if item:
            return {"id": "change", "text": item["text"]}
    return None


def suggestion_part(series: dict[str, baselines.Series], first: date, last: date, noun: str) -> dict[str, str]:
    """One small, non-medical suggestion from what was logged. Never advice about a body."""
    days = (last - first).days + 1
    for name in ("sleep_hours", "mood", "activity_minutes", "hydration_ml"):
        before = sum(1 for d, v in (series.get(name) or {}).items() if v is not None and 0 < (first - d).days <= 30)
        if before >= 5 and _days_logged(series, name, first, last) <= days // 4:
            return {"id": "next", "text": f"A small step for next {noun}: log {LABEL[name]} on a few more days, so Bubbles can compare it with your usual."}
    if _any_day(series, first, last) <= days // 2:
        return {"id": "next", "text": f"A small step for next {noun}: pick one thing to log each day, even a single tap."}
    return {"id": "next", "text": f"A small step for next {noun}: keep logging the way you have. A longer stretch makes what Bubbles tells you easier to trust."}


def experiment_part(proposal: dict[str, str] | None, finished: list[dict[str, Any]]) -> dict[str, str] | None:
    if finished:
        exp = finished[0]
        return {"id": "experiment", "text": f"Your test \"{X.CATALOGUE[exp['cat']]['title']}\" finished. {exp['result']['text']}"}
    if proposal:
        return {"id": "experiment", "text": f"If you like, try a small test: {X.CATALOGUE[proposal['cat']]['title']}. You can start it from Patterns, and stop it whenever you want."}
    return None


def consistency_part(series: dict[str, baselines.Series], first: date, last: date) -> dict[str, str] | None:
    """"You logged sleep on 22 of 30 days": a count of days, with no streak and no target."""
    days = (last - first).days + 1
    counts = sorted(((LABEL[n], _days_logged(series, n, first, last)) for n in LABEL), key=lambda c: -c[1])
    shown = [f"{label} on {k}" for label, k in counts[:3] if k > 0]
    if not shown:
        return None
    return {"id": "consistency", "text": f"Over {days} days, you logged {_list(shown)}."}


def earned_part(ledger: dict[str, Any]) -> dict[str, str] | None:
    """Guesses that have held up for this person so far, from the ledger's own record."""
    lines = []
    for x, y, _lag, ylabel, low, _high in pl.LINKS:
        trust = pl.trust(ledger, x, y)
        if trust["status"] == "earned":
            lines.append(f"{low} and your {ylabel} ({trust['right']} of {trust['of']})")
    if not lines:
        return None
    return {"id": "earned", "text": f"Guesses that have held up in your own days so far: {_list(lines[:3])}. These are links in your logs, not causes."}


def _experiments_in(rows: list[dict[str, Any]], first: date, last: date) -> list[dict[str, Any]]:
    out = []
    for r in rows:
        at = r.get("finished_at") or r.get("stopped_at")
        try:
            day = datetime.fromisoformat(str(at).replace("Z", "+00:00")).date()
        except (TypeError, ValueError):
            continue
        if r.get("status") in ("finished", "stopped") and first <= day <= last + timedelta(days=CATCH_UP_DAYS):
            out.append(r)
    return out


def build_week(series: dict[str, baselines.Series], today: date, ledger: dict[str, Any], rows: list[dict[str, Any]],
               proposal: dict[str, str] | None) -> dict[str, Any] | None:
    first, last = week_of(today)
    if _any_day(series, first, last) < MIN_LOGGED_WEEK:
        return None   # too quiet a week to look back on; nothing is made up, and next week's review starts fresh
    parts = [logged_part(series, first, last, "week"), *guess_parts(ledger, first, last), change_part(series, last), suggestion_part(series, first, last, "week"),
             experiment_part(proposal, [r for r in _experiments_in(rows, first, last) if r["status"] == "finished"])]
    return {"id": week_id(first), "kind": "week", "start": first.isoformat(), "end": last.isoformat(), "title": "Your week", "parts": [p for p in parts if p], "note": NOTE_WEEK}


def build_month(series: dict[str, baselines.Series], today: date, ledger: dict[str, Any], rows: list[dict[str, Any]]) -> dict[str, Any] | None:
    first, last = month_of(today)
    if len({d for name in LABEL for d, v in (series.get(name) or {}).items() if v is not None and first <= d <= last}) < MIN_LOGGED_MONTH:
        return None
    mine = _experiments_in(rows, first, last)
    ran = [f"{X.CATALOGUE[r['cat']]['title']}: {r['result']['text']}" if r["status"] == "finished"
           else f"{X.CATALOGUE[r['cat']]['title']}: you stopped it early, which is fine." for r in mine]
    parts = [consistency_part(series, first, last), earned_part(ledger), *guess_parts(ledger, first, last), change_part(series, last),
             {"id": "experiments", "text": "Tests you ran: " + " ".join(ran)} if ran else None, suggestion_part(series, first, last, "month")]
    return {"id": month_id(first), "kind": "month", "start": first.isoformat(), "end": last.isoformat(), "title": f"{calendar.month_name[first.month]} in your own data",
            "parts": [p for p in parts if p], "note": NOTE_WEEK}


# --- the person's documents -----------------------------------------------------------------------------------------------------------

def have(db: Any, uid: str) -> set[str]:
    return {str(d["key"]) for d in doc_store.list_docs(db, uid, KIND, 60)}


def save(db: Any, uid: str, review: dict[str, Any], now: datetime | None = None) -> None:
    doc_store.put(db, uid, KIND, review["id"], {**review, "created_at": (now or datetime.now(timezone.utc)).isoformat()})
    docs = sorted((d for d in doc_store.list_docs(db, uid, KIND, 80) if str(d["key"]).startswith(review["kind"] + ":")), key=lambda d: str(d["key"]), reverse=True)
    for old in docs[KEEP_WEEKS if review["kind"] == "week" else KEEP_MONTHS:]:
        doc_store.delete(db, uid, KIND, str(old["key"]))


def public(review: dict[str, Any]) -> dict[str, Any]:
    return {"id": review["id"], "kind": review["kind"], "title": review["title"], "start": review["start"], "end": review["end"],
            "parts": [{"id": p["id"], "text": p["text"]} for p in review.get("parts", [])], "note": review.get("note", "")}


def list_public(db: Any, uid: str, limit: int = 24) -> list[dict[str, Any]]:
    rows = [d["payload"] for d in doc_store.list_docs(db, uid, KIND, 60) if isinstance(d["payload"], dict) and d["payload"].get("parts")]
    return [public(r) for r in sorted(rows, key=lambda r: str(r.get("end")), reverse=True)[:limit]]


def candidate(review: dict[str, Any]) -> dict[str, Any]:
    """The one "For you" card that points at a new review."""
    week = review["kind"] == "week"
    return {"ref": f"review:{review['id']}", "kind": "review", "area": None, "sensitive": False,
            "text": "Your week in Bubbles is ready to read." if week else "Your month in Bubbles is ready to read.",
            "value": 0.7, "confidence": 1.0, "ask": {"options": [{"id": "open", "label": "Read it", "href": f"/insights?review={review['id']}"}]},
            "why": {"evidence": f"From what you logged between {review['start']} and {review['end']}.", "sure": "These are counts and checks of Bubbles' own guesses.",
                    "note": review.get("note", ""), "sources": []}}
