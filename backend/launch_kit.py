"""The launch kit (renovation plan, Phase N): personal invite links, the Android waitlist and which evidence pages are open to search.

Rules this module keeps (each is pinned by tests/test_launch_kit.py):
  * An invite code is random and shown ONCE, to the person who made it. Only its SHA-256 is stored, so nobody (the owner included) can
    read a code back. A person has one live link at a time; making a new one stops the old one.
  * The page behind a link says "A friend invited you" and, only when the inviter chose it, their first name. Nothing else about them.
  * The inviter sees one number: how many people joined. A join is an HMAC of the new person's id (counts each person once, cannot
    name them) and the day. Nobody is tracked outside Bubbles: there is no pixel, no script and no third party.
  * The waitlist holds an email, the version of the consent text and the time. One email is sent when the app is live (by the owner,
    from the admin console), each row is deleted as soon as its email was sent, a person can remove their own address, and any row older
    than 18 months is deleted.
  * Every function returns quietly when the tables have not been created yet (the owner applies the migration).
"""
from __future__ import annotations

import hashlib
import hmac
import os
import re
import secrets
from datetime import date, datetime, timedelta, timezone
from typing import Any, Callable

from ttl_cache import TTLCache

INVITES, JOINS, WAITLIST, REVIEW = "bubbles_invites", "bubbles_invite_joins", "bubbles_android_waitlist", "bubbles_learn_review"
ALPHABET = "23456789abcdefghjkmnpqrstuvwxyz"   # no 0, 1, i, l or o: a code read aloud or typed from a screenshot stays unambiguous
CODE_LENGTH = 10                               # 31 ** 10 is about 2 ** 49: not guessable at the rate the public routes allow
_CODE = re.compile(rf"^[{ALPHABET}]{{{CODE_LENGTH}}}$")
WAITLIST_KEEP_DAYS = 548                       # 18 months
WAITLIST_BATCH = 200                           # one admin press sends at most this many, so a request never runs for minutes
WAITLIST_CAP = 50_000                          # the list stops growing here (a flood cannot fill the table)

# The words next to the checkbox. The page shows exactly this text and sends its version; the server refuses any other version.
# The same text sits in frontend/app/android/waitlist.fixture.json and a test on each side holds the two together.
CONSENT_VERSION = "2026-12a"
CONSENT_TEXT = ("Email me once, when the Bubbles app is on Google Play. Bubbles keeps this address only for that one email, "
                "then deletes it. You can remove it any time on this page.")

WAITLIST_SUBJECT = "Bubbles is on Google Play"
_cache = TTLCache("learn_review", ttl_s=60, max_entries=2)   # the list of reviewed page names only: no user data


def sha(value: str) -> str:
    return hashlib.sha256(value.encode("utf-8")).hexdigest()


def _secret() -> bytes:
    key = os.environ.get("BUBBLES_DOC_SIGNING_KEY") or os.environ.get("SUPABASE_SECRET_KEY")
    if not key:
        if os.environ.get("RENDER"):
            raise RuntimeError("No signing key is configured")
        key = "bubbles-dev-only-signing-key"
    return key.encode("utf-8")


def joiner_hash(uid: str) -> str:
    return hmac.new(_secret(), f"invite-join|{uid}".encode("utf-8"), hashlib.sha256).hexdigest()


def new_code() -> str:
    return "".join(secrets.choice(ALPHABET) for _ in range(CODE_LENGTH))


def normal_code(raw: str | None) -> str | None:
    """The code in its stored form (lower case, spaces and dashes removed), or None when it cannot be a code."""
    code = re.sub(r"[\s-]+", "", str(raw or "")).lower()
    return code if _CODE.match(code) else None


def first_name_of(display_name: str | None) -> str | None:
    """One first name, letters only (so nothing like a link or a number can ride along), or None."""
    token = (str(display_name or "").strip().split() or [""])[0]
    token = "".join(ch for ch in token if ch.isalpha() or ch in "'-")[:20].strip("'-")
    return token or None


def _rows(db: Any, table: str, **eq: Any) -> list[dict]:
    q = db.table(table).select("*")
    for col, val in eq.items():
        q = q.eq(col, val)
    return q.limit(1000).execute().data or []


def _live_invite(db: Any, uid: str) -> dict | None:
    rows = [r for r in _rows(db, INVITES, inviter_id=uid) if not r.get("revoked_at")]
    rows.sort(key=lambda r: str(r.get("created_at") or ""), reverse=True)
    return rows[0] if rows else None


