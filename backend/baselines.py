"""Personal baselines: what is usual for THIS person, and whether the last few days have moved away from it.

Pure: pass dated numbers in, get a plain fact and fixed wording out. Nothing here reads a database or calls a model.

* **A change is flagged only when it is sustained.** At least 3 of the last 4 logged days sit more than ``SPREADS`` robust spreads from the
  person's own rolling 28-day median, all on the same side. A single odd day never makes an item.
* **The baseline is the person's own** (median and median absolute deviation of the days before that window), never a population range.
  Wording says "your usual", never "normal" or "abnormal", and never names a condition.
* **A quiet stretch is a gap, never a result.** Too few logged days, or a last log more than ``FRESH_DAYS`` ago, gives no change.
* **Symptoms get a persistence rule, not a baseline:** the same symptom on 3 or more of the last 7 days, or on and off across two weeks.
  That leads to a care item (see ``inspector``), never to "keep it up".
* **Symptom-like series** (a body reading such as heart rate) always get care wording in either direction.
"""
from __future__ import annotations

from datetime import date
from statistics import median
from typing import Any

SPREADS = 2.5            # robust spreads away from the usual
WINDOW = 4               # the last logged days that are looked at
NEEDED = 3               # of those, how many must be outside, on one side
BASE_DAYS = 28           # how far back "usual" reaches
SKIP_DAYS = 7            # ...ending this long before the last four logs, so the start of a change does not move what is usual
MIN_BASE = 14            # logged days needed to know what is usual
FRESH_DAYS = 2           # the newest log must be this recent, or it is a gap and not a change
MAD_TO_SD = 1.4826       # makes the median absolute deviation comparable to a standard deviation
MAX_LAG1 = 0.6

SYMPTOM_DAYS, SYMPTOM_WINDOW = 3, 7
SYMPTOM_WEEKS_EACH = 2   # on and off: at least this many days in each of two weeks in a row

# series -> (what it is, how it reads, the smallest spread worth noticing, area, kind). kind: habit | state | body.
#   habit: something the person does (sleep, moving, drinks); state: how they feel; body: a reading, always worded as "worth mentioning".
# Food and weight are left out on purpose: pointing at "less than usual" can do harm, and a partial food log is not a measurement.
SERIES: dict[str, dict[str, Any]] = {
    "sleep_hours": {"floor": 0.5, "area": "sleep", "kind": "habit", "unit": "nights"},
    "mood": {"floor": 0.75, "area": "mind", "kind": "state", "unit": "days"},
    "activity_minutes": {"floor": 10.0, "area": "move", "kind": "habit", "unit": "days"},
    "hydration_ml": {"floor": 250.0, "area": "water", "kind": "habit", "unit": "days"},
    "resting_hr": {"floor": 3.0, "area": "body", "kind": "body", "unit": "readings"},
}

# Fixed wording per series and direction. {n} is how many of the last 4 logged days were outside the usual.
TEXT: dict[tuple[str, str], str] = {
    ("sleep_hours", "low"): "Your sleep has been shorter than your usual on {n} of your last 4 logged nights.",
    ("sleep_hours", "high"): "Your sleep has been longer than your usual on {n} of your last 4 logged nights.",
    ("mood", "low"): "Your logged mood has been lower than your usual on {n} of your last 4 logged days. I am here if you want to talk, and so is someone you trust.",
    ("mood", "high"): "Your logged mood has been higher than your usual on {n} of your last 4 logged days.",
    ("activity_minutes", "low"): "You have moved less than your usual on {n} of your last 4 logged days.",
    ("activity_minutes", "high"): "You have moved more than your usual on {n} of your last 4 logged days.",
    ("hydration_ml", "low"): "The drinks you logged have been fewer than your usual on {n} of your last 4 logged days.",
    ("hydration_ml", "high"): "The drinks you logged have been more than your usual on {n} of your last 4 logged days.",
    ("resting_hr", "low"): ("Your logged heart rate has been lower than your usual on {n} of your last 4 readings. Heart rate depends on when and how it is measured. "
                            "If it worries you or keeps going, it is worth mentioning to a clinician."),
    ("resting_hr", "high"): ("Your logged heart rate has been higher than your usual on {n} of your last 4 readings. Heart rate depends on when and how it is measured. "
                             "If it worries you or keeps going, it is worth mentioning to a clinician."),
}
NOT_A_CAUSE = "This is from your own logs. It is not a diagnosis and not a cause."

Series = dict[date, float | None]


