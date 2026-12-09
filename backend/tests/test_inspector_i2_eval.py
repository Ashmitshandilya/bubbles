"""Phase I2 judged the way the first phase was (plan 9.1 to 9.4): block permutation makes drifting series safer without losing real links, the new links
do not cry wolf on people with nothing planted and are found on people with something planted, every new sentence is plain and safe, and the day stays
inside its budget with the new kinds of item."""
from __future__ import annotations

import random
import re
import sys
from datetime import date, timedelta
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent / "eval"))
sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

import association_insights as ai  # noqa: E402
import correlation_core as cc  # noqa: E402
import experiments as X  # noqa: E402
import inbox_rank as rank  # noqa: E402
import inspector  # noqa: E402
import inspector_personas as P  # noqa: E402
import question_chooser as Q  # noqa: E402
import reviews  # noqa: E402
import routines  # noqa: E402

FALSE_INSIGHT_LIMIT = 0.05
NEW_SERIES = ("caffeine_drinks", "alcohol_drinks", "steps")


# --- block permutation (5.9) ---------------------------------------------------------------------------------------------------------------

def test_a_block_shuffle_keeps_runs_of_days_together_and_every_value():
    rng = random.Random(1)
    values = list(range(28))
    for _ in range(20):
        out = cc._block_shuffle(values, rng, 7)
        assert sorted(out) == values
        runs = sum(1 for a, b in zip(out, out[1:]) if b == a + 1 or (a == 27 and b == 0))
        assert runs >= 28 - 1 - 4 * 2           # four blocks: at most a few breaks (the rotation can split one more)


def test_wandering_series_are_detected_and_white_noise_is_not():
    rng = random.Random(8)
    walk = P._walk(rng, 0.7, 60)
    white = P._walk(rng, 0.0, 60)
    assert cc.wanders(walk, white) and not cc.wanders(white, [v + 1 for v in P._walk(rng, 0.0, 60)])
    assert cc.autocorr(walk) > 0.4 and abs(cc.autocorr(white)) < 0.3
    assert cc.autocorr([1.0, 2.0, 3.0]) == 0.0                                    # too few days to say anything


def test_unrelated_drifting_series_are_called_a_link_about_as_often_as_the_p_value_says():
    """Pairs of unrelated series whose days follow each other (phi 0.6): a plain shuffle calls about 15% of them p < 0.05, the block permutation about 5%."""
    rng = random.Random(106)
    plain = blocks = n = 0
    for _ in range(200):
        x, y = P._walk(rng, 0.6, 60), P._walk(rng, 0.6, 60)
        rho = cc.spearman(x, y)
        plain += cc.perm_p(x, y, rho) < 0.05
        blocks += cc.perm_p(x, y, rho, block=cc.BLOCK_DAYS if cc.wanders(x, y) else 0) < 0.05
        n += 1
    assert blocks / n <= 0.09 and blocks < plain, (plain / n, blocks / n)


def test_a_block_shuffle_is_always_taken_from_the_real_order():
    """Each shuffle starts from the real days, so the runs it keeps are the real runs (a shuffle of a shuffle would slowly break them)."""
    x = list(range(1, 29))
    y = list(range(1, 29))                                       # perfectly aligned: a block shuffle keeps blocks, so some shuffles score high
    rho = cc.spearman(x, y)
    assert cc.perm_p(x, y, rho, block=7) > cc.perm_p(x, y, rho)  # a plain shuffle almost never matches; blocks match more often (4 blocks, 24 orders, rotations)


def test_a_real_link_is_still_found_with_blocks():
    rng = random.Random(33)
    found = 0
    for _ in range(20):
        x = P._walk(rng, 0.5, 80)
        y = [0.9 * a + 0.4 * rng.gauss(0, 1) for a in x]
        f = cc.assess_pairs("x->y", list(zip(x, y)))
        found += bool(f.blocks and f.p is not None and f.p < 0.05)
    assert found >= 18


def test_the_block_permutation_does_not_raise_the_false_rate_for_people_with_nothing_planted(monkeypatch):
    """The same 40 noise people whose days follow each other strongly, once with single-day shuffles and once with blocks: the engine's own false
    'repeated pattern' rate must not rise (the inbox's stricter gate is what keeps false items under 5%, tested above and in the first phase)."""
    def rate(level: float) -> float:
        people = P.noise(11, 40, (level,))
        return sum(any(i["status"] == "repeated_pattern" for i in ai.analyze(p["series"])["insights"]) for p in people) / len(people)

    for level in (0.6,):
        with_blocks = rate(level)
        monkeypatch.setattr(cc, "BLOCK_ABOVE", 9)                               # never switches to blocks
        without = rate(level)
        monkeypatch.undo()
        assert with_blocks <= without + 1e-9, (level, with_blocks, without)


