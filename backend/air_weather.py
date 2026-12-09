"""Air and weather context for a person's own logs (plan Phase X).

The server asks Open-Meteo's free air-quality and weather APIs (no key) for the city the person chose in the Stars lens, and turns
the answer into daily series for association_loader: PM2.5 (the day's mean, in micrograms per cubic metre), the day's maximum
temperature, and two yes/no series from the person's own symptom logs (a headache day, a cough day).

Privacy by construction, in code:

* Only the rounded coordinates of a bundled city go out (one decimal place), plus fixed API parameters. No user id, no name, no
  header that identifies the person. ``_get`` is the only function that talks to the network, and a test pins its arguments.
* Calls are cached per city per hour. The cache holds city-level weather, never anything about a person, and a new hour replaces it.
* A missing city, consent, network or answer is an absent series, never zero: nothing is compared on a day with no reading.
"""
from __future__ import annotations

from datetime import date, datetime, timedelta, timezone
from typing import Any

import consent
import doc_store
import stars_lens
import wellness_common as W
from health_logs import DOMAINS, list_domain

AIR_URL = "https://air-quality-api.open-meteo.com/v1/air-quality"
WEATHER_URL = "https://api.open-meteo.com/v1/forecast"
TIMEOUT_SECONDS = 4
PAST_DAYS = 60
MAX_CACHE = 200

_cache: dict[tuple[str, str], dict[str, dict[str, float | None]]] = {}


def _get(url: str, params: dict[str, Any]) -> dict[str, Any] | None:
    """The one network call. Only city coordinates and fixed Open-Meteo parameters are sent."""
    import requests
    try:
        resp = requests.get(url, params=params, timeout=TIMEOUT_SECONDS)
        return resp.json() if resp.status_code == 200 else None
    except (requests.RequestException, ValueError):
        return None


def _mean_by_day(times: list[str], values: list[Any]) -> dict[str, float | None]:
    per: dict[str, list[float]] = {}
    for t, v in zip(times, values):
        if isinstance(v, (int, float)) and not isinstance(v, bool):
            per.setdefault(str(t)[:10], []).append(float(v))
    return {d: round(sum(xs) / len(xs), 1) for d, xs in per.items()}


def city_readings(city: dict[str, Any], hour: str) -> dict[str, dict[str, float | None]]:
    """Daily PM2.5 mean and max temperature for a bundled city, cached per hour. Empty when the APIs cannot be reached."""
    key = (str(city["id"]), hour)
    if key in _cache:
        return _cache[key]
    coords = {"latitude": round(float(city["lat"]), 1), "longitude": round(float(city["lon"]), 1), "timezone": "auto", "past_days": PAST_DAYS,
              "forecast_days": 1}
    out: dict[str, dict[str, float | None]] = {}
    air = _get(AIR_URL, {**coords, "hourly": "pm2_5"}) or {}
    hourly = air.get("hourly") or {}
    if hourly.get("time"):
        out["pm25"] = _mean_by_day(hourly["time"], hourly.get("pm2_5") or [])
    weather = _get(WEATHER_URL, {**coords, "daily": "temperature_2m_max"}) or {}
    daily = weather.get("daily") or {}
    if daily.get("time"):
        out["heat"] = {str(d)[:10]: (round(float(v), 1) if isinstance(v, (int, float)) else None)
                       for d, v in zip(daily["time"], daily.get("temperature_2m_max") or [])}
    if len(_cache) >= MAX_CACHE:
        _cache.clear()
    _cache[key] = out
    return out


def _place(db: Any, uid: str) -> dict[str, Any] | None:
    """The city from the Stars lens, only while that consent is given. Without it there is no place, so no air series."""
    if not consent.is_granted(db, uid, "stars_lens"):
        return None
    saved = doc_store.get(db, uid, stars_lens.KIND, stars_lens.KEY) or {}
    return stars_lens.city(str(saved.get("city_id"))) if saved.get("city_id") else None


def _symptom_days(db: Any, uid: str, days: int, off: int, words: tuple[str, ...]) -> dict[date, float | None]:
    """1 on a day with a logged symptom that has one of the words, 0 on a day with other symptoms only, absent on a day with none logged."""
    try:
        entries = list_domain(db, "symptoms", DOMAINS["symptoms"], uid, days)["entries"]
    except Exception:  # noqa: BLE001 - an unreadable symptom log is an absent series
        return {}
    flags: dict[date, bool] = {}
    for e in entries:
        d = W.local_date_of(e.get("date"), off)
        if not d:
            continue
        try:
            day = date.fromisoformat(d[:10])
        except ValueError:
            continue
        hit = any(w in str(e.get("symptom") or "").lower() for w in words)
        flags[day] = flags.get(day, False) or hit
    return {d: 1.0 if hit else 0.0 for d, hit in flags.items()}


def series(db: Any, uid: str, today: date, days: int, off: int) -> dict[str, dict[date, float | None]]:
    """Air, heat and the two symptom series for the association engine. Empty when there is no city or no reading."""
    out: dict[str, dict[date, float | None]] = {}
    place = _place(db, uid)
    if place:
        hour = datetime.now(timezone.utc).strftime("%Y-%m-%dT%H")
        readings = city_readings(place, hour)
        for name in ("pm25", "heat"):
            if name in readings:
                out[name] = {date.fromisoformat(d): v for d, v in readings[name].items() if d and v is not None and
                             date.fromisoformat(d) >= today - timedelta(days=days)}
    out["headache_day"] = _symptom_days(db, uid, days, off, ("headache", "migraine"))
    out["cough_day"] = _symptom_days(db, uid, days, off, ("cough",))
    return {k: v for k, v in out.items() if v}