def lag1(values: list[float]) -> float:
    """How much one logged day tends to follow the one before it (0 when there are too few days, never below 0 or above 0.6)."""
    if len(values) < 10:
        return 0.0
    a, b = values[:-1], values[1:]
    ma, mb = sum(a) / len(a), sum(b) / len(b)
    sa, sb = sum((x - ma) ** 2 for x in a), sum((y - mb) ** 2 for y in b)
    if sa <= 0 or sb <= 0:
        return 0.0
    return max(0.0, min(MAX_LAG1, sum((x - ma) * (y - mb) for x, y in zip(a, b)) / (sa * sb) ** 0.5))


def usual(values: list[float]) -> tuple[float, float]:
    """(median, robust spread) of a person's own values. The spread is the median absolute deviation scaled to a standard deviation, and it is
    widened when one day tends to follow the next (a rough day is often followed by another), so a long wobble is not mistaken for a change."""
    m = median(values)
    r = lag1(values)
    return m, median(abs(v - m) for v in values) * MAD_TO_SD * ((1 + r) / (1 - r)) ** 0.5


def change(series: Series, today: date, floor: float = 0.0) -> dict[str, Any] | None:
    """The sustained move away from this person's usual, or None. ``floor`` is the smallest spread worth noticing for this series
    (a person whose sleep never varies still needs a real difference, not a rounding error, to count)."""
    logged = sorted(d for d, v in series.items() if v is not None and d <= today)
    if len(logged) < WINDOW + MIN_BASE:
        return None
    recent = logged[-WINDOW:]
    if (today - recent[-1]).days > FRESH_DAYS or (recent[-1] - recent[0]).days > 3 * WINDOW:
        return None   # quiet lately, or the four logs are spread too thin to call a run
    base = [float(series[d]) for d in logged[:-WINDOW] if SKIP_DAYS <= (recent[0] - d).days <= SKIP_DAYS + BASE_DAYS]  # type: ignore[arg-type]
    if len(base) < MIN_BASE:
        return None
    mid, spread = usual(base)
    spread = max(spread, floor, 1e-9)
    z = [(float(series[d]) - mid) / spread for d in recent]  # type: ignore[arg-type]
    low, high = sum(1 for v in z if v <= -SPREADS), sum(1 for v in z if v >= SPREADS)
    if low >= NEEDED and not high:
        direction, n = "low", low
    elif high >= NEEDED and not low:
        direction, n = "high", high
    else:
        return None
    return {"direction": direction, "n": n, "of": WINDOW, "usual": round(mid, 2), "spread": round(spread, 3), "base_days": len(base),
            "days": [d.isoformat() for d in recent]}


def describe(name: str, found: dict[str, Any]) -> str | None:
    """The fixed sentence for a change, or None for a series with no wording."""
    template = TEXT.get((name, found["direction"]))
    return template.format(n=found["n"]) if template else None


def changes(series: dict[str, Series], today: date) -> list[dict[str, Any]]:
    """Every sustained change across the series that have wording, with the series name, area and kind."""
    out = []
    for name, spec in SERIES.items():
        found = change(series.get(name) or {}, today, spec["floor"])
        if found:
            out.append({**found, "series": name, "area": spec["area"], "kind": spec["kind"], "text": describe(name, found)})
    return out


def quiet_series(series: dict[str, Series], today: date, names: tuple[str, ...], min_days: int = 5, quiet_days: int = 3) -> list[dict[str, Any]]:
    """Series the person usually logs (``min_days`` or more of the last 30) that have gone quiet for ``quiet_days`` or more. A gap, never a zero."""
    out = []
    for name in names:
        logged = sorted(d for d, v in (series.get(name) or {}).items() if v is not None and d <= today)
        recent = [d for d in logged if (today - d).days < 30]
        if len(recent) >= min_days and (today - logged[-1]).days >= quiet_days:
            out.append({"series": name, "quiet_days": (today - logged[-1]).days, "logged_30": len(recent)})
    return out


def persistent_symptoms(by_symptom: dict[str, set[date]], today: date) -> list[dict[str, Any]]:
    """Symptoms that keep coming back: 3 or more of the last 7 days, or at least 2 days in each of two weeks in a row."""
    out = []
    for name, days in sorted(by_symptom.items()):
        week = sum(1 for d in days if 0 <= (today - d).days < SYMPTOM_WINDOW)
        before = sum(1 for d in days if SYMPTOM_WINDOW <= (today - d).days < 2 * SYMPTOM_WINDOW)
        if week >= SYMPTOM_DAYS:
            out.append({"symptom": name, "days": week, "window": SYMPTOM_WINDOW, "rule": "three_of_seven"})
        elif week >= SYMPTOM_WEEKS_EACH and before >= SYMPTOM_WEEKS_EACH:
            out.append({"symptom": name, "days": week + before, "window": 2 * SYMPTOM_WINDOW, "rule": "on_and_off"})
    return out

