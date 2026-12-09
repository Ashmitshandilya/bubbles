"""Air and weather context (Phase X): what leaves the server, what is read, and what is never invented."""
import random
from datetime import date, timedelta

import air_weather as AW
import association_insights as ai

CITY = {"id": "delhi", "name": "Delhi", "lat": 28.6139, "lon": 77.209}
UID = "user-secret-123"


def test_only_rounded_coordinates_and_fixed_parameters_leave_the_server(monkeypatch):
    sent = []

    def fake_get(url, params):
        sent.append((url, dict(params)))
        return None

    monkeypatch.setattr(AW, "_get", fake_get)
    AW.city_readings(CITY, "2026-12-09T03")
    assert sent, "both Open-Meteo calls are made"
    allowed = {"latitude", "longitude", "timezone", "past_days", "forecast_days", "hourly", "daily"}
    for url, params in sent:
        assert url.startswith("https://air-quality-api.open-meteo.com/") or url.startswith("https://api.open-meteo.com/")
        assert set(params) <= allowed
        assert params["latitude"] == 28.6 and params["longitude"] == 77.2   # rounded, never the exact point
        assert UID not in repr((url, params))


def test_readings_are_parsed_and_cached_per_city_per_hour(monkeypatch):
    calls = []

    def fake_get(url, params):
        calls.append(url)
        if "air-quality" in url:
            return {"hourly": {"time": ["2026-12-08T00:00", "2026-12-08T12:00", "2026-12-09T00:00"], "pm2_5": [40, 80, None]}}
        return {"daily": {"time": ["2026-12-08", "2026-12-09"], "temperature_2m_max": [31.24, 33]}}

    monkeypatch.setattr(AW, "_get", fake_get)
    AW._cache.clear()
    first = AW.city_readings(CITY, "2026-12-09T05")
    assert first["pm25"] == {"2026-12-08": 60.0} and first["heat"]["2026-12-08"] == 31.2
    AW.city_readings(CITY, "2026-12-09T05")
    assert len(calls) == 2, "same city and hour is served from the cache"


def test_no_stars_consent_means_no_air_series(monkeypatch):
    monkeypatch.setattr(AW.consent, "is_granted", lambda db, uid, purpose: False)
    monkeypatch.setattr(AW, "list_domain", lambda *a, **k: {"entries": []})
    out = AW.series(object(), UID, date(2026, 12, 9), 60, 330)
    assert "pm25" not in out and "heat" not in out


def test_symptom_days_are_yes_or_absent_never_zero_for_a_day_not_logged(monkeypatch):
    entries = [{"date": "2026-12-01T09:00:00+05:30", "symptom": "Headache"}, {"date": "2026-12-02T09:00:00+05:30", "symptom": "Cough"},
               {"date": "2026-12-03T09:00:00+05:30", "symptom": "Nausea"}]
    monkeypatch.setattr(AW, "list_domain", lambda *a, **k: {"entries": entries})
    heads = AW._symptom_days(object(), UID, 60, 330, ("headache", "migraine"))
    assert heads == {date(2026, 12, 1): 1.0, date(2026, 12, 2): 0.0, date(2026, 12, 3): 0.0}
    assert date(2026, 12, 4) not in heads


def test_air_and_headache_link_is_found_when_real_and_not_when_noise():
    rng = random.Random(7)
    days = [date(2026, 8, 1) + timedelta(days=i) for i in range(50)]
    pm = {d: 40 + 90 * rng.random() for d in days}
    real = {d: 1.0 if pm[d] > 90 else 0.0 for d in days}
    out = ai.analyze({"pm25": pm, "headache_day": real}, pairs=[p for p in ai.PAIRS if p[0] == "pm25"])
    assert out["insights"] and out["insights"][0]["id"] == "pm25->headache_day"

    # false links per comparison across noise personas (the spec's bar is under 5%)
    links = checks = 0
    for seed in range(30):
        r = random.Random(seed)
        series = {"pm25": {d: r.random() for d in days}, "headache_day": {d: float(r.random() < 0.3) for d in days},
                  "cough_day": {d: float(r.random() < 0.3) for d in days}, "heat": {d: r.random() for d in days},
                  "sleep_hours": {d: 5 + 3 * r.random() for d in days}}
        links += len(ai.analyze(series, pairs=[p for p in ai.PAIRS if p[0] in ("pm25", "heat")])["insights"])
        checks += 3
    assert links / checks < 0.05
