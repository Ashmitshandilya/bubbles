"""Phase A, the admin control room: the Insights counts (groups of 20 or more, no ids, no words), the nightly false-insight canary, the Insight lab, the
wording kill switch, Settings 2 (typed and bounded, previewed, audited, rolled back, percentage flags), the owner to-do and the alerts."""
from __future__ import annotations

import json
import re
from datetime import date, datetime, timedelta, timezone

import pytest

import admin_alerts
import admin_insights
import admin_lab
import admin_settings
import admin_todo
import admin_wording
import doc_store
import feature_flags
import inbox_rank as rank
import inspector
import inspector_canary
import inspector_personas as P
import notifications
import ops_telemetry
import prediction_ledger
from fake_db import FakeDB
from test_admin_overall import OpsDB  # noqa: F401  (a fake database with the range and upsert calls the readers use)
from test_admin_portal import ADMIN, admin_env, bearer  # noqa: F401  (fixture and helper)
from test_chat_http_flow import env  # noqa: F401

NEW_GETS = ("/admin/insights", "/admin/wording", "/admin/lab/personas", "/admin/todo", "/admin/alerts", "/admin/settings", "/admin/settings/history?key=link_gate_t")
NEW_POSTS = (("/admin/lab/run", {"persona": "noise_0.0_0"}), ("/admin/settings/preview", {"key": "inbox_items", "value": 2}),
             ("/admin/settings/rollback", {"key": "link_gate_t", "reason": "test"}))
UUID = re.compile(r"[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}", re.I)
TODAY = datetime.now(timezone.utc).date()


@pytest.fixture(autouse=True)
def clean(monkeypatch):
    monkeypatch.setenv("BUBBLES_DOC_SIGNING_KEY", "phase-a-test-key")
    admin_settings.reset_for_tests()
    admin_insights._cache.clear()
    admin_alerts.reset_for_tests()
    inspector_canary.reset_for_tests()
    ops_telemetry.reset_for_tests()
    yield
    admin_settings.reset_for_tests()
    for cache in ("sign_in", "consent"):
        pass


def uid_of(i: int) -> str:
    return f"00000000-0000-4000-8000-{i:012d}"


def crowd(db, people: int, *, off: int = 0) -> None:
    """``people`` synthetic accounts, each with a daily-look preferences document, three items in different states and a ledger. ``off`` of them switched the look off."""
    for i in range(people):
        uid = uid_of(i)
        day = TODAY.isoformat()
        prefs = {**rank.default_prefs(), "enabled": i >= off, "last_open": day, "pushes": [day] if i % 2 == 0 else [], "opens": [{"d": day, "m": 600}] if i % 4 == 0 else []}
        doc_store.put(db, uid, inspector.PREFS, "me", prefs)
        for n, (kind, ref, status) in enumerate((("insight", "link:sleep_hours->mood", "useful" if i % 3 else "fewer"), ("question", "gap:mood", "answered" if i % 2 else "later"),
                                                 ("care", "care:symptom:headache", "new"))):
            iid = inspector.item_id(day, ref)
            doc_store.put(db, uid, inspector.ITEM, iid, {"id": iid, "day": day, "ref": ref, "kind": kind, "area": "sleep" if kind == "insight" else "mind", "text": "private words",
                                                          "why": {}, "status": status})
        doc_store.put(db, uid, "prediction_ledger", "main", {"stats": {"sleep_hours->mood": {"hit": 5 if i % 5 else 1, "miss": 2}}, "entries": []})


# --- who can see it -------------------------------------------------------------------------------------------------------------------

def test_every_new_endpoint_is_behind_the_gate_and_a_non_admin_gets_the_unknown_path_404(admin_env):
    c, t = admin_env.client, admin_env.tokens
    unknown = c.get("/no-such-route-anywhere")
    refused = [c.get(p, headers=bearer(t.user)) for p in NEW_GETS] + [c.post(p, json=b, headers=bearer(t.user)) for p, b in NEW_POSTS]
    refused += [c.get(p) for p in NEW_GETS] + [c.get(p, headers=bearer(t.aal1)) for p in NEW_GETS]
    for res in refused:
        assert res.status_code == 404 and res.content == unknown.content


