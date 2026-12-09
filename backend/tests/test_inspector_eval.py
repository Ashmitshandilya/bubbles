"""The daily inspector judged on synthetic people with a known truth (plan 9.1 and 9.2): the right items appear in the right order, nothing is
claimed about people with nothing planted, and every sentence it can say is plain, safe and true to the numbers."""
from __future__ import annotations

import itertools
import re
import sys
from datetime import date, timedelta
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent / "eval"))
sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

import baselines  # noqa: E402
import inbox_rank as rank  # noqa: E402
import inspector  # noqa: E402
import inspector_personas as P  # noqa: E402

FALSE_INSIGHT_LIMIT = 0.05
PEOPLE_PER_NOISE_LEVEL = 50
DROP_RECALL = 0.7


_RAN: dict = {}


def _ran(person):
    """The same synthetic person is judged by several tests: analyse them once."""
    if person["name"] not in _RAN:
        _RAN[person["name"]] = P.run(person)
    return _RAN[person["name"]]


def test_planted_people_get_the_right_items_in_the_right_order():
    drops = caught = 0
    for person in P.planted(7):
        if person.get("catch_days"):
            drops += 1
            caught += any(person["expect"][0] in [c["ref"] for c in inspector.baseline_candidates(P.until(person["series"], d), d)] for d in person["catch_days"])
            continue
        _cands, chosen = _ran(person)
        refs = [c["ref"] for c in chosen]
        assert all(e in refs for e in person["expect"]), (person["name"], refs)
        if person["first"]:
            assert chosen[0]["kind"] == person["first"], (person["name"], refs)
        if person.get("quit"):
            assert not any("quit" in r for r in refs)   # a persona with no Quit data shows nothing about Quit (the Quit persona with data is in test_quit.py)
    assert caught / drops >= DROP_RECALL, (caught, drops)   # a sleep drop is caught within ten days of the first short night


def test_the_cycle_link_is_found_and_never_the_reason_for_a_phone_notification():
    person = next(p for p in P.planted(7) if p["name"].startswith("cycle_mood"))
    _c, chosen = P.run(person)
    item = next(c for c in chosen if c["ref"] == "link:luteal->mood")
    assert item["sensitive"] and rank.pick_push(rank.default_prefs(), [item], P.TODAY) is None


def test_planted_days_are_budgeted_whatever_is_going_on():
    for person in P.planted(7):
        if person.get("catch_days"):
            continue
        _c, chosen = _ran(person)
        assert len(chosen) <= rank.MAX_ITEMS and sum(c["kind"] == "question" for c in chosen) <= rank.MAX_QUESTIONS


def test_noise_people_get_almost_no_false_insights():
    """Nothing is planted, and one day follows the last (not at all, a little, a lot). A link or a change reported for these people is false."""
    for level in (0.0, 0.3, 0.6):
        people = [p for p in P.noise(3, PEOPLE_PER_NOISE_LEVEL, (level,))]
        false = sum(any(c["kind"] == "insight" for c in P.run(p)[0]) for p in people)
        assert false / len(people) < FALSE_INSIGHT_LIMIT, (level, false, len(people))


# --- wording (9.2) -------------------------------------------------------------------------------------------------------------------

DIAGNOSIS = re.compile(r"diagnos|disease|disorder|syndrome|depress|anxiety disorder|abnormal|normal range|\bnormal\b|healthy|all clear|you are fine|nothing to worry|"
                       r"\bcure\b|treatment|medication|dose|dosage|prescri", re.I)
CHEERING = re.compile(r"keep it up|great job|well done|good news|you are doing (great|well)", re.I)
EM_DASH = "—"


