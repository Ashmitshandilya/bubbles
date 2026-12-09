"""App lock: unlock Bubbles on this device with its own fingerprint, face or PIN (WebAuthn, a platform authenticator that must check the person).

What the server knows: the public key of each device lock, as a signed ``webauthn_cred`` document (doc_store, no schema change). A public key
cannot sign anything, so a leaked row opens nothing. The server issues a one-time challenge, checks the signature the device made over it, and
counts wrong attempts. It never receives a fingerprint, a face or a PIN: those stay inside the phone or laptop.

This is a screen lock, not encryption. It keeps the next person who picks up an unlocked device out of the app. The sign-in session is not
changed by it, and the two-step sign-in check (``aal2``, admin) is not touched.

  * challenges live in memory for 5 minutes and are used once (a restart only means "try again"); they hold no health data
  * 5 wrong attempts in 10 minutes pause unlocking for the rest of that window; a right one clears the count
  * at most MAX_CREDENTIALS device locks per person
"""
from __future__ import annotations

import base64
import hashlib
import json
import os
import threading
import time
from datetime import datetime, timezone
from typing import Any
from urllib.parse import urlsplit

from fastapi import HTTPException
from webauthn import (
    generate_authentication_options,
    generate_registration_options,
    options_to_json,
    verify_authentication_response,
    verify_registration_response,
)
from webauthn.helpers import base64url_to_bytes, bytes_to_base64url
from webauthn.helpers.exceptions import InvalidAuthenticationResponse, InvalidRegistrationResponse, InvalidJSONStructure
from webauthn.helpers.structs import (
    AuthenticatorAttachment,
    AuthenticatorSelectionCriteria,
    PublicKeyCredentialDescriptor,
    ResidentKeyRequirement,
    UserVerificationRequirement,
)

import doc_store
from request_guard import origin_allowed

KIND = "webauthn_cred"
MAX_CREDENTIALS = 5
CHALLENGE_TTL_S = 300.0
MAX_WRONG = 5
WRONG_WINDOW_S = 600.0
NAME_MAX = 40
RP_NAME = "Bubbles"

_lock = threading.Lock()
_challenges: dict[tuple[str, str], tuple[bytes, float, str]] = {}   # (person, "register" | "unlock") -> (challenge, expires, rp_id)
_wrong: dict[str, list[float]] = {}                                  # person -> times of wrong attempts
_MAX_PENDING = 5000                                                  # a flood of options requests cannot grow memory without bound


def _error(status: int, message: str) -> HTTPException:
    """A plain refusal. The browser shows ``detail`` as it is and reads only the status: 404 no lock, 409 start again, 429 paused."""
    return HTTPException(status_code=status, detail=message)


def rp_id_for(origin: str) -> str:
    """The relying-party id: the site's own domain without ``www.`` (``BUBBLES_WEBAUTHN_RP_ID`` overrides it).

    A lock made at heybubbles.in also works on www.heybubbles.in. Changing this value later makes every device lock unusable, so it is set once.
    """
    forced = (os.getenv("BUBBLES_WEBAUTHN_RP_ID") or "").strip().lower()
    if forced:
        return forced
    host = (urlsplit(origin).hostname or "").lower()
    return host[4:] if host.startswith("www.") else host


def _context(origin: str | None) -> tuple[str, str]:
    """(origin, rp_id) for a request from the web app, or a plain refusal for anything else (the Android app has its own lock)."""
    if not origin or not origin_allowed(origin):
        raise _error(400, "The app lock is only available in Bubbles on the web.")
    return origin, rp_id_for(origin)


def _now() -> float:
    return time.monotonic()


def _store_challenge(uid: str, purpose: str, challenge: bytes, rp_id: str) -> None:
    now = _now()
    with _lock:
        for key in [k for k, v in _challenges.items() if v[1] <= now]:
            del _challenges[key]
        if len(_challenges) >= _MAX_PENDING:
            _challenges.pop(next(iter(_challenges)))
        _challenges[(uid, purpose)] = (challenge, now + CHALLENGE_TTL_S, rp_id)


def _take_challenge(uid: str, purpose: str, rp_id: str) -> bytes:
    """The pending challenge, removed so it can be used once. A missing, old or other-site challenge is the same plain "start again"."""
    with _lock:
        found = _challenges.pop((uid, purpose), None)
    if not found or found[1] <= _now() or found[2] != rp_id:
        raise _error(409, "That took too long. Please try again.")
    return found[0]


def _refuse_if_paused(uid: str) -> None:
    now = _now()
    with _lock:
        recent = _wrong[uid] = [t for t in _wrong.get(uid, []) if now - t < WRONG_WINDOW_S]
        if not recent:
            _wrong.pop(uid, None)
        paused = len(recent) >= MAX_WRONG
        wait = int(WRONG_WINDOW_S - (now - recent[0])) + 1 if paused else 0
    if paused:
        exc = _error(429, "Too many tries. Please wait a few minutes, or sign in again.")
        exc.headers = {"Retry-After": str(max(wait, 1))}
        raise exc


def _count_wrong(uid: str) -> None:
    with _lock:
        _wrong.setdefault(uid, []).append(_now())
        if len(_wrong) > _MAX_PENDING:
            _wrong.pop(next(iter(_wrong)))


def _clear_wrong(uid: str) -> None:
    with _lock:
        _wrong.pop(uid, None)


def reset_for_tests() -> None:
    with _lock:
        _challenges.clear()
        _wrong.clear()


def _key(cred_id: str) -> str:
    """The document key for a credential id: its hash, so a long or odd id never meets the key rules."""
    return hashlib.sha256(cred_id.encode("ascii", "ignore")).hexdigest()[:32]