def test_the_admin_gets_every_new_endpoint(admin_env):
    c, h = admin_env.client, bearer(admin_env.tokens.admin)
    for p in NEW_GETS:
        assert c.get(p, headers=h).status_code == 200, p
    assert c.post("/admin/settings/preview", json={"key": "inbox_items", "value": 2}, headers=h).status_code == 200
    assert c.post("/admin/lab/run", json={"persona": "noise_0.0_0"}, headers=h).status_code == 200


# --- groups of 20, no ids, no words ----------------------------------------------------------------------------------------------------

def _walk(value):
    if isinstance(value, dict):
        for k, v in value.items():
            yield str(k)
            yield from _walk(v)
    elif isinstance(value, list):
        for v in value:
            yield from _walk(v)
    else:
        yield str(value)


def test_no_group_under_twenty_is_ever_shown_and_nothing_carries_an_id_or_a_word_of_a_person(admin_env):
    db = admin_env.db
    crowd(db, 19)   # one short of a group
    out = admin_insights.collect(db, fresh=True)
    assert all(c["suppressed"] for c in out["items"]["kinds"]) and all(c["suppressed"] for c in out["ledger"])
    assert out["items"]["people"] is None and out["prefs"]["opt_out"] is None and out["prefs"]["push"] is None
    assert "private words" not in json.dumps(out) and not UUID.search(json.dumps(out))
    for cell in out["items"]["kinds"] + out["ledger"]:
        assert set(cell) <= {"key", "label", "link", "suppressed"}, cell   # a suppressed cell has no numbers at all


def test_a_group_of_twenty_is_shown_with_an_interval_and_still_has_no_ids(admin_env):
    c, h = admin_env.client, bearer(admin_env.tokens.admin)
    crowd(admin_env.db, 60, off=6)
    body = c.get("/admin/insights?range=7d", headers=h)
    assert body.status_code == 200
    text = body.text
    assert not UUID.search(text) and "private words" not in text and "user_id" not in text
    data = body.json()
    insight = next(k for k in data["items"]["kinds"] if k["key"] == "insight")
    assert insight["people"] == 60 and not insight["suppressed"] and insight["reactions"] == 60
    lo, hi = insight["interval"]
    assert lo < insight["rate"] < hi   # a rate never comes bare
    assert data["prefs"]["opt_out"]["off"] == 6 and data["prefs"]["push"]["people"] == 30
    link = next(r for r in data["ledger"] if r["link"] == "sleep_hours->mood")
    assert link["people"] == 60 and link["earned_people"] >= 20
    assert min(c.get("people") or 99 for c in data["items"]["kinds"] + data["ledger"] if not c["suppressed"]) >= 20


def test_a_rate_waits_for_twenty_reactions():
    cell = admin_insights._cell("insight", "Insight", {uid_of(i) for i in range(25)}, {"useful": 10, "later": 5})
    assert cell["rate"] is None and cell["interval"] is None and cell["reactions"] == 15
    cell = admin_insights._cell("insight", "Insight", {uid_of(i) for i in range(25)}, {"useful": 15, "later": 5, "answered": 1})
    assert cell["rate"] == pytest.approx(16 / 21, abs=1e-3) and cell["interval"][0] < cell["rate"] < cell["interval"][1]
    lo, hi = admin_insights.wilson(8, 10)
    assert 0.49 < lo < 0.5 and 0.94 < hi < 0.96


def test_the_push_preview_is_a_count_and_waits_for_a_group():
    assert admin_insights.push_preview(1, None) is None
    weekly = {"people": 40, "by_count": {"1": 20, "2": 10, "3": 10}}   # 70 sent last week
    text = admin_insights.push_preview(1, weekly)
    assert "43% fewer" in text and "70 down to 40" in text
    assert admin_insights.push_preview(3, weekly).startswith("No change")


# --- settings 2 ------------------------------------------------------------------------------------------------------------------------