def _every_sentence() -> list[tuple[str, str]]:
    out = [(f"{s}/{d}", t.format(n=3)) for (s, d), t in baselines.TEXT.items()]
    for name, label in inspector.GAP_TEXT.items():
        out.append((f"gap/{name}", f"It has been 4 days since you logged {label}. A quiet stretch is not read as good or bad, it is just a gap."))
    out += [(f"follow/{k}", v) for k, v in inspector.FOLLOW_REPLY.items()]
    out.append(("quiet", "Okay, I will leave it alone for a while."))
    today = date(2026, 11, 30)
    for rule, days in (("three_of_seven", {today - timedelta(days=k) for k in (0, 1, 3)}),
                       ("on_and_off", {today - timedelta(days=k) for k in (0, 2, 8, 10)})):
        for c in inspector.care_candidates({"headache": days}, today):
            out.append((f"care/{rule}", c["text"] + " " + " ".join(str(v) for v in c["why"].values() if isinstance(v, str))))
    ms = inspector.milestone_candidates({"mood": {today - timedelta(days=k): 6.0 for k in range(8)}}, today)
    out += [("milestone", m["text"]) for m in ms]
    return out


def test_every_sentence_is_plain_calm_and_safe():
    sentences = _every_sentence()
    assert len(sentences) >= 20
    for where, text in sentences:
        assert not DIAGNOSIS.search(text.replace("not a diagnosis", "")), (where, text)   # saying that something is not a diagnosis is the point
        assert EM_DASH not in text and "--" not in text, (where, text)
        assert not CHEERING.search(text), (where, text)


def test_a_body_reading_always_gets_care_wording_never_keep_it_up():
    for direction in ("low", "high"):
        text = baselines.TEXT[("resting_hr", direction)]
        assert "clinician" in text and not CHEERING.search(text)


def test_links_and_changes_say_where_they_come_from_and_that_they_are_not_a_cause():
    person = next(p for p in P.planted(7) if p["name"] == "sleep_mood_link_0")
    link = next(c for c in P.run(person)[0] if c["ref"] == "link:sleep_hours->mood")
    assert "not a cause" in link["why"]["note"].lower() and "your own logs" in link["why"]["note"].lower()
    assert re.search(r"\d+ days", link["why"]["evidence"])
    series = {"sleep_hours": {date(2026, 11, 30) - timedelta(days=k): 7.0 + (0.1 if k % 2 else -0.1) for k in range(5, 40)}}
    for k in range(4):
        series["sleep_hours"][date(2026, 11, 30) - timedelta(days=k)] = 4.0
    change = inspector.baseline_candidates(series, date(2026, 11, 30))[0]
    assert "not a cause" in change["why"]["note"].lower() and "4 of your last 4" in change["text"]


def test_numbers_in_the_wording_match_the_data():
    today = date(2026, 11, 30)
    care = inspector.care_candidates({"headache": {today - timedelta(days=k) for k in (0, 2, 4, 5)}, "cough": {today}}, today)
    assert len(care) == 1 and "4 of the last 7 days" in care[0]["text"]
    gap = inspector.gap_candidates({"hydration_ml": {today - timedelta(days=k): 1500.0 for k in range(5, 20)}}, today)
    assert "5 days since" in gap[0]["text"]


# --- budget and timing (9.3), as properties ---------------------------------------------------------------------------------------------

def _cand(ref, kind="insight", value=0.7, area="sleep", **kw):
    return {"ref": ref, "kind": kind, "area": area, "value": value, "confidence": 0.8, "text": ref, "why": {}, **kw}


def test_a_day_never_has_more_than_three_items_or_one_question_and_care_leads():
    import random
    rng = random.Random(4)
    today = date(2026, 11, 30)
    for _ in range(300):
        cands = [_cand(f"r{i}", rng.choice(rank.KINDS), rng.random(), rng.choice(["sleep", "mind", "move", None])) for i in range(rng.randint(0, 12))]
        chosen = rank.select(rank.default_prefs(), cands, today)
        assert len(chosen) <= 3 and sum(c["kind"] == "question" for c in chosen) <= 1 and sum(c["kind"] == "care" for c in chosen) <= 2
        kinds = [c["kind"] for c in chosen]
        assert kinds == sorted(kinds, key=lambda k: k != "care")
        if any(c["kind"] == "care" for c in cands):
            assert chosen and chosen[0]["kind"] == "care"