def _user_handle(uid: str) -> bytes:
    return hashlib.sha256(f"bubbles-lock:{uid}".encode()).digest()


def _clean_name(raw: Any) -> str:
    text = " ".join(str(raw or "").split())[:NAME_MAX].strip()
    return text or "This device"


def _public(doc: dict) -> dict:
    p = doc.get("payload") or {}
    return {"id": p.get("cred_id"), "name": p.get("name") or "This device", "created_at": p.get("created_at"), "last_used": p.get("last_used")}


def credentials(db: Any, uid: str) -> list[dict]:
    """Every signed device lock of this person (unsigned and foreign rows are left out by doc_store)."""
    return [d for d in doc_store.list_docs(db, uid, KIND, limit=MAX_CREDENTIALS * 4) if (d.get("payload") or {}).get("cred_id")]


def listing(db: Any, uid: str) -> dict:
    return {"status": "success", "locks": [_public(d) for d in credentials(db, uid)], "max": MAX_CREDENTIALS}


def registration_options(db: Any, uid: str, origin: str | None) -> dict:
    origin, rp_id = _context(origin)
    existing = credentials(db, uid)
    if len(existing) >= MAX_CREDENTIALS:
        raise _error(409, "You already have the most device locks. Remove one first.")
    options = generate_registration_options(
        rp_id=rp_id,
        rp_name=RP_NAME,
        user_id=_user_handle(uid),
        user_name="Bubbles app lock",
        user_display_name="Bubbles app lock",
        authenticator_selection=AuthenticatorSelectionCriteria(
            authenticator_attachment=AuthenticatorAttachment.PLATFORM,
            resident_key=ResidentKeyRequirement.DISCOURAGED,
            user_verification=UserVerificationRequirement.REQUIRED,
        ),
        exclude_credentials=[PublicKeyCredentialDescriptor(id=base64url_to_bytes(d["payload"]["cred_id"])) for d in existing],
    )
    _store_challenge(uid, "register", options.challenge, rp_id)
    return {"status": "success", "options": json.loads(options_to_json(options))}


def register(db: Any, uid: str, origin: str | None, credential: dict, name: Any) -> dict:
    origin, rp_id = _context(origin)
    _refuse_if_paused(uid)
    challenge = _take_challenge(uid, "register", rp_id)
    try:
        verified = verify_registration_response(
            credential=credential,
            expected_challenge=challenge,
            expected_rp_id=rp_id,
            expected_origin=origin,
            require_user_verification=True,
        )
    except (InvalidRegistrationResponse, InvalidJSONStructure, ValueError, KeyError, TypeError):
        _count_wrong(uid)
        raise _error(400, "That device could not be set up. Please try again.")
    cred_id = bytes_to_base64url(verified.credential_id)
    if len(credentials(db, uid)) >= MAX_CREDENTIALS and not doc_store.get(db, uid, KIND, _key(cred_id)):
        raise _error(409, "You already have the most device locks. Remove one first.")
    now = datetime.now(timezone.utc).isoformat()
    doc_store.put(db, uid, KIND, _key(cred_id), {
        "cred_id": cred_id,
        "public_key": bytes_to_base64url(verified.credential_public_key),
        "sign_count": int(verified.sign_count),
        "name": _clean_name(name),
        "created_at": now,
        "last_used": None,
    })
    _clear_wrong(uid)
    return {"status": "success", "id": cred_id, "locks": [_public(d) for d in credentials(db, uid)]}


def unlock_options(db: Any, uid: str, origin: str | None) -> dict:
    origin, rp_id = _context(origin)
    _refuse_if_paused(uid)
    mine = credentials(db, uid)
    if not mine:
        raise _error(404, "No device lock is set up. Sign in again to continue.")
    options = generate_authentication_options(
        rp_id=rp_id,
        allow_credentials=[PublicKeyCredentialDescriptor(id=base64url_to_bytes(d["payload"]["cred_id"])) for d in mine],
        user_verification=UserVerificationRequirement.REQUIRED,
    )
    _store_challenge(uid, "unlock", options.challenge, rp_id)
    return {"status": "success", "options": json.loads(options_to_json(options))}


def unlock(db: Any, uid: str, origin: str | None, credential: dict) -> dict:
    origin, rp_id = _context(origin)
    _refuse_if_paused(uid)
    challenge = _take_challenge(uid, "unlock", rp_id)
    raw_id = credential.get("id") if isinstance(credential, dict) else None
    doc = doc_store.get_doc(db, uid, KIND, _key(raw_id)) if isinstance(raw_id, str) and raw_id else None
    if not doc:
        _count_wrong(uid)
        raise _error(400, "That did not unlock Bubbles. Please try again.")
    stored = doc["payload"]
    try:
        verified = verify_authentication_response(
            credential=credential,
            expected_challenge=challenge,
            expected_rp_id=rp_id,
            expected_origin=origin,
            credential_public_key=base64url_to_bytes(stored["public_key"]),
            credential_current_sign_count=int(stored.get("sign_count", 0)),
            require_user_verification=True,
        )
    except (InvalidAuthenticationResponse, InvalidJSONStructure, ValueError, KeyError, TypeError):
        _count_wrong(uid)
        raise _error(400, "That did not unlock Bubbles. Please try again.")
    doc_store.put(db, uid, KIND, _key(stored["cred_id"]), {**stored, "sign_count": int(verified.new_sign_count), "last_used": datetime.now(timezone.utc).isoformat()})
    _clear_wrong(uid)
    return {"status": "success", "unlocked": True}


def remove(db: Any, uid: str, cred_id: str) -> dict:
    removed = doc_store.delete(db, uid, KIND, _key(cred_id))
    return {"status": "success", "removed": removed, "locks": [_public(d) for d in credentials(db, uid)]}