def put(c, h, key, value, reason="because"):
    return c.put("/admin/settings", json={"key": key, "value": value, "reason": reason}, headers=h)


def test_settings_bounds_are_enforced_on_the_server(admin_env):
    c, h = admin_env.client, bearer(admin_env.tokens.admin)
    refused = [("link_gate_t", 3.0), ("link_gate_t", 9.0), ("link_gate_t", "high"), ("inbox_items", 4), ("inbox_items", 0), ("inbox_items", True), ("inspector_batch", 5),
               ("inspector_batch", 5000), ("inbox_push_per_week", 4), ("quiet_hours_start", "25:00"), ("quiet_hours_start", 2300), ("maintenance_banner", "free text"),
               ("flag.inbox_for_you", 101), ("flag.inbox_for_you", -1), ("flag.no_such_flag", 5), ("cache_ttl.sign_in", 100000), ("cache_ttl.sign_in", 0),
               ("inspector_enabled", "yes"), ("push_daily_cap_default", 99), ("ALLOW_PAID_AI", True), ("kind_paused.care", True), ("wording_paused.care.symptom", True)]
    for key, value in refused:
        assert put(c, h, key, value).status_code == 422, (key, value)
    assert put(c, h, "link_gate_t", 4.5).json()["value"] == 4.5
    assert put(c, h, "inbox_items", 2).status_code == 200 and put(c, h, "quiet_hours_start", "22:30").status_code == 200
    assert put(c, h, "maintenance_banner", "slow").status_code == 200 and admin_settings.banner()["text"].endswith("Your logs are safe.")
    assert admin_settings.get("link_gate_t") == 4.5 and inspector.link_gate_t() == 4.5


def test_a_change_needs_a_reason_and_records_who_when_old_new_and_why(admin_env):
    c, h = admin_env.client, bearer(admin_env.tokens.admin)
    assert c.put("/admin/settings", json={"key": "inbox_items", "value": 2}, headers=h).status_code == 422
    assert c.put("/admin/settings", json={"key": "inbox_items", "value": 2, "reason": "x"}, headers=h).status_code == 422
    assert put(c, h, "inbox_items", 2, "too many for new people").status_code == 200
    (row,) = admin_settings.history("inbox_items")
    assert row["old"] == 3 and row["new"] == 2 and row["by"] == ADMIN and row["reason"] == "too many for new people" and row["at"]
    listed = {s["key"]: s for s in c.get("/admin/settings", headers=h).json()["settings"]}
    assert listed["inbox_items"]["changed"] and listed["inbox_items"]["updated_by"] == ADMIN and listed["inbox_items"]["group"] == "Intelligence"
    assert {s["group"] for s in listed.values()} <= set(admin_settings.GROUPS)
    assert not any(k.startswith("wording_paused.") for k in listed)   # those live in the Wording tab


def test_rollback_restores_the_old_value_and_says_so(admin_env):
    c, h = admin_env.client, bearer(admin_env.tokens.admin)
    assert c.post("/admin/settings/rollback", json={"key": "inbox_items", "reason": "nothing yet"}, headers=h).status_code == 409
    put(c, h, "inbox_items", 2)
    put(c, h, "inbox_items", 1)
    back = c.post("/admin/settings/rollback", json={"key": "inbox_items", "reason": "that was too few"}, headers=h)
    assert back.status_code == 200 and back.json()["value"] == 2 and back.json()["old"] == 1
    assert admin_settings.get("inbox_items") == 2
    changes = c.get("/admin/settings/history?key=inbox_items", headers=h).json()["changes"]
    assert changes[0]["rolled_back"] and changes[0]["reason"] == "that was too few"
    assert c.post("/admin/settings/rollback", json={"key": "nope", "reason": "test"}, headers=h).status_code == 422
    assert any(e["data"]["action"] == "setting_rolled_back" for e in ops_telemetry.recent(0, 500) if e["kind"] == "audit")


