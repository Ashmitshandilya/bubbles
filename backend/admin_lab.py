"""The Insight lab (plan, Phase A): pick a synthetic person and see exactly what Bubbles would say, with the settings in force and with proposed ones side by side.

Read-only and synthetic only: the people are ``inspector_personas`` (generated, with a known truth), nothing here reads a person's data or writes anything, and a
proposed value is never saved (saving is the Settings tab, with a reason). The same pure steps the real daily look runs (``inspector.candidates``,
``inbox_rank.select``, ``today_brief.pick``) produce the inbox items, the Today lede, the question and the links the person's logs hold, so the owner can check
wording and logic without anyone's data.

``preview_gate`` is the preview behind the link-gate setting ("this would say 3 of 14 real links fewer and 2 of 30 false ones fewer"): it analyses a small fixed
crowd once (the slow step), keeps that in memory, and answers any gate from it instantly.
"""
from __future__ import annotations

import re
import threading
from functools import cache
from typing import Any

import admin_settings
import admin_wording
import inbox_rank as rank
import inspector
import inspector_personas as P
import today_brief

FAMILY = re.compile(r"_\d+$")
PREVIEW_PLANTED = ("sleep_mood_link", "cycle_mood")   # the people whose real links must keep being said
PREVIEW_NOISE = 30
LABELS = {
    "sleep_mood_link": "Sleep and mood move together (a real link planted)",
    "sleep_drop": "Sleep drops for several days (a real change planted)",
    "symptom": "The same symptom on 4 of the last 7 days",
    "gap": "Stopped logging drinks 5 days ago",
    "cycle_mood": "Mood follows the cycle (a real link planted, sensitive)",
    "male_quit": "Nothing planted, Quit switched on (nothing about Quit may appear yet)",
    "everything": "Sleep link, a quiet stretch and a symptom, all at once",
    "noise_0.0": "Nothing planted, days independent",
    "noise_0.3": "Nothing planted, days follow each other a little",
    "noise_0.6": "Nothing planted, days follow each other a lot",
}
_analysed: dict[str, dict[str, Any]] = {}
_lock = threading.Lock()


@cache
def _crowd() -> dict[str, dict[str, Any]]:
    """The fixed synthetic crowd: the planted people of plan 9.1 and a few noise people. Generated once, never real."""
    return {p["name"]: p for p in [*P.planted(7), *P.noise(3, PREVIEW_NOISE)]}


def _family(name: str) -> str:
    return FAMILY.sub("", name) if not name.startswith("noise_") else "_".join(name.split("_")[:2])


def personas() -> list[dict[str, Any]]:
    """One person per kind of synthetic person (the first of its family), with what is planted in plain words."""
    seen: dict[str, dict[str, Any]] = {}
    for name, p in _crowd().items():
        fam = _family(name)
        if fam in seen:
            seen[fam]["people_like_this"] += 1
            continue
        seen[fam] = {"id": name, "family": fam, "label": LABELS.get(fam, fam.replace("_", " ")), "expects": list(p.get("expect") or []),
                     "people_like_this": 1, "sensitive": bool(p.get("sensitive"))}
    return list(seen.values())


def _analysis(name: str) -> dict[str, Any]:
    with _lock:
        got = _analysed.get(name)
    if got is None:
        people = _crowd()
        if name not in people:
            raise LookupError("persona")
        got = P.analyse(people[name])
        with _lock:
            _analysed[name] = got
    return got


def _link_rows(a: dict[str, Any], gate: float) -> list[dict[str, Any]]:
    out = []
    for ins in a["result"].get("insights", []):
        x, y = ins["domains"]
        holds = ins.get("status") == "repeated_pattern" and inspector.link_holds(a["series"], x, y, int(ins.get("lag_days", 0)), gate)
        out.append({"id": ins["id"], "text": str(ins["text"]).split(" (")[0].strip(), "strength": ins.get("strength"), "status": ins.get("status"), "says_it": holds})
    return sorted(out, key=lambda r: (not r["says_it"], str(r["id"])))