def _count(db: Any, code_hash: str) -> int:
    return len(_rows(db, JOINS, code_hash=code_hash))


# ---------------------------------------------------------------- invite links

def my_invite(db: Any, uid: str) -> dict[str, Any]:
    """What the inviter sees: whether a link is live, whether it shows their first name and how many people joined (all their links added up)."""
    try:
        live = _live_invite(db, uid)
        joined = sum(_count(db, r["code_hash"]) for r in _rows(db, INVITES, inviter_id=uid))
    except Exception:  # noqa: BLE001 - the tables are not there yet
        return {"available": False, "active": False, "shows_name": False, "joined": 0}
    return {"available": True, "active": live is not None, "shows_name": bool(live and live.get("first_name")), "joined": joined}


def make_invite(db: Any, uid: str, show_name: bool, display_name: str | None) -> dict[str, Any]:
    """Stop the person's live link (if any) and make a new one. The code is returned here and never again."""
    for old in _rows(db, INVITES, inviter_id=uid):
        if not old.get("revoked_at"):
            db.table(INVITES).update({"revoked_at": datetime.now(timezone.utc).isoformat()}).eq("code_hash", old["code_hash"]).execute()
    code = new_code()
    db.table(INVITES).insert({"code_hash": sha(code), "inviter_id": uid, "first_name": first_name_of(display_name) if show_name else None}).execute()
    return {"code": code, **my_invite(db, uid)}


def set_show_name(db: Any, uid: str, show_name: bool, display_name: str | None) -> dict[str, Any]:
    live = _live_invite(db, uid)
    if live:
        db.table(INVITES).update({"first_name": first_name_of(display_name) if show_name else None}).eq("code_hash", live["code_hash"]).execute()
    return my_invite(db, uid)


def stop_invite(db: Any, uid: str) -> dict[str, Any]:
    live = _live_invite(db, uid)
    if live:
        db.table(INVITES).update({"revoked_at": datetime.now(timezone.utc).isoformat()}).eq("code_hash", live["code_hash"]).execute()
    return my_invite(db, uid)


def look_up(db: Any, raw_code: str | None) -> dict[str, Any]:
    """The public answer for a link: valid or not, and the inviter's first name only when they chose to show it. An unknown, stopped or
    badly formed code all give the same answer."""
    code = normal_code(raw_code)
    none = {"valid": False, "name": None}
    if not code:
        return none
    try:
        rows = _rows(db, INVITES, code_hash=sha(code))
    except Exception:  # noqa: BLE001
        return none
    if not rows or rows[0].get("revoked_at"):
        return none
    return {"valid": True, "name": rows[0].get("first_name") or None}


def redeem(db: Any, uid: str, raw_code: str | None) -> dict[str, bool]:
    """Count the signed-in person once toward a link. Their own link, a stopped or unknown link and a second try all count nothing.
    Always answers the same shape, so it tells a caller nothing about who owns a code."""
    code = normal_code(raw_code)
    if not code:
        return {"counted": False}
    try:
        rows = _rows(db, INVITES, code_hash=sha(code))
        if not rows or rows[0].get("revoked_at") or str(rows[0].get("inviter_id")) == str(uid):
            return {"counted": False}
        who = joiner_hash(uid)
        if _rows(db, JOINS, joiner_hash=who):
            return {"counted": False}
        db.table(JOINS).insert({"joiner_hash": who, "code_hash": rows[0]["code_hash"], "joined_on": date.today().isoformat()}).execute()
        return {"counted": True}
    except Exception:  # noqa: BLE001 - never block sign-in for a counter
        return {"counted": False}


def forget_person(db: Any, uid: str) -> None:
    """Part of "Delete my data": the person's links and everything counted on them, and the one count that was theirs."""
    try:
        for row in _rows(db, INVITES, inviter_id=uid):
            db.table(JOINS).delete().eq("code_hash", row["code_hash"]).execute()
        db.table(INVITES).delete().eq("inviter_id", uid).execute()
        db.table(JOINS).delete().eq("joiner_hash", joiner_hash(uid)).execute()
    except Exception:  # noqa: BLE001 - the tables are not there yet
        pass


# ---------------------------------------------------------------- Android waitlist

_EMAIL = re.compile(r"^[A-Za-z0-9.!#$%&'*+/=?^_`{|}~-]{1,64}@[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?(?:\.[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?)+$")