def test_cache_lifetimes_are_pinned_to_the_real_caches_and_change_them(admin_env):
    import chat_cache
    import consent
    import ttl_cache
    import main  # noqa: F401  (registers its caches)
    for name, (ttl, longest) in admin_settings.CACHE_TTL.items():
        cache = ttl_cache.get(name)
        assert cache is not None and cache.ttl_s == ttl and ttl <= longest, name
    c, h = admin_env.client, bearer(admin_env.tokens.admin)
    assert put(c, h, "cache_ttl.consent", 60).status_code == 200 and consent._cache.ttl_s == 60
    assert chat_cache._style.ttl_s == 120
    consent._cache.ttl_s = 300   # leave the process as it was


def test_the_settings_the_daily_look_reads_change_what_it_does(admin_env):
    c, h = admin_env.client, bearer(admin_env.tokens.admin)
    # items a day
    cands = [{"ref": f"baseline:sleep_hours:{i}", "kind": "insight", "area": "sleep", "value": 0.7, "confidence": 0.8} for i in range(5)]
    assert len(rank.select(rank.default_prefs(), cands, TODAY, limit=2)) == 2 and len(rank.select(rank.default_prefs(), cands, TODAY)) == 3
    assert len(rank.select(rank.default_prefs(), cands, TODAY, limit=99)) == 3   # at most three, whatever is asked
    # phone notifications a week
    prefs = {**rank.default_prefs(), "pushes": [(TODAY - timedelta(days=1)).isoformat()]}
    item = {"kind": "insight", "area": "sleep", "sensitive": False}
    assert rank.pick_push(prefs, [item], TODAY, 3) is item and rank.pick_push(prefs, [item], TODAY, 1) is None and rank.pick_push(prefs, [item], TODAY, 0) is None
    # quiet hours and the daily cap for people who have not chosen
    put(c, h, "quiet_hours_start", "21:30")
    put(c, h, "push_daily_cap_default", 2)
    d = notifications.default_settings()
    assert d["quiet_hours"]["start"] == "21:30" and d["daily_cap"] == 2
    saved = notifications.normalize_settings({"daily_cap": 4})
    assert saved["daily_cap"] == 4   # a person's own choice is never overridden


def test_a_stricter_link_gate_says_fewer_links_and_cannot_be_looser_than_shipped():
    people = [p for p in P.planted(7) if p["name"].startswith("sleep_mood_link")][:3]
    analysed = [P.analyse(p) for p in people]
    base = [any(c["ref"].startswith("link:") for c in P.run(p, analysed=a)[0]) for p, a in zip(people, analysed)]
    strict = [any(c["ref"].startswith("link:") for c in P.run(p, gate=50.0, analysed=a)[0]) for p, a in zip(people, analysed)]
    assert all(base) and not any(strict)
    admin_settings._values["link_gate_t"] = 1.0   # even a bad stored value cannot loosen the gate
    assert inspector.link_gate_t() == inspector.LINK_MIN_T == admin_settings.LINK_GATE_CURRENT


def test_the_off_switch_stops_new_looks_but_keeps_what_was_written(admin_env):
    db = admin_env.db
    crowd(db, 3)
    admin_settings._values["inspector_enabled"] = False
    out = inspector.run_batch(db, datetime.now(timezone.utc))
    assert out["off"] and out["inspected"] == 0
    shown = inspector.today(db, uid_of(1), 0, background=False)
    assert shown["enabled"] and shown["items"] == []   # no run document was written, and no new look started
    assert doc_store.list_docs(db, uid_of(1), inspector.ITEM, 20)   # what was already there is untouched


def test_the_batch_size_is_a_setting(admin_env, monkeypatch):
    seen = {}
    monkeypatch.setattr(inspector, "active_people", lambda db, now: seen.setdefault("called", True) and {})
    admin_settings._values["inspector_batch"] = 37
    assert inspector._setting("inspector_batch", 200) == 37
    inspector.run_batch(admin_env.db, datetime.now(timezone.utc))
    assert seen["called"]


# --- flags -----------------------------------------------------------------------------------------------------------------------------