def test_noise_people_get_almost_no_false_insights_with_the_new_series_in():
    """Tea or coffee, alcohol and steps are in the logs of every noise person now: none of the four new links may create a false inbox item."""
    for level in (0.0, 0.3, 0.6):
        people = P.noise(5, 50, (level,))
        assert all(set(NEW_SERIES) <= set(p["series"]) for p in people)
        false = sum(any(c["kind"] == "insight" for c in P.run(p)[0]) for p in people)
        assert false / len(people) < FALSE_INSIGHT_LIMIT, (level, false, len(people))
        new_links = sum(any(c["kind"] == "insight" and any(n in c["ref"] for n in NEW_SERIES) for c in P.run(p)[0]) for p in people)
        assert new_links / len(people) < FALSE_INSIGHT_LIMIT, (level, new_links)


def test_the_inbox_stays_under_five_percent_false_without_the_block_permutation_too(monkeypatch):
    """Plan 9.1: 'with and without the block permutation'. With blocks switched off the inbox's own stricter gate still keeps false items under 5%."""
    monkeypatch.setattr(cc, "BLOCK_ABOVE", 9)
    for level in (0.3, 0.6):
        people = P.noise(5, 50, (level,))
        false = sum(any(c["kind"] == "insight" for c in P.run(p)[0]) for p in people)
        assert false / len(people) < FALSE_INSIGHT_LIMIT, (level, false, len(people))


# --- the new links are found on people who have them (9.1) -------------------------------------------------------------------------------------

def _person(rng, name: str, plant) -> dict:
    s = P._series(rng, 0.2)
    plant(s, rng)
    return {"name": name, "series": s, "symptoms": {}}


def _plant_steps_mood(s, rng):
    for d, steps in s["steps"].items():
        s["mood"][d] = round(max(1, min(10, 6.0 + 1.4 * (steps - 6000) / 2500 + rng.gauss(0, 0.6))), 2)


def _plant_caffeine_sleep(s, rng):
    for d, cups in list(s["caffeine_drinks"].items()):
        nxt = d + timedelta(days=1)
        if nxt in s["sleep_hours"]:
            s["sleep_hours"][nxt] = round(max(3, min(11, 7.0 - 0.6 * (cups - 2.0) + rng.gauss(0, 0.5))), 2)


def test_steps_and_mood_and_tea_or_coffee_and_sleep_are_found_when_they_are_there():
    rng = random.Random(1209)
    steps_found = caffeine_found = 0
    n = 10
    for i in range(n):
        steps_found += any(c["ref"] == "link:steps->mood" for c in P.run(_person(rng, f"steps_{i}", _plant_steps_mood))[1])
        caffeine_found += any(c["ref"] == "link:caffeine_drinks->sleep_hours" for c in P.run(_person(rng, f"tea_{i}", _plant_caffeine_sleep))[0])
    assert steps_found / n >= 0.7, steps_found
    assert caffeine_found / n >= 0.7, caffeine_found


def test_the_new_links_have_topics_and_wording_the_page_can_show():
    for x, y, *_ in ai.PAIRS:
        assert x in ai.TOPIC and y in ai.TOPIC, (x, y)
    for name in NEW_SERIES:
        assert name in inspector.AREA


# --- wording (9.2) -------------------------------------------------------------------------------------------------------------------------

DIAGNOSIS = re.compile(r"diagnos|disease|disorder|syndrome|depress|abnormal|\bnormal\b|healthy|all clear|you are fine|nothing to worry|\bcure\b|treatment|medication|dose|dosage|prescri|addict|alcoholic", re.I)
CHEERING = re.compile(r"keep it up|great job|well done|good news|you are doing (great|well)|streak|\bscore\b|\bgoal\b|\btarget\b", re.I)