def clean_email(raw: str | None) -> str | None:
    email = str(raw or "").strip().lower()
    return email if len(email) <= 254 and _EMAIL.match(email) and ".." not in email else None


def join_waitlist(db: Any, email: str, consent_version: str) -> dict[str, Any]:
    """Add an address. The same answer comes back for a new address and for one already on the list, so the form cannot be used to
    find out who is on it. Raises ValueError for an address that is not an email or a consent version that is not the current one."""
    address = clean_email(email)
    if address is None:
        raise ValueError("email")
    if consent_version != CONSENT_VERSION:
        raise ValueError("consent")
    try:
        purge_old(db)
        key = sha(address)
        if not _rows(db, WAITLIST, email_hash=key) and len(db.table(WAITLIST).select("email_hash").limit(WAITLIST_CAP).execute().data or []) < WAITLIST_CAP:
            db.table(WAITLIST).insert({"email_hash": key, "email": address, "consent_version": consent_version}).execute()
    except Exception:  # noqa: BLE001 - the table is not there yet: the page still says what it can
        return {"status": "success", "saved": False}
    return {"status": "success", "saved": True}


def leave_waitlist(db: Any, email: str) -> dict[str, Any]:
    address = clean_email(email)
    if address is None:
        raise ValueError("email")
    try:
        db.table(WAITLIST).delete().eq("email_hash", sha(address)).execute()
    except Exception:  # noqa: BLE001
        pass
    return {"status": "success"}


def purge_old(db: Any, now: datetime | None = None) -> None:
    cutoff = ((now or datetime.now(timezone.utc)) - timedelta(days=WAITLIST_KEEP_DAYS)).isoformat()
    db.table(WAITLIST).delete().lt("created_at", cutoff).execute()


def waitlist_count(db: Any) -> int | None:
    try:
        return len(db.table(WAITLIST).select("email_hash").limit(WAITLIST_CAP).execute().data or [])
    except Exception:  # noqa: BLE001
        return None


def waitlist_body(play_url: str) -> str:
    return ("Hello,\n\nThe Bubbles app is now on Google Play:\n" + play_url + "\n\n"
            "You asked us to tell you once, so this is the only email. We have now deleted your address from our list.\n\n"
            "Bubbles is a wellness companion. It does not diagnose and it does not replace a doctor.\n")


def send_waitlist(db: Any, play_url: str, send: Callable[[str, str, str], bool]) -> dict[str, Any]:
    """Send the one email to up to WAITLIST_BATCH addresses and delete each row once its email went. A failed send keeps the row, so the
    owner can press again. ``play_url`` must be the https address of the Play Store page."""
    if not re.match(r"^https://play\.google\.com/store/apps/details\?id=[A-Za-z0-9._]+(&[A-Za-z0-9_=%.-]+)*$", play_url or ""):
        raise ValueError("play_url")
    rows = db.table(WAITLIST).select("email_hash,email").order("created_at").limit(WAITLIST_BATCH).execute().data or []
    sent = failed = 0
    for row in rows:
        if send(row["email"], WAITLIST_SUBJECT, waitlist_body(play_url)):
            db.table(WAITLIST).delete().eq("email_hash", row["email_hash"]).execute()
            sent += 1
        else:
            failed += 1
    return {"sent": sent, "failed": failed, "left": waitlist_count(db)}


# ---------------------------------------------------------------- evidence pages (/learn)

def reviewed_slugs(db: Any) -> list[str]:
    """The /learn pages the owner has marked reviewed (only these may be indexed). Empty when the table is missing."""
    def load() -> list[str]:
        try:
            rows = db.table(REVIEW).select("slug,reviewed").eq("reviewed", True).limit(200).execute().data or []
        except Exception:  # noqa: BLE001
            return []
        return sorted(str(r["slug"]) for r in rows)
    return _cache.get_or_compute("all", load)


def mark_reviewed(db: Any, slug: str, reviewed: bool, known: tuple[str, ...]) -> list[str]:
    if slug not in known:
        raise ValueError("slug")
    stamp = datetime.now(timezone.utc).isoformat() if reviewed else None
    if _rows(db, REVIEW, slug=slug):
        db.table(REVIEW).update({"reviewed": reviewed, "reviewed_at": stamp}).eq("slug", slug).execute()
    else:
        db.table(REVIEW).insert({"slug": slug, "reviewed": reviewed, "reviewed_at": stamp}).execute()
    _cache.clear()
    return reviewed_slugs(db)