def test_a_percentage_flag_is_stable_grows_by_adding_people_and_has_both_ends():
    people = [uid_of(i) for i in range(2000)]
    admin_settings._values["flag.inbox_push"] = 20
    twenty = {u for u in people if feature_flags.enabled("inbox_push", u)}
    assert 300 < len(twenty) < 500 and twenty == {u for u in people if feature_flags.enabled("inbox_push", u)}
    admin_settings._values["flag.inbox_push"] = 40
    assert twenty < {u for u in people if feature_flags.enabled("inbox_push", u)}
    admin_settings._values["flag.inbox_push"] = 0
    assert not any(feature_flags.enabled("inbox_push", u) for u in people)
    admin_settings._values["flag.inbox_push"] = 100
    assert all(feature_flags.enabled("inbox_push", u) for u in people)
    assert feature_flags.enabled("inbox_for_you", people[0])   # a flag nobody touched is on: what shipped stays shipped
    assert {f"flag.{n}" for n in feature_flags.FLAGS} <= set(admin_settings._spec())


def test_a_person_outside_the_rollout_gets_no_inbox_and_no_look(admin_env):
    db = admin_env.db
    crowd(db, 40)
    admin_settings._values["flag.inbox_for_you"] = 0
    assert inspector.today(db, uid_of(3), 0, background=False) == {"enabled": True, "items": []}
    out = inspector.run_batch(db, datetime.now(timezone.utc))
    assert out["inspected"] == 0 and out["skipped"] == 40


# --- wording ---------------------------------------------------------------------------------------------------------------------------

def test_every_ref_the_daily_look_can_make_has_a_wording_key():
    seen = set()
    for person in [*P.planted(7), *P.noise(3, 4)]:
        cands, _ = P.run(person)
        seen |= {admin_wording.key_of(c["ref"]) for c in cands}
    seen |= {admin_wording.key_of(c["ref"]) for c in inspector.follow_candidates([{"concept": "headache"}])}
    assert seen <= set(admin_wording.KEYS), seen - set(admin_wording.KEYS)
    for series in inspector.baselines.SERIES:
        assert all(f"baseline.{series}.{d}" in admin_wording.KEYS for d in ("low", "high"))
    for series in inspector.GAP_SERIES:
        assert f"gap.{series}" in admin_wording.KEYS


def test_a_paused_kind_or_wording_is_never_written_and_care_cannot_be_paused():
    person = next(p for p in P.planted(7) if p["name"] == "everything_0")
    cands, chosen = P.run(person, paused=True)
    refs = {c["ref"] for c in chosen}
    assert "care:symptom:dizzy spells" in refs and any(r.startswith("link:") for r in {c["ref"] for c in cands})
    admin_settings._values["wording_paused.link"] = True
    admin_settings._values["kind_paused.question"] = True
    cands, chosen = P.run(person, paused=True)
    assert not any(c["ref"].startswith("link:") or c["kind"] == "question" for c in cands)
    assert any(c["kind"] == "care" for c in chosen)
    admin_settings._values["kind_paused.care"] = True   # even a stored value cannot silence the safety net
    assert any(c["kind"] == "care" for c in P.run(person, paused=True)[1])
    assert admin_wording.KEYS["care.symptom"]["pausable"] is False


def test_the_wording_tab_lists_every_key_with_where_it_is_used(admin_env):
    c, h = admin_env.client, bearer(admin_env.tokens.admin)
    crowd(admin_env.db, 30)
    put(c, h, "wording_paused.link", True, "wording under review")
    body = c.get("/admin/wording", headers=h).json()
    assert {k["key"] for k in body["keys"]} == set(admin_wording.KEYS)
    link = next(k for k in body["keys"] if k["key"] == "link")
    assert link["paused"] and link["key_paused"] and link["where"] and link["usage"]["people"] == 30
    assert not next(k for k in body["keys"] if k["key"] == "care.symptom")["paused"]
    assert "care" not in {k["kind"] for k in body["kinds"]}
    assert not UUID.search(json.dumps(body))


# --- the canary ------------------------------------------------------------------------------------------------------------------------