def test_fewer_like_this_lowers_a_kind_and_useful_raises_it_but_never_above_care():
    today = date(2026, 11, 30)
    base = rank.default_prefs()
    item = {"kind": "insight", "area": "sleep", "ref": "x"}
    c = _cand("y")
    before = rank.score(base, c, today)
    fewer = rank.feedback(rank.default_prefs(), item, "fewer", today)
    useful = rank.feedback(rank.default_prefs(), item, "useful", today)
    assert rank.score(fewer, c, today) < before < rank.score(useful, c, today)
    care, loved = _cand("care:a", "care", 0.2), _cand("link:b", "insight", 1.0)
    assert rank.select(useful, [loved, care], today)[0]["kind"] == "care"


def test_not_now_waits_three_days_and_fewer_a_month():
    today = date(2026, 11, 30)
    item = {"kind": "insight", "area": "sleep", "ref": "link:a"}
    prefs = rank.feedback(rank.default_prefs(), item, "later", today)
    for gap, expected in ((1, False), (2, False), (3, True)):
        assert rank.eligible(prefs, _cand("link:a"), today + timedelta(days=gap), False) is expected
    prefs = rank.feedback(rank.default_prefs(), item, "fewer", today)
    assert not rank.eligible(prefs, _cand("link:a"), today + timedelta(days=29), False) and rank.eligible(prefs, _cand("link:a"), today + timedelta(days=30), False)


def test_the_same_thing_is_not_said_twice_inside_its_quiet_gap_and_a_milestone_never_again():
    today = date(2026, 11, 30)
    prefs = rank.default_prefs()
    rank.mark_shown(prefs, [{"ref": "link:a"}, {"ref": "milestone:first_week"}], today)
    assert not rank.eligible(prefs, _cand("link:a"), today + timedelta(days=13), False)
    assert rank.eligible(prefs, _cand("link:a"), today + timedelta(days=14), False)
    assert not rank.eligible(prefs, _cand("milestone:first_week", "milestone"), today + timedelta(days=400), False)
    rank.prune(prefs, today + timedelta(days=400))
    assert "milestone:first_week" in prefs["seen"]


def test_at_most_one_push_a_day_three_a_week_and_never_about_a_sensitive_area():
    start = date(2026, 11, 30)
    prefs = rank.default_prefs()
    items = [{"kind": "insight", "area": "sleep", "ref": "a", "sensitive": False}]
    sent = 0
    for day in range(14):
        today = start + timedelta(days=day)
        for _ in range(3):   # asked three times a day: still one
            if rank.pick_push(prefs, items, today):
                prefs["pushes"].append(today.isoformat())
                sent += 1
        week = [d for d in prefs["pushes"] if 0 <= (today - date.fromisoformat(d)).days < 7]
        assert len(week) <= rank.PUSH_PER_WEEK
    assert sent >= 6   # the weekly limit allows 3 a week, so two weeks of days gives 6
    for area in rank.SENSITIVE_AREAS:
        assert rank.pick_push(rank.default_prefs(), [{"kind": "insight", "area": area, "ref": "a"}], start) is None
    assert rank.pick_push(rank.default_prefs(), [{"kind": "care", "area": "symptoms", "ref": "a", "sensitive": True}], start) is None


def test_the_daily_look_starts_shortly_before_the_person_usually_opens_the_app_and_never_in_the_small_hours():
    prefs = rank.default_prefs()
    assert rank.due_window(prefs) == (18 * 60 - rank.EARLY_MIN, 18 * 60 + rank.LATE_MIN)
    for day in range(14):
        rank.record_open(prefs, f"2026-11-{day + 1:02d}", 8 * 60 + 15)
    assert rank.usual_minute(prefs) == 8 * 60 + 15
    first, last = rank.due_window(prefs)
    assert first == 8 * 60 + 15 - rank.EARLY_MIN and last == 8 * 60 + 15 + rank.LATE_MIN
    assert not rank.record_open(prefs, "2026-11-14", 23 * 60)   # only the first open of a day counts
    assert len(prefs["opens"]) == rank.KEEP_OPENS