def _effective(overrides: dict[str, Any] | None) -> dict[str, Any]:
    """The settings the lab uses: the ones in force, then any proposed ones (validated like a real change, never saved)."""
    values = {"link_gate_t": inspector.link_gate_t(), "inbox_items": inspector._setting("inbox_items", rank.MAX_ITEMS),
              "paused_kinds": sorted(k for k in admin_wording.KINDS if admin_settings.get(f"kind_paused.{k}") is True),
              "paused_keys": sorted(k for k, r in admin_wording.KEYS.items() if r["pausable"] and admin_settings.get(f"wording_paused.{k}") is True)}
    for key, value in (overrides or {}).items():
        if key in ("link_gate_t", "inbox_items"):
            values[key] = admin_settings._validate(key, value)
        elif key.startswith("kind_paused.") or key.startswith("wording_paused."):
            name = key.split(".", 1)[1]
            group = "paused_kinds" if key.startswith("kind_paused.") else "paused_keys"
            admin_settings._validate(key, value)
            values[group] = sorted((set(values[group]) | {name}) if value else (set(values[group]) - {name}))
        else:
            raise ValueError("unknown_setting")
    return values


def _view(name: str, values: dict[str, Any]) -> dict[str, Any]:
    a = _analysis(name)
    person = _crowd()[name]
    cands, _unused = P.run(person, gate=values["link_gate_t"], analysed=a)
    cands = [c for c in cands if c["kind"] not in values["paused_kinds"] and admin_wording.key_of(c["ref"]) not in values["paused_keys"]]
    chosen = rank.select(rank.default_prefs(), cands, P.TODAY, limit=values["inbox_items"])
    link = next((r for r in _link_rows(a, values["link_gate_t"]) if r["says_it"]), None)
    lede = today_brief.pick(uid=name, day=P.TODAY.isoformat(), association=link["text"] if link else None)
    refs = {c["ref"] for c in chosen}

    def row(c: dict[str, Any]) -> dict[str, Any]:
        return {"ref": c["ref"], "key": admin_wording.key_of(c["ref"]), "kind": c["kind"], "area": c.get("area"), "text": c["text"], "why": c.get("why"),
                "options": [o["label"] for o in (c.get("ask") or {}).get("options", [])], "chosen": c["ref"] in refs}

    return {"settings": values, "lede": lede, "links": _link_rows(a, values["link_gate_t"]), "chosen": [row(c) for c in chosen],
            "also_considered": [row(c) for c in cands if c["ref"] not in refs], "question": next((row(c) for c in chosen if c["kind"] == "question"), None)}


def run(name: str, proposed: dict[str, Any] | None = None) -> dict[str, Any]:
    """{persona, current, proposed}. ``proposed`` is a few setting keys with new values; None gives the current view twice."""
    people = _crowd()
    if name not in people:
        raise LookupError("persona")
    p = people[name]
    current = _effective(None)
    return {"persona": {"id": name, "label": LABELS.get(_family(name), name), "expects": list(p.get("expect") or []), "day": P.TODAY.isoformat(),
                        "synthetic": True},
            "current": _view(name, current), "proposed": _view(name, _effective(proposed)) if proposed else None}


def preview_gate(value: float) -> str:
    """What a stricter link gate would do to a fixed synthetic crowd, in one sentence: real links lost and false ones removed."""
    gate_now = inspector.link_gate_t()
    people = _crowd()
    real = [n for n, p in people.items() if _family(n) in PREVIEW_PLANTED]
    noise = [n for n in people if n.startswith("noise_")]

    def says(names: list[str], gate: float, ref: str | None) -> int:
        total = 0
        for n in names:
            a = _analysis(n)
            total += any(r["says_it"] and (ref is None or ref in r["id"]) for r in _link_rows(a, gate))
        return total
    real_now, real_new = says(real, gate_now, None), says(real, value, None)
    false_now, false_new = says(noise, gate_now, None), says(noise, value, None)
    return (f"On {len(real)} synthetic people with a real link planted, {real_new} would still hear it (now {real_now}). "
            f"On {len(noise)} with nothing planted, {false_new} would hear a link (now {false_now}).")


def preview_items(value: int) -> str:
    """How many items a day the planted people would get with a lower limit (an average, in one sentence)."""
    names = [n for n, p in _crowd().items() if not n.startswith("noise_") and not p.get("catch_days")]
    def avg(limit: int) -> float:
        total = 0
        for n in names:
            _c, chosen = P.run(_crowd()[n], gate=inspector.link_gate_t(), limit=limit, analysed=_analysis(n))
            total += len(chosen)
        return total / len(names)
    now, then = avg(inspector._setting("inbox_items", rank.MAX_ITEMS)), avg(value)
    return f"On {len(names)} synthetic people with something planted, the average day would go from {now:.1f} items to {then:.1f}."


def clear_for_tests() -> None:
    with _lock:
        _analysed.clear()