def test_the_canary_looks_over_people_with_nothing_planted_and_records_two_numbers():
    got = inspector_canary.run(30, seed=1)
    assert got["people"] == 30 and 0 <= got["false"] <= 3
    ops_telemetry.record("inspector", event="canary", canary_people=got["people"], canary_false=got["false"])
    (event,) = [e for e in ops_telemetry.recent(0, 50) if e["kind"] == "inspector"]
    assert set(event["data"]) == {"event", "canary_people", "canary_false"}


def test_the_canary_runs_once_a_day_and_its_alert_is_a_rate_above_five_percent(monkeypatch):
    calls = []
    monkeypatch.setattr(inspector_canary, "run", lambda *a, **k: calls.append(k) or {"people": 200, "false": 14})
    now = datetime.now(timezone.utc)
    assert inspector_canary.maybe_run(now, wait=True) is True
    assert inspector_canary.maybe_run(now, wait=True) is False   # the same day
    inspector_canary.reset_for_tests()
    assert inspector_canary.maybe_run(now, wait=True) is False   # not after a restart either: tonight's result is already stored
    assert len(calls) == 1 and calls[0]["gate"] == inspector.link_gate_t()
    view = admin_insights.runs_view(now - timedelta(days=2))
    latest = view["canary"]["latest"]
    assert latest["people"] == 200 and latest["false"] == 14 and view["canary"]["alert"] is True
    assert latest["interval"][0] < 0.07 < latest["interval"][1]
    alerts = admin_alerts.evaluate(lambda: {"database": "ok"}, [], now)
    assert [a["id"] for a in alerts] == ["canary"] and alerts[0]["level"] == "warn"


def test_a_canary_that_fails_leaves_a_visible_error_not_a_crash(monkeypatch):
    monkeypatch.setattr(inspector_canary, "run", lambda *a, **k: 1 / 0)
    assert inspector_canary.maybe_run(wait=True) is True
    assert [e for e in ops_telemetry.recent(0, 50) if e["kind"] == "error" and e["data"]["component"] == "canary"]


def test_the_nightly_cron_starts_the_canary_and_checks_the_alerts(admin_env, monkeypatch):
    monkeypatch.setenv("BUBBLES_CRON_SECRET", "cron-secret")
    started = []
    monkeypatch.setattr(inspector_canary, "maybe_run", lambda *a, **k: started.append(1) or True)
    res = admin_env.client.post("/internal/inspect/run", headers={"X-Cron-Secret": "cron-secret"})
    assert res.status_code == 200 and started == [1]


def test_batches_are_charted_from_their_counts(admin_env):
    for failed in (0, 2):
        ops_telemetry.record("inspector", event="batch", people=50, inspected=40, skipped=8, failed=failed, over_budget=1, items=70, pushed=9, duration_ms=1500, tripped=0, partial=0)
    view = admin_insights.runs_view(datetime.now(timezone.utc) - timedelta(days=1))
    assert view["runs"]["count"] == 2 and view["runs"]["inspected"] == 80 and view["runs"]["failed"] == 2 and view["runs"]["pushed"] == 18
    assert view["runs"]["daily"][0]["inspected"] == 80 and view["runs"]["median_ms"] == 1500


# --- the lab ---------------------------------------------------------------------------------------------------------------------------