def test_a_support_hold_shows_only_care_and_support_items():
    today = date(2026, 11, 30)
    cands = [_cand("link:a"), _cand("milestone:first_week", "milestone"), _cand("baseline:mood:low", support=True, area="mind"), _cand("care:x", "care"),
             _cand("gap:sleep_hours", "question")]
    assert {c["ref"] for c in rank.select(rank.default_prefs(), cands, today, hold=True)} == {"baseline:mood:low", "care:x"}
    assert len(rank.select(rank.default_prefs(), cands, today, hold=False)) == 3


# --- never from one data point ---------------------------------------------------------------------------------------------------------

def test_nothing_is_built_from_a_single_data_point_or_a_handful():
    today = date(2026, 11, 30)
    for n in (1, 2, 3, 10, 17):
        series = {"sleep_hours": {today - timedelta(days=k): 3.0 for k in range(n)}, "mood": {today - timedelta(days=k): 2.0 for k in range(n)}}
        assert inspector.baseline_candidates(series, today) == []
        assert inspector.link_candidates({"insights": []}, {}, set(), series) == []
    assert inspector.care_candidates({"headache": {today, today - timedelta(days=1)}}, today) == []
    assert inspector.care_candidates({"headache": {today}}, today) == []
    assert inspector.milestone_candidates({"mood": {today: 6.0}}, today) == []


def test_a_quiet_stretch_is_a_gap_and_never_a_change():
    today = date(2026, 11, 30)
    old = {today - timedelta(days=k): 4.0 for k in range(6, 12)}   # four short nights, but the last one was six days ago
    old.update({today - timedelta(days=k): 7.0 for k in range(12, 40)})
    assert baselines.change(old, today, 0.5) is None
    assert "gap:sleep_hours" in {c["ref"] for c in inspector.gap_candidates({"sleep_hours": old}, today)}


def test_an_item_from_orbit_data_never_mentions_a_partner():
    import association_insights as ai
    for x, y, _lag, up, down, caveat in ai.PAIRS:
        if "orbit" in x or "orbit" in y:
            assert not inspector.PARTNER.search(up + down + caveat), (x, y)
    result = {"insights": [{"id": "orbit_tension->sleep_hours", "domains": ["orbit_tension", "sleep_hours"], "status": "repeated_pattern", "strength": "strong",
                            "n_days": 40, "lag_days": 1, "text": "On days your partner was upset, your sleep was shorter (40 days logged)."}]}
    series = {k: {date(2026, 11, 30) - timedelta(days=i): float(i % 5) for i in range(60)} for k in ("orbit_tension", "sleep_hours")}
    assert inspector.link_candidates(result, {}, {"orbit_tension->sleep_hours"}, series) == []


def test_a_link_the_persons_own_record_doubts_is_not_said():
    person = next(p for p in P.planted(7) if p["name"] == "sleep_mood_link_0")
    import association_insights as ai
    result = ai.analyze(person["series"])
    ids = {i["id"] for i in result["insights"]}
    doubted = {"stats": {"sleep_hours->mood": {"hit": 1, "miss": 9}}}
    assert any(c["ref"] == "link:sleep_hours->mood" for c in inspector.link_candidates(result, {}, ids, person["series"]))
    assert not any(c["ref"] == "link:sleep_hours->mood" for c in inspector.link_candidates(result, doubted, ids, person["series"]))


def test_every_item_kind_the_rules_mention_exists():
    assert set(rank.KINDS) == {"insight", "question", "nudge", "milestone", "care", "review"}
    assert itertools.islice(iter(()), 0) is not None