def _sentences() -> list[tuple[str, str]]:
    out: list[tuple[str, str]] = []
    for x, y, _lag, up, down, caveat in ai.PAIRS[-4:]:
        out += [(f"link/{x}->{y}/up", up), (f"link/{x}->{y}/down", down), (f"link/{x}->{y}/caveat", caveat)]
    for cat_id, cat in X.CATALOGUE.items():
        out += [(f"test/{cat_id}/{k}", cat[k]) for k in ("title", "why", "how", "ask")]
    out += [("test/thin", X.THIN.format(need=3)), ("test/none", X.NO_DIFFERENCE), ("test/note", X.NOT_PROOF), ("review/note", reviews.NOTE_WEEK)]
    first, last = reviews.week_of(date(2026, 12, 7))
    series = {n: {first + timedelta(days=i): 6.0 for i in range(5)} for n in ("sleep_hours", "mood", "activity_minutes")}
    for rv in (reviews.build_week(series, date(2026, 12, 7), {"entries": [], "stats": {}}, [], {"cat": "wind_down", "outcome": "sleep_hours"}),
               reviews.build_month({n: {date(2026, 11, 1) + timedelta(days=i): 6.0 for i in range(12)} for n in ("sleep_hours", "mood")}, date(2026, 12, 2),
                                   {"entries": [], "stats": {}}, [])):
        out += [(f"review/{rv['kind']}/{p['id']}", p["text"]) for p in rv["parts"]]
    out += [("quiet-reminder", routines.question(k)["text"]) for k in routines.KINDS]
    out += [("shortcut", s["label"] + " " + s["detail"]) for s in (routines.repeat_drinks([{"day": "2026-12-08", "minute": 480, "type": "tea", "volume": 250},
                                                                                         {"day": "2026-12-08", "minute": 900, "type": "water", "volume": 300}], "2026-12-09", "2026-12-08"),) if s]
    out += [("chooser", Q.CONTEXT_REPLY), ("chooser/note", " ".join(o["label"] for o in Q.CONTEXT_OPTIONS))]
    return out


def test_every_new_sentence_is_plain_calm_and_safe():
    sentences = _sentences()
    assert len(sentences) >= 40
    for where, text in sentences:
        assert "—" not in text and "--" not in text, (where, text)
        assert not DIAGNOSIS.search(text.replace("not a diagnosis", "")), (where, text)
        assert not CHEERING.search(text), (where, text)


def test_no_new_sentence_is_a_verdict_or_a_cause():
    for where, text in _sentences():
        if where.startswith(("test/", "review/")) and "note" not in where:
            assert not re.search(r"\b(because|caused|causes|proves|prove|shows that)\b", text, re.I), (where, text)


# --- budget (9.3), with the new kinds of item --------------------------------------------------------------------------------------------------

def _cand(ref, kind="insight", value=0.7, area="sleep", **kw):
    return {"ref": ref, "kind": kind, "area": area, "value": value, "confidence": 0.8, "text": ref, "why": {}, **kw}


def test_a_day_with_tests_reviews_reminders_and_chooser_questions_stays_in_budget():
    rng = random.Random(12)
    today = date(2026, 12, 9)
    answerable = {"options": [{"id": "did", "label": "Yes"}]}
    for _ in range(300):
        pool = [_cand("exp:a:1", "nudge", 0.55, None, ask=answerable), _cand("experiment:propose:x", "nudge", 0.5, None, ask=answerable),
                _cand("review:week:1", "review", 0.7, None, ask={"options": [{"id": "open", "label": "Read it", "href": "/insights"}]}),
                _cand("reminder:water", "question", 0.5, "water", ask=answerable), _cand("test:a->b:1", "question", 0.8, "mind", ask=answerable),
                _cand("context:1", "question", 0.3, "mind", ask=answerable), _cand("care:x", "care", 0.5, "symptoms"), _cand("milestone:exp:1", "milestone", 0.8, None)]
        picked = [c for c in pool if rng.random() < 0.6]
        chosen = rank.select(rank.default_prefs(), picked, today)
        assert len(chosen) <= rank.MAX_ITEMS
        assert sum(rank.is_question(c) for c in chosen) <= rank.MAX_QUESTIONS and sum(c["kind"] == "care" for c in chosen) <= rank.MAX_CARE
        if any(c["kind"] == "care" for c in picked):
            assert chosen[0]["kind"] == "care"


def test_with_a_support_hold_the_new_kinds_do_not_get_through():
    today = date(2026, 12, 9)
    pool = [_cand("exp:a:1", "nudge", ask={"options": [{"id": "did", "label": "Yes"}]}), _cand("review:week:1", "review"), _cand("reminder:water", "question"),
            _cand("context:1", "question"), _cand("experiment:propose:x", "nudge"), _cand("care:x", "care")]
    assert [c["ref"] for c in rank.select(rank.default_prefs(), pool, today, hold=True)] == ["care:x"]


def test_a_sensitive_area_never_reaches_the_phone_and_alcohol_is_one():
    assert "alcohol" in rank.SENSITIVE_AREAS
    assert rank.pick_push(rank.default_prefs(), [{"kind": "insight", "area": "alcohol", "ref": "link:alcohol_drinks->mood", "sensitive": False}], date(2026, 12, 9)) is None