def test_the_lab_shows_what_bubbles_would_say_with_current_and_proposed_settings_and_changes_nothing(admin_env):
    c, h = admin_env.client, bearer(admin_env.tokens.admin)
    personas = c.get("/admin/lab/personas", headers=h).json()["personas"]
    assert {"sleep_mood_link", "sleep_drop", "symptom", "gap", "cycle_mood", "male_quit", "everything", "noise_0.0", "noise_0.3", "noise_0.6"} == {p["family"] for p in personas}
    persona = next(p for p in personas if p["family"] == "everything")
    before = dict(admin_settings._values)
    both = c.post("/admin/lab/run", json={"persona": persona["id"], "proposed": {"link_gate_t": 6.0, "inbox_items": 1}}, headers=h).json()
    assert both["persona"]["synthetic"] is True and not UUID.search(json.dumps(both))
    now, then = both["current"], both["proposed"]
    assert any(i["ref"] == "link:sleep_hours->mood" for i in now["chosen"]) and now["lede"]["kind"] == "pattern"
    assert len(then["chosen"]) == 1 and len(now["chosen"]) > 1 and then["chosen"][0]["kind"] == "care"   # one item a day instead of three, and the care item wins
    assert then["settings"]["link_gate_t"] == 6.0 and now["settings"]["link_gate_t"] == inspector.link_gate_t()
    assert sum(l["says_it"] for l in then["links"]) <= sum(l["says_it"] for l in now["links"]) and any(l["says_it"] for l in then["links"])   # a real link is strong enough to stay
    assert dict(admin_settings._values) == before and not [e for e in ops_telemetry.recent(0, 100) if e["kind"] == "audit"]   # read-only
    assert c.post("/admin/lab/run", json={"persona": "nobody"}, headers=h).status_code == 404
    for bad in ({"link_gate_t": 1.0}, {"ALLOW_PAID_AI": True}, {"inbox_items": 9}):
        assert c.post("/admin/lab/run", json={"persona": persona["id"], "proposed": bad}, headers=h).status_code == 422


def test_the_lab_can_show_a_paused_wording_side_by_side(admin_env):
    c, h = admin_env.client, bearer(admin_env.tokens.admin)
    persona = next(p for p in c.get("/admin/lab/personas", headers=h).json()["personas"] if p["family"] == "symptom")
    out = c.post("/admin/lab/run", json={"persona": persona["id"], "proposed": {"kind_paused.question": True}}, headers=h).json()
    assert out["proposed"]["settings"]["paused_kinds"] == ["question"] and out["current"]["settings"]["paused_kinds"] == []
    assert any(i["kind"] == "care" for i in out["proposed"]["chosen"])


def test_the_previews_say_what_a_setting_would_do(admin_env):
    c, h = admin_env.client, bearer(admin_env.tokens.admin)
    gate = c.post("/admin/settings/preview", json={"key": "link_gate_t", "value": 6.0}, headers=h).json()["text"]
    assert re.search(r"\d+ would still hear it \(now \d+\)", gate) and "with nothing planted" in gate
    items = c.post("/admin/settings/preview", json={"key": "inbox_items", "value": 1}, headers=h).json()["text"]
    assert re.search(r"from \d\.\d items to \d\.\d\.$", items)
    assert "fewer than 20" in c.post("/admin/settings/preview", json={"key": "inbox_push_per_week", "value": 1}, headers=h).json()["text"]
    assert c.post("/admin/settings/preview", json={"key": "alerts_push", "value": True}, headers=h).status_code == 422
    assert c.post("/admin/settings/preview", json={"key": "link_gate_t", "value": 1.0}, headers=h).status_code == 422


# --- to-do and alerts ------------------------------------------------------------------------------------------------------------------

def test_the_owner_todo_lists_names_and_times_never_values(admin_env, monkeypatch):
    monkeypatch.delenv("BUBBLES_CRON_SECRET", raising=False)
    monkeypatch.setenv("SUPABASE_SECRET_KEY", "a-very-secret-value")
    monkeypatch.setenv("GEMINI_API_KEY", "another-secret-value")
    admin_env.db.tables["bubbles_schema_migrations"] = [{"name": "20261016_bubbles_schema_migrations"}, {"name": "20261013_bubbles_ops"}]
    body = admin_env.client.get("/admin/todo", headers=bearer(admin_env.tokens.admin)).json()
    text = json.dumps(body)
    assert "a-very-secret-value" not in text and "another-secret-value" not in text and not UUID.search(text)
    open_ = {i["title"] for i in body["items"] if not i["ok"]}
    assert "20261208_bubbles_ops_inspector" in open_ and "BUBBLES_CRON_SECRET" in open_ and "20261013_bubbles_ops" not in open_
    assert body["open"] == len(open_) and all(i["how"] for i in body["items"] if not i["ok"])
    ok = {i["title"] for i in body["items"] if i["ok"]}
    assert "GEMINI_API_KEY" in ok and "SUPABASE_SECRET_KEY" in ok


def test_the_todo_reads_when_the_scheduled_jobs_last_reached_the_api(monkeypatch):
    monkeypatch.setenv("BUBBLES_CRON_SECRET", "x")
    ops_telemetry.record("api", method="GET", route="/health", status=200, latency_ms=5)
    ops_telemetry.record("api", method="POST", route="/internal/inspect/run", status=404, latency_ms=5)   # a wrong secret is not a run
    ops_telemetry.record("api", method="POST", route="/internal/inspect/run", status=200, latency_ms=5)
    ops_telemetry.record("inspector", event="batch", people=1, inspected=1)
    jobs = {i["title"]: i for i in admin_todo.build(FakeDB({}))["items"] if i["group"] == "Scheduled jobs"}
    assert jobs["The keep-awake job"]["ok"] and jobs["The nightly look"]["ok"] and not jobs["The phone reminder run"]["ok"]
    assert jobs["The nightly look has written a result"]["ok"]


def test_alerts_cover_the_database_providers_errors_and_the_inspector(monkeypatch):
    now = datetime.now(timezone.utc)
    chain = [{"provider": "Gemini", "paused": True}, {"provider": "Groq", "paused": True}]
    for _ in range(30):
        ops_telemetry.record("api", method="GET", route="/today", status=500, latency_ms=10)
    found = {a["id"]: a for a in admin_alerts.evaluate(lambda: {"database": "down"}, chain, now)}
    assert {"database", "providers_paused", "server_errors"} <= set(found) and found["database"]["level"] == "fail" and found["server_errors"]["level"] == "fail"
    assert list(found.values())[0]["level"] == "fail"   # failures first
    assert admin_alerts.evaluate(lambda: {"database": "ok"}, [{"provider": "Gemini", "paused": False}], now + timedelta(hours=1)) == []
    ops_telemetry.record("inspector", event="batch", people=40, inspected=30, failed=10, tripped=1, partial=1)
    assert "inspector_tripped" in {a["id"] for a in admin_alerts.evaluate(lambda: {}, [], datetime.now(timezone.utc))}


def test_an_alert_reaches_the_owners_phone_once_and_only_when_switched_on(admin_env, monkeypatch):
    monkeypatch.setenv("BUBBLES_ADMIN_USER_IDS", ADMIN)
    monkeypatch.setattr("push_fcm.allowed", lambda db, uid, settings: True)
    sent = []
    send = lambda db, uid, kind, title, body, **k: sent.append((uid, kind, title, body)) or {"sent": 1}   # noqa: E731
    alert = [{"id": "database", "level": "fail", "text": "The database is down.", "tab": "overview"}]
    assert admin_alerts.notify(admin_env.db, alert, send=send) == 0 and not sent   # the switch is off
    admin_alerts.reset_for_tests()
    admin_settings._values["alerts_push"] = True
    assert admin_alerts.notify(admin_env.db, alert, send=send) == 1
    assert admin_alerts.notify(admin_env.db, alert, send=send) == 0   # nothing new
    assert admin_alerts.notify(admin_env.db, [], send=send) == 0
    assert admin_alerts.notify(admin_env.db, alert, send=send) == 1   # it went away and came back
    assert sent[0] == (ADMIN, "system", "Bubbles", "Bubbles needs your attention.")
    assert notifications.is_generic(admin_alerts.PHONE_BODY) and notifications.sanitise("system", admin_alerts.PHONE_TITLE, admin_alerts.PHONE_BODY)[1] == admin_alerts.PHONE_BODY


def test_the_maintenance_notice_is_fixed_wording_on_today():
    assert admin_settings.banner() is None
    for key, text in admin_settings.BANNERS.items():
        assert "—" not in text   # no em-dashes in what people read
        if key:
            admin_settings._values["maintenance_banner"] = key
            assert admin_settings.banner() == {"id": key, "text": text}
    with pytest.raises(ValueError):
        admin_settings.update("maintenance_banner", "anything typed", actor=ADMIN, reason="test")
