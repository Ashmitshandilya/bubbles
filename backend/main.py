import asyncio
import contextvars
import copy
import hashlib
import json
import os
import re
import threading
import time

import env_compat  # noqa: F401  (loads .env and maps legacy COCO_* names to BUBBLES_*; must run before config is read)
from concurrent.futures import ThreadPoolExecutor
from dataclasses import dataclass, field
from datetime import datetime, timedelta, timezone
from time import perf_counter
from uuid import UUID
from typing import Any, Literal

from fastapi import BackgroundTasks, FastAPI, HTTPException, Header, Query
from starlette.concurrency import run_in_threadpool
import anyio.to_thread
from fastapi.middleware.cors import CORSMiddleware
from fastapi.middleware.gzip import GZipMiddleware
from wellness_common import REQUEST_TZ, parse_tz_header, request_tz
from fastapi.responses import JSONResponse, StreamingResponse
from pydantic import BaseModel, Field
from auth_errors import (
    unauthorized_response,
    invalid_auth_header_response,
    missing_auth_header_response,
    invalid_token_response,
)
from auth_assurance import requires_second_step, token_aal, token_exp
from ttl_cache import TTLCache
from admin_api import build_admin_router
import admin_settings
import ops_telemetry
import ai_provider
import reply_stream
import rich_blocks
from request_guard import LOOPBACK_ORIGIN, BodyLimitMiddleware, admin_ids, frontend_origins, install_access_log_redaction
from supabase_client import supabase
from bubbles_ai import SYSTEM_INSTRUCTION, ask_bubbles, is_degraded
from rag import hybrid_search, build_evidence_context
from evidence_package import build_package, package_audit, plan_task
from health_logs import build_router as build_health_logs_router
from fitness_api import build_router as build_fitness_router
from data_rights import build_router as build_data_rights_router
from wellness_api import build_router as build_wellness_router
from insights_api import build_router as build_insights_router
from push_api import build_router as build_push_router
from chat_feedback import build_router as build_chat_feedback_router
from understanding_api import build_router as build_understanding_router
from prediction_api import build_router as build_prediction_router
from why_api import build_router as build_why_router
from wrapped import build_router as build_wrapped_router
from year_goals import build_router as build_year_goals_router
from habits import build_router as build_habits_router
from day_line import build_router as build_day_line_router
from year_plan import build_router as build_year_plan_router
from app_lock_api import build_router as build_app_lock_router
from calm_api import build_router as build_calm_router
from inbox_api import build_router as build_inbox_router, build_cron_router as build_inspect_cron_router
from loop_api import build_router as build_loop_router
from body_clock_api import build_router as build_body_clock_router
from launch_api import build_router as build_launch_router
from family_api import build_router as build_family_router
from quit_api import build_router as build_quit_router
from orbit import build_router as build_orbit_router
from thread_api import build_router as build_thread_router
import doc_store
import brain
import association_loader   # module-level on purpose: _context_stage uses it on every branch (a function-local import made it unbound when skipped)
import brain_facts
import follow_up
import brain_stats
import chat_answers
import event_autosave
import query_expand
import name_privacy
import open_threads
import talk_plan
import thread_note
import person_model
from consent_api import build_router as build_consent_router
import chat_cache
from chat_concurrency import settled, submit, submit_io
import chat_concurrency
from chat_counts import message_counts
from schema_status import build_router as build_schema_router
from lab_catalog import build_router as build_lab_catalog_router
from onboarding_api import build_router as build_onboarding_router
from consent import chat_prompt, has_ai_consent, persist_chat_events
from mind_chat import loneliness_no_consent_reply, mind_support_block
import safe_harbor
import scope_guard
import chat_limits
from import_api import build_router as build_import_router
from cycle_api import build_router as build_cycle_router
from partner_sharing import build_router as build_partner_router
from organ_map_api import build_router as build_organ_map_router
from deficiency_api import build_router as build_deficiency_router
from community_api import build_router as build_community_router
import deficiency_api
from context_engine import build_user_context, format_user_context
from safety_engine import assess_safety, safety_instruction, urgent_fallback_response
from chat_pipeline import (
    overlay_event_status,
    RateLimiter, ai_failed_reply, analyze_turn, local_reply, build_rule_events, conversation_block, deterministic_reply,
    evidence_query, find_stored_reply, first_name, load_history, persist_events, reconcile_ai_events, reply_kind,
    safety_payload, semantic_trace, shown_evidence, state_block, stored_metadata,
    RECENT, fit_blocks, is_hinglish, orbit_blocks, orbit_cards, suggestions_for,
)
from conversation_correction import apply_correction, contradiction_note
from health_semantics import display_name
from event_dates import user_today
from event_filters import event_moment
from health_event_confirm import build_router as build_confirm_router
from client_telemetry import build_router as build_client_telemetry_router
from db_access import database_permission_response, is_permission_denied, probe_database, register_db_error_handlers
from weekly_insights import build_weekly_insights, to_response_shape as weekly_insights_response_shape
from pattern_engine import analyze as analyze_patterns
from health_state_engine import build_health_state
from learning_engine import build_learning_snapshot
from companion_engine import build_daily_companion
from longitudinal_health_analysis import analyze as analyze_longitudinal
from medical_records_intelligence import summarize as summarize_medical_records, extract_questions as medical_questions
from doctor_timeline import prepare_visit
from privacy_security import security_headers
from organ_intelligence import build_body_system_intelligence
from memory_manager import extract_explicit_personal_facts, persist_explicit_facts, memory_diagnostics
from response_formatter import normalize_response, response_style_instruction, repair_text
from response_quality import lint, scrub_doses, strip_attribution
from state_normalizer import normalize_health_state
from metric_names import plain_metric
from living_signal_engine import build_living_signal_map
from state_normalizer import normalize_living_signal_map
from schemas import (
    WeeklyInsightsData,
    WeeklyInsightsResponse,
    HealthStateData,
    CompanionData,
    DailyCompanionResponse,
    HealthCheckResponse,
    IntelligenceBriefData,
    IntelligenceBriefResponse,
    LivingSignalMapData,
    LivingSignalMapResponse,
)

# The interactive API docs and the machine-readable schema list every route and field: useful while developing, a map for attackers once live.
# On Render (and anywhere BUBBLES_ENABLE_DOCS is not "1") they are switched off.
if os.getenv("RENDER") and not os.getenv("BUBBLES_DOC_SIGNING_KEY"):
    # Signed documents (partner links, plans, settings) fall back to the database service key. Rotating that key would then invalidate all of
    # them at once, so set BUBBLES_DOC_SIGNING_KEY (to the value the service key has TODAY) before rotating anything. See DEPLOY.md.
    import logging as _logging
    _logging.getLogger("bubbles.startup").warning("BUBBLES_DOC_SIGNING_KEY is not set: signed documents use the service key as their signing key.")
install_access_log_redaction()  # share tokens and search terms never reach the server log
_DOCS_ON = os.getenv("BUBBLES_ENABLE_DOCS") == "1" or not os.getenv("RENDER")
app = FastAPI(
    title="Bubbles API",
    docs_url="/docs" if _DOCS_ON else None,
    redoc_url="/redoc" if _DOCS_ON else None,
    openapi_url="/openapi.json" if _DOCS_ON else None,
)
register_db_error_handlers(app)


@app.middleware("http")
async def bubbles_security_headers(request, call_next):
    # This is the innermost middleware. An exception that escapes it is turned into a 500 by Starlette's
    # outermost layer, which sits OUTSIDE CORS: the response then has no CORS headers and the browser reports
    # a network failure ("can't connect to the backend") although the server answered. Catching here keeps the
    # error readable, so the app can tell "server problem" from "server not running".
    tz_token = REQUEST_TZ.set(parse_tz_header(request.headers.get("x-tz-offset-minutes")))
    request_id, *ops_tokens = ops_telemetry.begin_request()   # one id per request: ties AI attempts and log lines together
    started = perf_counter()
    global _in_flight
    blocked = _guard_request(request)
    if blocked is not None and blocked.status_code == 429 and request.url.path in _CHAT_PATHS and await _urgent_body(request):
        blocked = None   # an address limit never holds back a message that triage or Safe Harbor flags
    if blocked is None and _in_flight >= MAX_IN_FLIGHT and request.method != "OPTIONS" and request.url.path not in _ALWAYS_SERVED:
        blocked = JSONResponse(status_code=429, content=_BUSY, headers={"Retry-After": "5"})
    if blocked is None and _is_admin_path(request.url.path):
        blocked = await run_in_threadpool(_admin_gate, request)   # before routing, so a non-admin learns nothing (see _admin_gate)
    _in_flight += 1   # only ever touched on the event loop, so a plain count is enough
    try:
        response = blocked if blocked is not None else await call_next(request)
    except Exception as error:  # noqa: BLE001
        from logging_util import logger
        # lets a user-reported "something went wrong" be tied to one log line (no health text is logged)
        logger.error(component="API", operation="unhandled_exception", error=error,
                     context={"path": request.url.path, "method": request.method, "error_class": type(error).__name__, "request_id": request_id}, fallback_action="returning_json_500")
        if is_permission_denied(error):  # a permission error wrapped in some other exception type
            response = database_permission_response(error)
        else:
            response = JSONResponse(status_code=500, content={"detail": "Something went wrong on Bubbles' side. Please try again.", "code": "server_error", "request_id": request_id},
                                    headers={"X-Request-Id": request_id})
    finally:
        _in_flight -= 1
    REQUEST_TZ.reset(tz_token)
    try:
        _record_api_event(request, response, started)
    except Exception:  # noqa: BLE001 - telemetry never changes the answer
        pass
    finally:
        ops_telemetry.end_request(tuple(ops_tokens))
    if response.status_code == 401 and request.headers.get("authorization") and edge_client_ip(request) and not _has_expired(request):
        _auth_fail_limiter.record("ip:" + edge_client_ip(request))
    for key, value in security_headers().items():
        response.headers[key] = value
    response.headers["X-Request-Id"] = request_id
    return response


# --------------------------------------------------
# ADMIN GATE AND REQUEST TELEMETRY
# --------------------------------------------------

_CHAT_PATHS = ("/chat", "/chat/stream")


async def _urgent_body(request) -> bool:
    """For a chat request an address limit is about to refuse: does its message read as urgent? Such requests have a ceiling of their own,
    so the wording cannot be used to get round the limit without end."""
    try:
        message = str(json.loads(await request.body()).get("message") or "")[:8000]
    except Exception:  # noqa: BLE001 - not a chat message (bad JSON, too large): the limit stands
        return False
    return await run_in_threadpool(chat_limits.reads_as_urgent, message) and _urgent_limiter.allow("ip:" + (edge_client_ip(request) or "?"))


def _is_admin_path(path: str) -> bool:
    return path == "/admin" or path.startswith("/admin/")


def _not_found() -> JSONResponse:
    """Byte for byte what FastAPI answers for a path that does not exist."""
    return JSONResponse(status_code=404, content={"detail": "Not Found"})


_admin_denials = {"count": 0, "last_row": float("-inf")}  # not 0.0: monotonic() is uptime, under 60 s on a fresh host
_admin_denials_lock = threading.Lock()


def _admin_denied(reason: str) -> JSONResponse:
    """Counts the refusal; at most one audit row a minute (a flood of junk tokens cannot fill the database). No token, address or id."""
    with _admin_denials_lock:
        _admin_denials["count"] += 1
        write = time.monotonic() - _admin_denials["last_row"] > 60
        if write:
            _admin_denials["last_row"] = time.monotonic()
        count = _admin_denials["count"]
    if write:
        ops_telemetry.record("audit", action="admin_denied", target=reason, outcome=f"refusals_so_far={count}")
    return _not_found()


def _admin_gate(request) -> JSONResponse | None:
    """Every /admin/* request: a fresh (never cached) sign-in check, a two-step (aal2) token and an id on BUBBLES_ADMIN_USER_IDS.

    Anything else gets the same 404 as an unknown path, before routing, so a wrong method or a malformed body cannot reveal that a
    route exists. A bad token still counts toward the address's bad-token limit, so /admin is no place to guess tokens."""
    authorization = request.headers.get("authorization")
    if not admin_ids():
        return _admin_denied("no_admins_configured")
    if not authorization:
        return _admin_denied("no_token")
    try:
        user = get_authenticated_user(authorization, fresh=True)
    except Exception:  # noqa: BLE001 - every failure looks the same from outside
        if edge_client_ip(request):
            _auth_fail_limiter.record("ip:" + edge_client_ip(request))
        return _admin_denied("sign_in_failed")
    if token_aal(_bearer_token(authorization)) != "aal2":
        return _admin_denied("two_step_required")
    if str(getattr(user, "id", "")) not in admin_ids():
        return _admin_denied("not_admin")
    request.state.admin_user_id = str(user.id)
    return None


_KNOWN_METHODS = frozenset({"GET", "HEAD", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"})
_STATUS_ERROR = {401: "auth", 403: "authorization", 409: "validation", 413: "validation", 422: "validation", 429: "rate_limit", 503: "database"}


def _record_api_event(request, response, started: float) -> None:
    """One metadata-only event per request: method, route TEMPLATE (never the raw path or query), status, time, and the chat note."""
    path = request.url.path
    if request.method == "OPTIONS" or _is_admin_path(path):   # the portal's own polling is not traffic
        return
    if (response.headers.get("content-type") or "").startswith("text/event-stream"):
        return   # an opened stream writes its own event when the reply is done (chat_stream), so it carries every stage and the full time
    route = getattr(request.scope.get("route"), "path", None) or "unmatched"
    method = request.method if request.method in _KNOWN_METHODS else "OTHER"   # the method is client text: only known names are kept
    _emit_api_event(method, route, response.status_code, round((perf_counter() - started) * 1000, 1))


def _emit_api_event(method: str, route: str, status: int, latency: float) -> None:
    """The api event (with the chat note: kind, safety, stage times) and, for a failure, its error event."""
    ops_telemetry.record("api", method=method, route=route, status=status, latency_ms=latency, **ops_telemetry.current_note())
    if status >= 400 and status != 404:
        category = _STATUS_ERROR.get(status, "internal" if status >= 500 else "validation")
        if status != 500:   # an unhandled 500 already recorded its error through the logger
            ops_telemetry.record("error", category=category, component="API", route=route, error_class=f"HTTP {status}",
                                 severity="error" if status >= 500 else "info")


# Past this many requests in progress, new ones are told at once to try again in a moment instead of joining a queue nobody will wait
# out: that queue kept the server busy, and growing in memory, long after the people in it had given up. Chat is never turned away here,
# so an urgent message is still answered. It is a 429, which the web app and Android already read as "wait and retry": a 503 would make
# the web app send the same request again on the direct address.
MAX_IN_FLIGHT = int(os.getenv("BUBBLES_MAX_IN_FLIGHT", "200"))
_ALWAYS_SERVED = ("/health", "/chat", "/chat/stream")
_BUSY = {"detail": "Bubbles is very busy right now. Please try again in a moment.", "code": "busy"}
_in_flight = 0


# Coarse protection for the Whole-Health OS routes: a request-size cap and a per-user request budget (the chat has its own limiter).
_GUARDED_PREFIXES = ("/onboarding", "/experience", "/orbit", "/fitness", "/wellness", "/cycle", "/notifications", "/import", "/me/", "/profile/body", "/partner",
                     "/chat/feedback", "/consents", "/labs", "/invite/", "/waitlist/", "/learn/")
_MAX_BODY_BYTES = 1_500_000
_route_limiter = RateLimiter(limit=240, window=60.0)
_public_limiter = RateLimiter(limit=30, window=60.0)    # the unauthenticated partner link: slows token guessing
# In front of EVERY route (before any sign-in check): one address cannot flood the API, and an address that keeps sending bad tokens is
# stopped before each request costs a call to the sign-in service. The limits are generous for real people and are env-tunable.
_ip_limiter = RateLimiter(limit=int(os.getenv("BUBBLES_IP_RATE_LIMIT", "900")), window=60.0)
_auth_fail_limiter = RateLimiter(limit=int(os.getenv("BUBBLES_AUTH_FAIL_LIMIT", "30")), window=60.0)
_connect_limiter = RateLimiter(limit=int(os.getenv("BUBBLES_CONNECT_RATE_LIMIT", "20")), window=3600.0)  # partner invite codes: slows guessing across accounts
_urgent_limiter = RateLimiter(limit=int(os.getenv("BUBBLES_URGENT_RATE_LIMIT", "120")), window=60.0)
_TOO_FAST = {"detail": "You're going a little fast. Please wait a moment and try again.", "code": "rate_limited"}


def client_ip(request) -> str:
    """Caller address for rate limits. Behind Render/Cloudflare X-Forwarded-For can carry client-supplied hops on its left, so
    trust CF-Connecting-IP (set by Cloudflare) first, then only the rightmost hop (added by the nearest proxy)."""
    cf = (request.headers.get("cf-connecting-ip") or "").strip()
    if cf:
        return cf
    hops = [h.strip() for h in (request.headers.get("x-forwarded-for") or "").split(",") if h.strip()]
    if hops:
        return hops[-1]
    return request.client.host if request.client else "?"


def edge_client_ip(request) -> str | None:
    """The visitor's own address as Cloudflare saw it, or None when the request did not come through Cloudflare.

    The address limits below use ONLY this header. Without it the only candidate is a proxy hop that could be shared by everyone, and one
    shared bucket would let a single bad actor lock every real user out, so in that case these limits stand aside (the per-user and
    per-route limits still apply)."""
    return (request.headers.get("cf-connecting-ip") or "").strip() or None


def _signed_in_key(authorization: str) -> str | None:
    """A limit key for a token that has already passed sign-in, else None."""
    token = authorization.removeprefix("Bearer ").strip()
    digest = hashlib.sha256(token.encode("utf-8")).hexdigest()
    return "u:" + digest if _known_tokens.peek(digest) else None


def _has_expired(request) -> bool:
    exp = token_exp((request.headers.get("authorization") or "").removeprefix("Bearer ").strip())
    return exp is not None and exp < time.time()


def _guard_request(request):
    path = request.url.path
    ip = edge_client_ip(request)
    if ip is not None and path != "/health":  # the host's own health checks must always get through
        # One address is often many people: a mobile network shares it, and the website forwards everyone's requests through its
        # host's few addresses. So a sign-in already checked is counted on its own, and another person's bad token cannot stop it.
        known = _signed_in_key(request.headers.get("authorization") or "")
        if not _ip_limiter.allow(known or "ip:" + ip):
            return JSONResponse(status_code=429, content=_TOO_FAST, headers={"Retry-After": "30"})
        if known is None and request.headers.get("authorization") and _auth_fail_limiter.over("ip:" + ip):
            return JSONResponse(status_code=429, content=_TOO_FAST, headers={"Retry-After": "60"})
    if ip is not None and path == "/partner-sharing/connect" and not _connect_limiter.allow("ip:" + ip):
        return JSONResponse(status_code=429, content=_TOO_FAST, headers={"Retry-After": "600"})
    if not path.startswith(_GUARDED_PREFIXES):
        return None
    try:
        size = int(request.headers.get("content-length") or 0)
    except ValueError:
        size = 0
    if size > _MAX_BODY_BYTES:
        return JSONResponse(status_code=413, content={"detail": "That request is too large.", "code": "too_large"})
    auth = request.headers.get("authorization")
    public = path.startswith(("/cycle/partner/", "/partner/", "/invite/", "/waitlist/", "/learn/"))
    key = ("ip:" + client_ip(request)) if (public or not auth) else "t:" + auth[-32:]
    if not (_public_limiter if public else _route_limiter).allow(key):
        return JSONResponse(status_code=429, content={"detail": "You're going a little fast. Please wait a moment and try again.", "code": "rate_limited"}, headers={"Retry-After": "30"})
    return None


# Answers over 1 KB are compressed for clients that accept it (JSON shrinks about 4 to 6 times: a real gain on a phone's mobile data).
# Starlette leaves text/event-stream alone, so the chat stream still arrives word by word.
app.add_middleware(GZipMiddleware, minimum_size=1024, compresslevel=5)   # level 9 (the default) costs far more CPU for a few percent
# Request bodies are capped everywhere, including chunked ones with no Content-Length (the guarded prefixes above keep a lower cap).
app.add_middleware(BodyLimitMiddleware)
app.add_middleware(
    CORSMiddleware,
    allow_origins=frontend_origins(),
    # Any loopback port is allowed too (not on Render): when port 3000 is busy Next.js starts on 3001, and a browser on a
    # port that is not in the list above blocks every request, which looks exactly like a dead backend.
    allow_origin_regex=None if os.getenv("RENDER") else LOOPBACK_ORIGIN,
    allow_credentials=False,       # Bearer tokens in a header, no cookies
    allow_methods=["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
    allow_headers=["Authorization", "Content-Type", "X-Tz-Offset-Minutes", "X-Bubbles-Client-Key"],
)


# --------------------------------------------------
# HEALTH
# --------------------------------------------------

_probe_pool = ThreadPoolExecutor(max_workers=1, thread_name_prefix="db-probe")
_probe_future = None


def _probe_now():
    global _probe_future
    if _probe_future is None or _probe_future.done():
        _probe_future = _probe_pool.submit(probe_database, supabase)
    return _probe_future


_UNKNOWN_DATABASE = {"database": "unknown", "denied": [], "accessible": [], "compat_mode": False}


def _database_report(timeout: float = 2.0) -> dict:
    """The cached database probe, but never slower than `timeout`: /health must always answer quickly, or a
    running backend would look dead whenever Supabase is slow."""
    try:
        return _probe_now().result(timeout=timeout)
    except Exception:  # noqa: BLE001 - still running, or the probe itself failed
        return dict(_UNKNOWN_DATABASE)


# Every plain route runs on a shared set of threads (40 by default) and holds one while it waits for the database or a model.
REQUEST_THREADS = 100


@app.on_event("startup")
def _warm_database_probe() -> None:
    """Start the database probe at launch so the first /health already reports the real state (not 'unknown')."""
    anyio.to_thread.current_default_thread_limiter().total_tokens = REQUEST_THREADS
    try:
        _database_report(timeout=0.01)
    except Exception:  # noqa: BLE001 - startup must never fail because of a diagnostic
        pass
    threading.Thread(target=lambda: analyze_turn("hello", []), name="bubbles-warm-analyze", daemon=True).start()   # the first message after a deploy no longer pays the one-off start-up cost
    if ops_telemetry._persist_enabled():   # saved admin settings (provider pauses, retention): read once, in the background
        threading.Thread(target=admin_settings.load, name="bubbles-settings-load", daemon=True).start()
    try:   # phone reminders while the app is closed; does nothing until FIREBASE_SERVICE_ACCOUNT_JSON is set (push_fcm.py)
        import push_fcm
        push_fcm.start_background(supabase)
    except Exception:  # noqa: BLE001 - startup must never fail because of an optional channel
        pass


# HEAD is allowed too: uptime monitors (UptimeRobot, Render, load balancers) often probe with HEAD and would otherwise see 405 and report "down"
@app.api_route("/health", methods=["GET", "HEAD"], response_model=HealthCheckResponse)
async def health_check():
    """Unauthenticated liveness plus a row-free database report (cached 30 s): ok | permission_denied | unreachable.
    It never waits for a request thread: a busy server must not look dead to the host, which would restart it."""
    running = asyncio.wrap_future(_probe_now())
    done, _ = await asyncio.wait([running], timeout=2.0)
    probe = running.result() if done and running.exception() is None else dict(_UNKNOWN_DATABASE)
    status = "healthy" if probe["database"] in {"ok", "permission_denied", "unknown"} else "degraded"
    return HealthCheckResponse(
        status=status,
        version="0.1.0",
        timestamp=datetime.now(timezone.utc).isoformat(),
        services={"api": "healthy", "database": probe["database"]},
        compat_mode=bool(probe["compat_mode"]),
        denied_tables=list(probe["denied"]),
    )


# --------------------------------------------------
# CHAT REQUEST
# --------------------------------------------------


class ChatRequest(BaseModel):
    message: str = Field(default="", max_length=8000)
    message_id: str | None = Field(default=None, min_length=16, max_length=128)
    conversation_id: str | None = Field(default=None, max_length=64)
    mode: Literal["talk", "orbit"] = "talk"   # "orbit" is the Heart-to-heart thread: its own voice, pattern cards and rules
    need: Literal["listen", "think", "say"] | None = None   # the chip the person chose ("Just listen", "Help me think", "Help me say it"): it sticks for the thread (talk_plan.py)


# --------------------------------------------------
# AUTHENTICATION
# --------------------------------------------------

# Verified sign-ins are remembered for at most 30 s (never past the token's own expiry), so a burst of API calls costs one round trip
# to the sign-in service instead of one each. Only successes are kept; the key is a hash of the token and is never logged or shown.
# Trade-off accepted in review (docs/admin/DESIGN.md): a token that was just signed out keeps working for up to 30 s. /admin never uses it.
_sign_in_cache = TTLCache("sign_in", ttl_s=30, max_entries=10000)
# Tokens that passed sign-in, remembered until they expire: for the request limits only, never to let anyone in (_guard_request).
_known_tokens = TTLCache("known_tokens", ttl_s=3600, max_entries=50000)


def _bearer_token(authorization: str | None) -> str:
    if not authorization:
        raise missing_auth_header_response()

    if not authorization.startswith("Bearer "):
        raise invalid_auth_header_response()

    token = authorization.replace("Bearer ", "", 1).strip()

    if not token:
        raise invalid_token_response()
    return token


def get_authenticated_user(authorization: str | None, *, fresh: bool = False):
    token = _bearer_token(authorization)
    if fresh:
        return _verify_token(token)
    exp = token_exp(token)
    if exp is not None and exp < time.time() - 60:   # plainly over (a minute allowed for clocks): no need to ask the sign-in service
        raise invalid_token_response()
    digest = hashlib.sha256(token.encode("utf-8")).hexdigest()
    user = _sign_in_cache.get_or_compute(digest, lambda: _verify_token(token), ttl_for=lambda _user: (token_exp(token) or 0) - time.time())
    _known_tokens.put(digest, True)
    ops_telemetry.bind_user(str(getattr(user, "id", "")))   # live admin view only: held in the memory ring, never stored or logged
    return user


def _verify_token(token: str):
    try:
        response = supabase.auth.get_user(token)

        if not response.user:
            raise invalid_token_response()

        # Two-step sign-in is enforced here, not only in the browser: a password-only session cannot use the API once the account turned it on.
        if requires_second_step(response.user, token):
            raise unauthorized_response("Two-step sign-in is required. Please sign in again and enter your authenticator code.")

        return response.user

    except HTTPException:
        raise

    except Exception as error:
        from logging_util import logger
        error_str = str(error)
        # Surface misconfiguration separately from token failures
        if "Invalid API key" in error_str or "api_key" in error_str.lower():
            logger.error(
                component="AUTH",
                operation="get_authenticated_user",
                error=error,
                detail="Backend SUPABASE_SECRET_KEY may be invalid or still set to placeholder value",
                fallback_action="raising_401_config_error",
            )
        else:
            logger.error(
                component="AUTH",
                operation="get_authenticated_user",
                error=error,
                fallback_action="raising_unauthorized",
            )

        raise invalid_token_response()


# User-entered tracker endpoints (/health/<domain>, /health/summary, suggestions).
app.include_router(build_health_logs_router(get_authenticated_user, supabase))
# Fitness: body profile, food log, diet / workout planners, strict Transformation mode.
app.include_router(build_fitness_router(get_authenticated_user, supabase))
app.include_router(build_data_rights_router(get_authenticated_user, supabase))
# Sleep, hydration, medications, mind check-ins and notifications.
app.include_router(build_wellness_router(get_authenticated_user, supabase))
app.include_router(build_push_router(supabase))   # POST /internal/push/run (cron secret, not a user route)
app.include_router(build_inspect_cron_router(supabase))   # POST /internal/inspect/run (cron secret): the daily look over everyone's logs
app.include_router(build_chat_feedback_router(get_authenticated_user, supabase))
app.include_router(build_understanding_router(get_authenticated_user, supabase))   # GET/PUT/DELETE /me/understanding: how Bubbles understands you
app.include_router(build_prediction_router(get_authenticated_user, supabase))   # GET /me/predictions: Bubbles scores its own guesses against your logs
app.include_router(build_why_router(get_authenticated_user, supabase))   # GET /me/why: "why do I feel like this today?" from their own logs
app.include_router(build_wrapped_router(get_authenticated_user, supabase))   # GET /me/wrapped: "your year with Bubbles", open 15 December to 31 January
app.include_router(build_year_goals_router(get_authenticated_user, supabase))   # GET/PUT /me/goals: a few counts for the year, with the share done so far
app.include_router(build_habits_router(get_authenticated_user, supabase))   # GET/PUT /me/habits, POST /me/habits/{id}/day: a checklist the person writes, no streaks
app.include_router(build_day_line_router(get_authenticated_user, supabase))   # GET/PUT /me/line: one line a day, never read by the AI
app.include_router(build_year_plan_router(get_authenticated_user, supabase))   # GET/PUT /me/focus and /me/week: the year's focus map and this week's plan
app.include_router(build_calm_router(get_authenticated_user, supabase))   # POST /calm/sessions, GET /calm/overview: breathing, wind-down and sleep sounds
app.include_router(build_inbox_router(get_authenticated_user, supabase))   # GET /me/inbox, POST /me/inbox/{id}, PUT /me/inbox/prefs: "For you"
app.include_router(build_loop_router(get_authenticated_user, supabase))   # /me/reviews, /me/experiments, /me/shortcuts/{id}: reviews, tests on yourself, one-tap logs
app.include_router(build_launch_router(get_authenticated_user, supabase, client_ip))   # /invite, /waitlist/android, /learn/reviewed (public) and /me/invite*: the launch kit
app.include_router(build_body_clock_router(get_authenticated_user, supabase))   # GET /me/body-clock, PUT /me/body-clock/prefs: your chronotype and best hours, from your own sleep logs
app.include_router(build_app_lock_router(get_authenticated_user, supabase))   # /me/app-lock/*: unlock Bubbles on this device with its fingerprint, face or PIN
app.include_router(build_family_router(get_authenticated_user, supabase))   # /family/*: a separate record for a parent, behind its own yes (family_care)
app.include_router(build_quit_router(get_authenticated_user, supabase, lambda uid: doc_store.get(supabase, uid, "experience", "main")))   # /quit/*: a private plan to cut down or stop (tobacco, alcohol, porn), behind its own yes (quit_support)
app.include_router(build_thread_router(get_authenticated_user, supabase))   # /me/talk/{id}: what Bubbles remembers from one talk (read, edit, forget)
app.include_router(build_orbit_router(get_authenticated_user, supabase))   # /orbit/*: relationship support, shared rituals, partner weather
app.include_router(build_consent_router(get_authenticated_user, supabase))
app.include_router(build_client_telemetry_router())   # POST /telemetry/client: a fixed problem code, nothing else
app.include_router(build_confirm_router(get_authenticated_user, supabase))   # POST /health-events/confirmation (batch) + the old single PATCH
app.include_router(build_onboarding_router(get_authenticated_user, supabase))
app.include_router(build_lab_catalog_router(get_authenticated_user))   # GET /labs/catalog: test names and units for the on-device report reader
app.include_router(build_import_router(get_authenticated_user, supabase))
# Cycle: calendar, daily log, predictions with ranges, modes, insights, report, partner view.
app.include_router(build_cycle_router(get_authenticated_user, supabase))
app.include_router(build_partner_router(get_authenticated_user, supabase))
app.include_router(build_organ_map_router(get_authenticated_user, supabase))
app.include_router(build_deficiency_router(get_authenticated_user, supabase))
app.include_router(build_community_router(get_authenticated_user, supabase))   # /community/* and /admin/community/* (off until COMMUNITY_ALIAS_SECRET is set)
app.include_router(build_schema_router(supabase))
app.include_router(build_admin_router(lambda: _database_report(), supabase))   # /admin/*: gated in the middleware (_admin_gate)


# --------------------------------------------------
# IDENTITY + PERSONAL MEMORY
# --------------------------------------------------

_profile_sync_paused_until = 0.0
_profile_synced = TTLCache("profile_sync", ttl_s=3600, max_entries=20000)   # only "this person's name is already stored", nothing else


def sync_profile_from_auth(user):
    """Best-effort sync of explicit auth identity into the existing profiles table."""
    global _profile_sync_paused_until
    metadata = getattr(user, "user_metadata", {}) or {}
    name = (metadata.get("full_name") or metadata.get("name") or "").strip()
    if not name or perf_counter() < _profile_sync_paused_until:
        return
    if _profile_synced.peek(str(user.id)):   # stored already (seen in the last hour): no database read at all
        return
    try:
        existing = (supabase.table("profiles").select("display_name")
                    .eq("id", str(user.id)).limit(1).execute().data or [])
        current = (existing[0].get("display_name") or "").strip() if existing else ""
        if current:
            _profile_synced.put(str(user.id), True)
            return
        supabase.table("profiles").upsert(
            {"id": str(user.id), "display_name": name},
            on_conflict="id",
        ).execute()
        chat_cache.forget_user(str(user.id))   # the next reply sees the new name
        _profile_synced.put(str(user.id), True)
    except Exception as error:
        if is_permission_denied(error):
            # profiles is not writable yet: stop paying two failing round trips on every chat message for 5 minutes.
            _profile_sync_paused_until = perf_counter() + 300
        from logging_util import logger
        logger.error(
            component="PROFILE",
            operation="sync_profile_from_auth",
            error=error,
            user_id=str(user.id) if user else None,
            fallback_action="profile_sync_skipped",
        )


def _ensure_conversation(user_id: str, conversation_id: str | None, title: str) -> str:
    """Resolve/create a conversation owned by the authenticated user."""
    if conversation_id:
        try:
            UUID(conversation_id)
        except ValueError as exc:
            raise HTTPException(status_code=400, detail="Invalid conversation id") from exc
        existing = (supabase.table("chat_conversations")
                    .select("id")
                    .eq("id", conversation_id)
                    .eq("user_id", user_id)
                    .limit(1).execute().data or [])
        if not existing:
            raise HTTPException(status_code=404, detail="Conversation not found")
        return conversation_id

    created = (supabase.table("chat_conversations")
               .insert({"user_id": user_id, "title": title[:120]})
               .select("id").execute())
    if not created.data or len(created.data) == 0 or not created.data[0].get("id"):
        raise HTTPException(status_code=500, detail="Unable to create conversation")
    return str(created.data[0]["id"])


def _persist_chat_message(*, user_id: str, conversation_id: str, role: str, content: str,
                          metadata: dict | None = None, client_message_id: str | None = None,
                          return_created: bool = False):
    """Single backend-owned persistence path for chat messages.

    Returns the message id, or (id, created) when ``return_created`` is set; ``created`` is False when an
    idempotent retry matched an existing message.
    """
    if role not in {"user", "bubbles"}:
        raise ValueError("Unsupported chat role")
    out = (lambda message_id, created: (message_id, created)) if return_created else (lambda message_id, created: message_id)
    payload = {
        "conversation_id": conversation_id,
        "user_id": user_id,
        "role": role,
        "content": content,
        "metadata": metadata or {},
    }
    if client_message_id:
        payload["client_message_id"] = client_message_id
    try:
        # Insert first: the unique index (uq_chat_messages_user_client_message) refuses a repeated key, so the common case (a new message)
        # costs one round trip, not a read and then a write.
        saved = supabase.table("chat_messages").insert(payload).select("id").execute()
    except Exception as error:
        # A concurrent retry can win the unique idempotency race (a plain repeat hits the same index). Resolve it by reading the winner
        # rather than creating a second logical message.
        if client_message_id:
            winner = (supabase.table("chat_messages")
                      .select("id,conversation_id,role,content")
                      .eq("user_id", user_id)
                      .eq("client_message_id", client_message_id)
                      .limit(1).execute().data or [])
            if winner:
                prior = winner[0]
                if (str(prior.get("conversation_id")) != conversation_id
                        or prior.get("role") != role
                        or prior.get("content") != content):
                    raise HTTPException(status_code=409, detail="Chat idempotency key was already used for different content")
                return out(str(prior["id"]), False)
        raise RuntimeError("Chat message persistence failed") from error
    if not saved.data or len(saved.data) == 0 or not saved.data[0].get("id"):
        raise RuntimeError("Chat message persistence failed")
    return out(str(saved.data[0]["id"]), True)


def _touch_conversation(conversation_id: str, user_id: str) -> None:
    try:
        (supabase.table("chat_conversations").update({"updated_at": datetime.now(timezone.utc).isoformat()})
         .eq("id", conversation_id).eq("user_id", user_id).execute())
    except Exception as error:
        from logging_util import logger
        logger.warning(
            component="CHAT",
            operation="touch_conversation",
            message="conversation timestamp update skipped",
            context={"conversation_id": conversation_id, "error_type": type(error).__name__},
        )

# --------------------------------------------------
# CHAT
# --------------------------------------------------

_chat_limiter = RateLimiter(limit=int(os.getenv("BUBBLES_CHAT_RATE_LIMIT", "15")), window=60.0)   # per person; a safety message is never held back (_chat_gate)

# Optional enrichers are time-boxed: a slow evidence lookup is dropped (the reply says no outside evidence was found), a slow read of
# the person's own context is waited for longer and logged, never dropped quietly.
RAG_BUDGET_S = max(0.5, float(os.getenv("CHAT_RAG_BUDGET_S", "2.0")))
CONTEXT_BUDGET_S = max(2.0, float(os.getenv("CHAT_CONTEXT_BUDGET_S", "8.0")))
_DETERMINISTIC_ROUTES = {"emergency", "correction", "clarification", "daily_log", "fitness_support", "fitness_answer", "small_talk", "safety_followup", "recall", "remembered"} | {"safe_harbor", "orbit_redirect", "own_data", "knowledge", "companion", "quit", "why", "screen_support", "off_topic"} | {"red_flag_other", "dose", "delete_data", "emoji"}


def _debug_trace_enabled() -> bool:
    # The trace puts fact text in /chat responses: never on the live server, whatever the setting says.
    return not os.getenv("RENDER") and os.getenv("BUBBLES_DEBUG_TRACE", "false").strip().lower() in {"1", "true", "yes"}


def _ms(since: float) -> float:
    return round((perf_counter() - since) * 1000, 1)


@dataclass
class _ChatState:
    """What the first half of a chat turn (sign-in to the safety gate) found out; the second half (the reply) works from it."""
    user: Any
    user_id: str
    user_message: str
    conversation_id: str
    started: float
    history: list = field(default_factory=list)
    user_message_id: str | None = None
    memory_saved: Any = None
    turn: Any = None
    name: str = ""
    rule_events: list = field(default_factory=list)
    consent_required: bool = False
    limited: bool = False   # today's model replies are used up (chat_limits): answered here instead
    fresh: bool = False   # the user message was just created (not a retry), so none of its events exist yet
    timings: dict = field(default_factory=dict)
    harbor_ctx: Any = None   # the Safe Harbor documents read for this message (safe_harbor.HarborContext), reused when the state is written
    mode: str = "talk"
    need_hint: str | None = None   # the chip the person chose for this thread, if any
    people: dict = field(default_factory=dict)   # {name: "[LABEL]"}: the people in this person's life, hidden from the outside AI (name_privacy.py)
    early: dict | None = None   # a finished answer (empty message, replay of a retry): nothing more to compute

    @property
    def deterministic(self) -> bool:
        return self.turn is not None and (self.turn.route in _DETERMINISTIC_ROUTES or self.consent_required or self.limited)

    def meta(self) -> dict:
        """What is known as soon as the safety gate is: shown by the stream before any reply text exists."""
        if self.early is not None:
            return {"conversation_id": self.conversation_id, "user_message_id": self.early.get("user_message_id"),
                    "safety": self.early.get("safety"), "kind": self.early.get("kind", "reply"),
                    "consent_required": bool(self.early.get("consent_required"))}
        return {"conversation_id": self.conversation_id, "user_message_id": self.user_message_id, "safety": safety_payload(self.turn.safety, country=self.turn.country),
                "kind": reply_kind(self.turn.route), "consent_required": self.consent_required}


def _safety_first(user_id: str, request) -> bool:
    """Asked only when someone is over the per-minute limit: is this a message that must be answered anyway? (no model, two small reads)"""
    text, conversation_id = request.message.strip(), request.conversation_id
    history = load_history(supabase, user_id, conversation_id) if conversation_id else []
    ctx = safe_harbor.load_context(supabase, user_id, conversation_id, text, history) if conversation_id else None
    return chat_limits.safety_comes_first(analyze_turn(text, history, harbor_ctx=ctx, mode=request.mode))


def _chat_gate(user, request) -> str:
    """Rate limit and profile sync for one chat request. Returns the user id."""
    user_id = str(user.id)
    if not _chat_limiter.allow(user_id) and not _safety_first(user_id, request):
        raise HTTPException(status_code=429, detail=chat_limits.SLOW_DOWN, headers={"Retry-After": "60"})
    sync_profile_from_auth(user)
    return user_id


def _chat_prepare(user, user_id: str, request: ChatRequest) -> _ChatState:
    """Sign-in to the safety gate: find or make the conversation (with its recent turns, read side by side), save the message, understand
    it, decide which kind of reply it gets. Nothing here calls an AI model."""
    started = perf_counter()
    user_message = request.message.strip()
    history: list = []
    if not user_message:
        conversation_id = _ensure_conversation(user_id, request.conversation_id, "Bubbles conversation")
        response_text = "I'm here 💗 Tell me what's on your mind."
        ops_telemetry.note(route_kind="empty", safety_level="GREEN", ai_called=False)
        empty_safety = {"level": "GREEN", "state": "NO_REDFLAG", "reasons": [], "retracted": False}
        bubbles_message_id = _persist_chat_message(
            user_id=user_id, conversation_id=conversation_id, role="bubbles", content=response_text,
            metadata={"source": "bubbles_api", "kind": "reply", "safety": empty_safety},
        )
        _touch_conversation(conversation_id, user_id)
        state = _ChatState(user, user_id, user_message, conversation_id, started)
        state.early = {
            "response": response_text, "sentiment": "neutral", "kind": "reply", "safety": empty_safety, "health_events": [],
            "health_event_ids": [], "message_id": bubbles_message_id, "conversation_id": conversation_id, "user_message_id": None, "user_id": user.id,
        }
        return state

    # Recent turns of THIS conversation (owner-scoped) give the message its antecedent: "I said no chest pain?" is meaningless without
    # what was said before. Read before saving the new message, at the same time as the ownership check. A new chat has none to read.
    if request.conversation_id:
        history_job = submit_io(settled, load_history, supabase, user_id, request.conversation_id)
        conversation_id = _ensure_conversation(user_id, request.conversation_id, user_message)
        history = history_job.result()[0] or []
    else:
        conversation_id = _ensure_conversation(user_id, None, user_message)
        if request.mode == "orbit":   # the thread stays a Heart-to-heart in the history list; nothing else about it is stored differently
            try:
                doc_store.put(supabase, user_id, "conversation_mode", conversation_id, {"mode": "orbit"})
            except Exception:  # noqa: BLE001 - a history label must never stop a reply
                pass
    state = _ChatState(user, user_id, user_message, conversation_id, started, history=history)
    state.user_message_id, created = _persist_chat_message(
        user_id=user_id, conversation_id=conversation_id, role="user", content=user_message,
        metadata={"source": "user_input"}, client_message_id=request.message_id, return_created=True,
    )
    state.fresh = created
    if not created:
        # A retry of a message we already answered: return the stored answer instead of re-running the model
        # and duplicating events.
        replay = find_stored_reply(supabase, user_id, conversation_id, state.user_message_id)
        if replay:
            replay["user_id"] = user.id
            state.early = replay
            return state
    # Keep health content out of application logs; operational telemetry records only safe metadata.

    explicit_facts = extract_explicit_personal_facts(user_message)
    state.memory_saved = persist_explicit_facts(user_id, state.user_message_id, explicit_facts)

    # ---- 1. understand: facts (negation, tense, who, severity), safety state, Safe Harbor, correction, contradictions, daily log
    # The Safe Harbor documents are read only when this message or the last reply needs them (a tier 2 message, or a conversation already in that voice).
    ident = chat_cache.identity(supabase, user_id)   # country and gender from the setup: which numbers and support lines fit this person
    state.harbor_ctx = safe_harbor.load_context(supabase, user_id, conversation_id, user_message, history, message_id=state.user_message_id,
                                                country=ident.get("country"), gender=ident.get("gender"))
    state.mode = request.mode
    state.need_hint = request.need
    turn = analyze_turn(user_message, history, harbor_ctx=state.harbor_ctx, mode=request.mode)
    turn.country = ident.get("country")
    if turn.brain and turn.route != "quit" and brain_stats.deferred(supabase, user_id, turn.brain["key"]):
        turn.route, turn.brain = "ai", None   # this kind of local answer keeps missing for this person: the model handles it for them (learned from their thumbs)
    state.turn = turn
    state.name = first_name(user)
    state.timings = dict(turn.timings_ms)
    state.rule_events = [] if turn.route == "correction" else build_rule_events(turn, state.user_message_id)
    if turn.pause_strict_plan:   # restriction language arrived with an urgent/uncertain safety state: the safety reply wins, the plan still pauses
        try:
            from fitness_chat import pause_active_plan
            pause_active_plan(supabase, user_id)
        except Exception:  # noqa: BLE001
            pass
    # Only open-ended replies go to an outside AI model, and only after a clear yes (consent.py). Everything else, including every
    # emergency, is answered here and never depends on it.
    state.consent_required = turn.route not in _DETERMINISTIC_ROUTES and not has_ai_consent(supabase, user_id)
    if turn.route not in _DETERMINISTIC_ROUTES and not state.consent_required:
        limit = chat_limits.SAFETY_DAILY if chat_limits.safety_comes_first(turn) else chat_limits.DAILY
        state.limited = not chat_limits.ai_quota.take(supabase, user_id, limit=limit)
    # Technical facts only, from fixed lists (ops_telemetry.NOTE_VALUES): which kind of reply, the safety level, whether a model was asked.
    try:
        kind = "consent_needed" if state.consent_required else "ai_limit" if state.limited else ("ai" if turn.route == "orbit" else turn.route)
        ops_telemetry.note(route_kind=kind, safety_level=turn.safety.level,
                           ai_called=not state.deterministic, stage_pre_ms=_ms(started))
    except Exception:  # noqa: BLE001 - telemetry never interrupts a reply
        pass
    return state


def _context_stage(user_id: str, user_message: str, first_message: bool = False) -> tuple[list[tuple[str, str, int]], float]:
    """The person's own context as prompt blocks ``(name, text, priority)``: profile and memory, what Bubbles has learned about how they like to
    talk, open threads at the start of a conversation, their newest tracker values, trends and patterns. ``chat_pipeline.fit_blocks`` keeps the
    ones that fit the prompt budget, dropping the highest priority number first."""
    t0 = perf_counter()
    parts: list[tuple[str, str, int]] = []
    user_context = build_user_context(user_id=user_id, query=user_message)
    parts.append(("personal", format_user_context(user_context), 2))
    parts.append(("person_model", person_model.prompt_block(supabase, user_id), 4))   # never raises
    if first_message:
        parts.append(("open_threads", open_threads.prompt_block(supabase, user_id), 5))   # never raises; only when a conversation starts
    try:   # what Bubbles already worked out from their logs for what this message touches: the model explains and connects instead of recalling
        names = brain_facts.series_needed(user_message)
        if names:
            series, today = association_loader.load_some(supabase, user_id, names)
            extra = []
            if brain_facts.mentions_relationship(user_message):   # a fight and a bad night are read side by side
                tension = association_loader._orbit_series(supabase, user_id, today, 30).get("orbit_tension", {})
                extra.append(brain_facts.tension_line([d for d, v in tension.items() if v == 1.0], today))
            import doc_store as _docs, prediction_ledger as _pl
            extra.extend(_pl.record_lines(_docs.get(supabase, user_id, "prediction_ledger", "main") or {}))   # what this person's own days have proven
            parts.append(("own_facts", brain_facts.sheet(series, today, names, extra), 6))
    except Exception:  # noqa: BLE001 - an extra: the reply goes out without it
        pass
    from latest_values_block import latest_values_block
    parts.append(("values", latest_values_block(supabase, user_id), 7))   # the trackers' own newest entries, so a value saved anywhere is what Companion says

    # Concrete metrics from stored events (best effort)
    try:
        recent_events = user_context.get("recent_events", [])
        health_state = build_health_state(recent_events, days=14)
        if health_state.get("baseline") or health_state.get("deviations"):
            health_metrics = "RECENT HEALTH METRICS:\n"
            if health_state.get("baseline"):
                health_metrics += "Baseline (past 14 days):\n"
                for metric, value in health_state["baseline"].items():
                    health_metrics += f"- {metric}: {value}\n"
            if health_state.get("deviations"):
                health_metrics += "\nCurrent trends (last 14 days vs baseline):\n"
                for metric, data in health_state["deviations"].items():
                    health_metrics += f"- {metric}: {data.get('current')} (baseline: {data.get('baseline')}, change: {data.get('percent')}%)\n"
            parts.append(("metrics", health_metrics, 8))
    except Exception as error:
        from logging_util import logger
        logger.warning(component="CHAT", operation="health_state_retrieval", error=error, user_id=user_id,
                       fallback_action="continuing_without_metrics")

    try:  # the user's own log patterns (cached; never waits on a computation)
        parts.append(("associations", association_loader.chat_block(supabase, user_id), 9))
    except Exception as error:  # noqa: BLE001
        from logging_util import logger
        logger.warning(component="CHAT", operation="association_block", error=error, fallback_action="continuing_without_patterns")
    try:  # at most one soft "might be worth a blood test" note (cached; never waits; needs the AI-processing yes)
        parts.append(("nutrient_hint", deficiency_api.chat_block(supabase, user_id), 10))
    except Exception as error:  # noqa: BLE001
        from logging_util import logger
        logger.warning(component="CHAT", operation="nutrient_hint", error=error, fallback_action="continuing_without_hint")
    return [(name, text.strip(), prio) for name, text, prio in parts if text and text.strip()], _ms(t0)


def _people_stage(user_id: str) -> dict[str, str]:
    """{name: "[LABEL]"} for the people this person has told Bubbles about, so their names are not sent to the outside AI. Never raises."""
    return name_privacy.people_map(supabase, user_id)


def _evidence_stage(user_id: str, query: str) -> tuple[list[dict], float]:
    t0 = perf_counter()
    try:
        results = hybrid_search(query=query, user_id=user_id, limit=6)
    except Exception as error:
        from logging_util import logger
        logger.error(component="RAG", operation="hybrid_search", error=error, user_id=user_id,
                     context={"query_length": len(query)}, fallback_action="using_empty_evidence")
        results = []
    return results, _ms(t0)


_MEMORY_ORDER = ("personal", "person_model", "open_threads", "own_facts", "values", "metrics", "associations", "nutrient_hint")
def _playbook_block(user_message: str, turn: Any) -> str:
    """One approved Playbook entry for a plain app question (never health, safety, Safe Harbor or relationship advice), or ''. Never raises."""
    try:
        import playbook
        from orbit import _lang
        if turn.route != "ai" or playbook.blocked_route(turn.route):
            return ""
        intent = playbook.intent_of(user_message)
        return playbook.block_for_prompt(playbook.approved_for(supabase, intent, {"en": "english"}.get(_lang(user_message), _lang(user_message)))) if intent else ""
    except Exception:  # noqa: BLE001 - the Playbook is an extra; a reply never depends on it
        return ""


_LEARNING_ROUTES = frozenset({"ai", "orbit", "small_talk", "daily_log", "recall", "remembered", "own_data", "knowledge", "companion", "why"})   # not "quit": it is never handed to a model


def _after_turn(conversation_id: str, user_id: str, route: str, state_name: str, event_count: int, timings: dict) -> None:
    """Housekeeping that needs nothing from the person's screen: runs after the reply has been sent."""
    _touch_conversation(conversation_id, user_id)
    from logging_util import logger
    logger.info(component="CHAT", operation="turn", user_id=user_id, context={
        "route": route, "state": state_name, "events": event_count, "timings_ms": timings,
    })  # no symptom concepts here: a log line tied to a user id must not say what they reported


def _keep_thread(user_id: str, conversation_id: str, prev: dict, plan: Any, user_message: str, model_note: Any, people: dict, cards: list, topics: tuple,
                 mode: str, hint: str | None, history: list) -> None:
    """After a model-answered turn: the thread's note and small state (thread_note.py). Housekeeping: it never raises into a request."""
    try:
        recent = tuple(str(r.get("content") or "") for r in history if r.get("role") == "user")[-3:]
        new = thread_note.update(prev, plan=plan, user_text=user_message, model_note=model_note, people=people, card_ids=[c["id"] for c in cards],
                                 card_title=cards[0]["title"] if cards else None, topics=topics, mode=mode, hint=hint, other_side_asked="other_side" in plan.moves, user_texts=recent)
        thread_note.save(supabase, user_id, conversation_id, new)
    except Exception:  # noqa: BLE001
        pass


def _chat_respond(state: _ChatState, defer, stream: Any = None) -> dict:
    """The second half of a chat turn: the reply text (deterministic copy, or the model's after the output guards), saving, the payload.
    ``defer(fn, *args)`` runs housekeeping after the answer is out."""
    if state.early is not None:
        return state.early
    user_id, user_message, turn, safety = state.user_id, state.user_message, state.turn, state.turn.safety
    user_message_id, name, timings = state.user_message_id, state.name, state.timings
    ai_events: list = []
    evidence_results: list[dict] = []
    shown_rows: list[dict] = []
    package_audit_meta: dict | None = None
    sentiment = "neutral"
    persisted: list[dict] = []
    plan = None                 # the reply plan (talk_plan.py): need, stage and moves, decided before the model writes
    plan_issues: list[str] = []
    thread_state: dict = {}
    model_note = None
    pending_events: list = []   # events still waiting for the person's yes: the "Save this" chips
    cards: list = []
    stage: dict[str, float] = {}   # only the stages this turn really ran: a skipped stage is left out, never recorded as 0
    post_started = perf_counter()
    if turn.route in _DETERMINISTIC_ROUTES or state.consent_required or state.limited:
        # Deterministic copy: RED is a hard gate, so neither the message nor health context reaches a provider.
        t0 = perf_counter()
        # While waiting for the yes nothing is saved: the same message is asked again after it and saved once then (saving both would count a symptom twice).
        persisted = [] if state.consent_required else persist_chat_events(supabase, user_id, user_message_id, state.rule_events, persist=persist_events, fresh=state.fresh)
        timings["events_ms"] = _ms(t0)
        if state.consent_required:
            # An urgent message still gets the fixed urgent text, not a question about AI models.
            consent_ask = chat_prompt(supabase, user_id, name)   # declined within 14 days: a calm line, no card
            lite = safe_harbor.lite_fixed_reply(turn.harbor)   # control or fear told with no yes to AI: a kind fixed line first, then the usual ask
            response_text = urgent_fallback_response(safety) if safety.state == "URGENT" else (
                loneliness_no_consent_reply(turn, name) or (f"{lite}\n\n{consent_ask['reply']}" if lite else consent_ask["reply"]))
        else:
            note, off, confirmed, ask_note = "", "", None, ""
            if persisted and safety.state == "NO_REDFLAG" and not turn.conflicts and (turn.route == "daily_log" or state.limited):
                done = event_autosave.autosave(supabase, user_id, persisted, defer)   # what was stated plainly is saved now; the rest waits for an OK
                note, confirmed = event_autosave.status_note(done["saved"], done["ask"]), len(done["saved"])
                ask_note = event_autosave.status_note([], done["ask"])
            elif not persisted and state.rule_events and turn.route == "daily_log":
                off = event_autosave.off_note(supabase, user_id)
            if state.limited:   # today's model replies are used up: an urgent or worried message still gets its fixed safety text at once
                local = local_reply(turn, saved_events=confirmed or 0)   # a log, a claim, hard news, a feeling or a symptom still gets Bubbles' own answer
                response_text = urgent_fallback_response(safety) if safety.state == "URGENT" else safe_harbor.lite_fixed_reply(turn.harbor) or (
                    chat_limits.USED_UP + (f"\n\n{local}" if local else ""))
                extra = ask_note if turn.log.metrics else note   # "Saved: ..." already says what was saved
                if extra:
                    response_text += "\n\n" + extra
            else:
                response_text = deterministic_reply(turn, name=name, saved_events=sum(1 for e in persisted if e["id"]), status_note=note, confirmed=confirmed,
                                                    ask_note=ask_note)
            if off:
                response_text += "\n\n" + off
        if turn.route in {"fitness_support", "fitness_answer"}:
            response_text = _fitness_text(user_id, user_message)
        elif turn.route == "recall" and not state.consent_required:
            response_text = _recall_text(user_id, user_message, name)
        elif turn.route in brain.ROUTES and turn.brain and not state.consent_required:
            response_text = brain.respond(supabase, user_id, turn.brain, user_message, name=name)   # the person's own data, a reviewed card, or the friend voice
        elif turn.route == "remembered" and not state.consent_required and not state.memory_saved:
            response_text = "I couldn't save that just now. Would you tell me again in a moment?"   # never say "I'll remember" when nothing was saved
    else:
        defer(chat_limits.ai_quota.save, supabase, user_id)
        # The person's own context, the evidence lookup and the tone settings do not depend on each other: started together, after the
        # safety gate (evidence is never fetched before it, and only for topics the person actually raised, never for denied or other
        # people's symptoms).
        # Hurtful or controlling treatment at home (Safe Harbor tier 1) and other people's stories are not health topics: nothing is looked up for them.
        query = "" if (turn.harbor.tier >= 1 or turn.harbor.about_other) else evidence_query(turn.facts, user_message)
        ctx_job = submit(_context_stage, user_id, user_message, not state.history)
        people_job = submit(_people_stage, user_id)
        rag_job = submit(_evidence_stage, user_id, query) if query else None
        style_job = submit_io(settled, chat_cache.style_block, supabase, user_id)
        planned = turn.route in ("ai", "orbit") and safety.state == "NO_REDFLAG" and turn.harbor.tier == 0 and not turn.harbor.about_other
        thread_job = submit_io(settled, thread_note.load, supabase, user_id, state.conversation_id) if planned else None
        try:
            context_blocks, stage["ctx"] = ctx_job.result(timeout=CONTEXT_BUDGET_S)
        except Exception as error:  # noqa: BLE001 - never a silent loss: the reply still goes out and the miss is logged
            from logging_util import logger
            logger.warning(component="CHAT", operation="context_stage", error=error, user_id=user_id, fallback_action="replying_without_personal_context")
            context_blocks, stage["ctx"] = [], CONTEXT_BUDGET_S * 1000
        if rag_job is not None:
            try:
                evidence_results, stage["rag"] = rag_job.result(timeout=RAG_BUDGET_S)
            except Exception as error:  # noqa: BLE001 - optional enrichment: the reply says no outside evidence was found
                from logging_util import logger
                logger.warning(component="RAG", operation="hybrid_search_budget", error=error, user_id=user_id, fallback_action="using_empty_evidence")
                evidence_results, stage["rag"] = [], RAG_BUDGET_S * 1000
        timings["rag_ms"] = stage.get("rag", 0.0)
        # The model gets the same three sources the screen shows, each trimmed: more only slows the answer. Only pages whose title is about what
        # was asked count, so a screening question never shows (or leans on) a page that matched one stray word.
        shown_rows = shown_evidence(evidence_results, about=query_expand.expand(query) if query else "")
        evidence_context = build_evidence_context(shown_rows, max_chars=1200)
        try:  # audit trail only for now: the model still receives the same context blocks
            package_audit_meta = package_audit(build_package(
                plan=plan_task(user_message, has_health_topic=bool(query)), safety=safety_payload(safety),
                personal_facts=[f.to_dict() for f in turn.facts if f.experiencer == "self"], evidence=evidence_results))
        except Exception as error:  # noqa: BLE001 - never let the audit trail break a reply
            from logging_util import logger
            logger.warning(component="CHAT", operation="evidence_package", error=error, fallback_action="no_audit_trail")

        recent_block = conversation_block(state.history)
        if planned:
            thread_state = (thread_job.result()[0] or {}) if thread_job is not None else {}
            cards = orbit_cards(turn, state.history) if turn.route == "orbit" else []
            plan = talk_plan.make_plan(
                user_message, relationship=turn.route == "orbit" or "mind" in turn.topics, hint=state.need_hint, prev=thread_state,
                user_turns=1 + sum(1 for r in state.history if r.get("role") == "user"),
                # "log" means the person is handing over numbers (sleep, water, steps, a weight). A symptom is an event too, but it is a worry to talk about,
                # not a log: treating it as one made the model only say "noted" to "I have a headache".
                has_log=bool(turn.log.metrics or turn.log.is_daily_log), has_fact=any(f.assertion == "present" and f.experiencer == "self" for f in turn.facts),
                card=bool(cards), kind=turn.follow.kind,
                lang="hinglish" if is_hinglish(user_message) else "en", style=person_model.support_style(supabase, user_id))
        style = style_job.result()[0] or ""
        mind, harbor_block = mind_support_block(turn), safe_harbor.model_block(turn.harbor)
        # Everything the prompt adds is kept under one budget (chat_pipeline.PROMPT_BUDGET): the safety lines and the setup voice never go; the
        # lowest-priority context (evidence, patterns, trends, newest values, then open threads and the person model) goes first, and the
        # recent conversation is trimmed oldest first, never below four lines.
        kept = fit_blocks([
            ("safety", safety_instruction(safety), 0), ("mind", mind, 0), ("harbor", harbor_block, 0), ("setup_style", style, 1),
            ("state", state_block(turn.facts, turn.history_facts), 2),
            ("answers", follow_up.answers_block(turn.follow), 0),
            (RECENT, ("RECENT CONVERSATION (oldest first):\n" + recent_block) if recent_block else "", 3),
            *context_blocks,
            *(orbit_blocks(turn, state.history, cards) if turn.route == "orbit" else []),
            ("plan", plan.prompt() if plan else "", 1),
            ("thread", thread_note.block(thread_state) if plan else "", 2),
            ("thread_instr", thread_note.instruction(thread_state) if plan and thread_note.eligible(turn) else "", 2),
            ("evidence", evidence_context, 11),
            ("playbook", _playbook_block(user_message, turn), 12),
        ])
        try:
            state.people = people_job.result(timeout=CONTEXT_BUDGET_S) or {}
        except Exception:  # noqa: BLE001
            state.people = {}
        memory_context = "\n\n".join(kept[n] for n in _MEMORY_ORDER if n in kept)
        mask = lambda text: name_privacy.mask(text, state.people)   # noqa: E731 - the outside AI sees [PARTNER], the person reads Ashmit
        conversation_context = "\n\n".join(kept[n] for n in ("thread", RECENT, "state") if n in kept)
        evidence_context = kept.get("evidence", "")
        pattern_cards = kept.get("pattern_cards", "")
        if "open_threads" in kept:
            defer(open_threads.mark_shown, supabase, user_id)   # asked about once; not again for a day
        # What the person said about themselves is saved while the model thinks (the model only PROPOSES more events afterwards).
        rule_job = submit_io(settled, persist_chat_events, supabase, user_id, user_message_id, state.rule_events, persist=persist_events, fresh=state.fresh) if state.rule_events else None
        t0 = perf_counter()
        sent_memory, sent_conversation = mask(memory_context), mask(conversation_context)
        token = None
        if stream is not None and reply_stream.can_stream(plan):
            # Only model replies stream, and only through the sentence checks (reply_stream.py); the whole-reply checks below still decide the saved text.
            stream.configure(reply_stream.SentenceGuard(people=state.people, user_message=user_message, orbit=turn.route == "orbit", one_question=reply_stream.plan_allows_questions(plan),
                                                        instructions=SYSTEM_INSTRUCTION))
            token = ai_provider.reply_stream.set(stream)
        try:
            ai_result = ask_bubbles(
                mask(user_message),
                memory_context=sent_memory,
                evidence_context=evidence_context,
                safety_context="\n\n".join(filter(None, [kept.get("safety", ""), response_style_instruction(turn.country),
                                                           chat_answers.model_hint(user_message), kept.get("setup_style", ""), kept.get("mind", ""), kept.get("harbor", ""),
                                                           kept.get("orbit", ""), pattern_cards, kept.get("answers", ""), kept.get("plan", ""), kept.get("thread_instr", ""), kept.get("playbook", "")])),
                conversation_context=sent_conversation,
            )
        finally:
            if token is not None:
                ai_provider.reply_stream.reset(token)
        if state.people and not is_degraded(ai_result):   # put the names back before anything is checked, saved or shown
            ai_result.response = name_privacy.unmask(ai_result.response, state.people)
            for event in ai_result.health_events:
                for field_name in ("name", "symptom", "details", "notes", "evidence_span"):
                    value = getattr(event.extracted_data, field_name, None)
                    if isinstance(value, str):
                        setattr(event.extracted_data, field_name, name_privacy.unmask(value, state.people))
        stage["ai"] = _ms(t0)
        timings["ai_ms"] = stage["ai"]
        post_started = perf_counter()
        if is_degraded(ai_result):
            ai_events = []
        else:
            ai_events = ai_result.health_events
            sentiment = ai_result.sentiment
            model_note = ai_result.thread_note

        t0 = perf_counter()
        reconciled = reconcile_ai_events(ai_events, turn, state.rule_events, user_message_id)
        proposed_saved = persist_chat_events(supabase, user_id, user_message_id, reconciled, persist=persist_events, fresh=state.fresh)
        rule_saved = (rule_job.result()[0] or []) if rule_job is not None else []
        persisted = rule_saved + proposed_saved
        if persisted and safety.state == "NO_REDFLAG" and not turn.conflicts:
            ai_done = event_autosave.autosave(supabase, user_id, persisted, defer)
        else:
            ai_done = {"saved": [], "ask": []}
        pending_events = ai_done["ask"]
        timings["events_ms"] = _ms(t0)
        if is_degraded(ai_result):
            response_text = ai_failed_reply(turn, name=name, saved_events=len(ai_done["saved"]), status_note=event_autosave.status_note(ai_done["saved"], ai_done["ask"]))
        else:
            response_text = strip_attribution(normalize_response(ai_result.response))
            # Output guard: a medicine amount or schedule never reaches the user, whatever the model wrote (the no-dosing rule).
            response_text, _dose_removed = scrub_doses(response_text)
            if scope_guard.leaked(response_text, SYSTEM_INSTRUCTION):   # code, or the model's own instructions: neither reaches the person
                response_text = scope_guard.decline(user_message, hinglish=is_hinglish(user_message))
            response_text, _orbit_removed, plan_issues = talk_plan.finish(response_text, plan, user_message, orbit=turn.route == "orbit")   # one question, no verdicts, the fixed balance line when asked
            _issues = lint(response_text, user_message=user_message, grounding=memory_context + "\n" + conversation_context + "\n" + evidence_context) + (["dose_removed"] if _dose_removed else []) + [f"orbit_removed_{c}" for c in _orbit_removed] + [f"plan_{c}" for c in plan_issues]
            if _issues:
                from logging_util import logger
                logger.warning(component="CHAT", operation="reply_lint", error=None, user_id=user_id, context={"issues": _issues},
                               fallback_action="reply_sent")
            if safety.state == "URGENT" and not re.search(r"today|doctor|clinician|urgent[- ]care|emergency", response_text, re.I):
                response_text += "\n\nPlease speak to a clinician or an urgent-care service today."   # a soft tone can never drop the call to action
            note = contradiction_note(turn.conflicts)
            if note:
                response_text += "\n\n" + note
            if ai_done["saved"]:
                response_text += "\n\n" + event_autosave.status_note(ai_done["saved"], [])   # the cards below ask about the rest
            elif state.rule_events and not persisted:
                off_text = event_autosave.off_note(supabase, user_id)   # typed things Bubbles could log, but saving from chat is off: said once in a while
                if off_text:
                    response_text += "\n\n" + off_text

    if turn.follow.screen == "low_mood" and turn.route in ("ai", "orbit") and safety.level != "RED":
        response_text += "\n\n" + follow_up.support_note(turn.country)   # fixed words: there when the model answers, fails or is not allowed

    if not state.consent_required and turn.harbor.tier == 0 and safety.level != "RED":
        defer(event_autosave.mark_tension_day, supabase, user_id, user_message)   # "a big fight with my boyfriend" marks the day for their own sleep and mood patterns

    # ---- 2b. a plainly stated weight or height is saved now, so every screen shows it without a Save tap
    if not state.consent_required and turn.route not in ("correction", "safe_harbor") and safety.level != "RED":
        from body_stats import auto_save_body_stats
        saved_notes = auto_save_body_stats(supabase, user_id, user_message, persisted)
        if saved_notes:
            response_text += "\n\n" + " ".join(saved_notes)

    # ---- 3. save the reply (+ retract a wrong warning when the user corrected us)
    correction_payload = None
    safety_dict = safety_payload(safety, country=turn.country)
    kind = reply_kind(turn.route)
    evidence_ids = [row.get("chunk_id") for row in evidence_results if row.get("chunk_id")]
    metadata = stored_metadata(kind=kind, user_message_id=user_message_id, safety=safety_dict, events=persisted,
                               evidence_ids=evidence_ids, conflicts=turn.conflicts, trace=semantic_trace(turn), package=package_audit_meta)
    if state.consent_required:
        metadata["consent_required"] = True   # so the card survives a replay and a reload
    suggestions = suggestions_for(turn, consent_required=state.consent_required, reply=response_text)
    metadata["suggestions"] = suggestions
    blocks = rich_blocks.build(supabase, user_id, route=turn.route, safety_level=safety.level, harbor_tier=turn.harbor.tier, consent_required=state.consent_required,
                               user_message=user_message, reply=response_text, pending_events=pending_events, evidence_count=len(shown_rows),
                               tz_offset_minutes=request_tz())
    if blocks:
        metadata["blocks"] = blocks   # built from the database, stored with the reply so a reload shows the same
    if plan is not None:
        metadata["plan"] = {**plan.to_meta(), **({"issues": plan_issues} if plan_issues else {})}   # what the reply was meant to do, never any words
    if turn.brain and turn.route in brain.ROUTES:
        metadata["brain"] = {"key": turn.brain["key"], "route": turn.route}   # so a thumbs on this reply teaches Bubbles which local answers help this person
    # Safe Harbor: the resources and choices travel with the reply (and are stored with it, so a reload and a retry show the same); a crisis reply that
    # was followed by the numbers for being unsafe at home carries them too. Stored harbor replies are also what keeps these turns out of the model's context.
    harbor_shown = None
    if turn.route == "safe_harbor" or (turn.route == "emergency" and turn.harbor.tier >= 2):
        harbor_shown = safe_harbor.payload(turn.harbor, explicit=turn.route == "emergency")
        metadata["harbor"] = {**harbor_shown, "lang": turn.harbor.lang, "child": turn.harbor.child_at_risk}
    bubbles_message_id = _persist_chat_message(
        user_id=user_id, conversation_id=state.conversation_id, role="bubbles", content=response_text, metadata=metadata,
    )
    if turn.harbor.step or turn.harbor.pause_partner_signals:
        # After the reply is saved (a retry then replays it and never gets here twice): the conversation's Safe Harbor state and the person's flag.
        safe_harbor.record(supabase, user_id, state.conversation_id, user_message_id, turn.harbor, keep_voice=turn.route == "safe_harbor", ctx=state.harbor_ctx)
    if turn.route == "correction":
        outcome = apply_correction(supabase, user_id=user_id, conversation_id=state.conversation_id, correction=turn.correction,
                                   correction_message_id=bubbles_message_id, history=state.history)
        rejected_ids, kept_ids = [], []
        try:
            rows = (supabase.table("extracted_health_events").select("id,extraction_status")
                    .eq("user_id", user_id).eq("message_id", turn.correction.reject_user_message_id or "").execute().data or [])
            rejected_ids = [str(r["id"]) for r in rows if r.get("extraction_status") == "rejected"]
            kept_ids = [str(r["id"]) for r in rows if r.get("extraction_status") != "rejected"]
        except Exception:
            pass
        correction_payload = {
            "retracted_message_id": turn.correction.retract_message_id if outcome.get("retracted_message") else None,
            "concepts": [display_name(c) for c in turn.correction.concepts],
            "retracted_event_ids": rejected_ids, "kept_event_ids": kept_ids,
        }
        safety_dict = safety_payload(safety, correction=correction_payload if correction_payload["retracted_message_id"] else None, country=turn.country)
    # A log line tied to a user id must not say that someone told Bubbles they were hurt: Safe Harbor turns are logged as plain "deterministic" ones.
    if turn.harbor.tier == 0 and turn.facts:
        defer(open_threads.observe, supabase, user_id, turn.facts, safety.state)   # a strong or recurring symptom becomes a thread; "better now" or an urgent turn closes it
    if turn.route in _LEARNING_ROUTES and turn.harbor.tier == 0 and safety.state == "NO_REDFLAG":
        defer(person_model.observe_turn, supabase, user_id, user_message, request_tz() or 0)   # how and when they write, never the words; not for safety turns
    if plan is not None and thread_note.eligible(turn):
        defer(_keep_thread, user_id, state.conversation_id, thread_state, plan, user_message, model_note, state.people, cards, turn.topics,
              "orbit" if (turn.route == "orbit" or state.mode == "orbit") else "talk", state.need_hint, state.history)   # the note for this talk, after the reply is out
        if plan.need in talk_plan.RELATIONSHIP_NEEDS and plan.sure and plan.need != "decide":
            defer(person_model.observe_support, supabase, user_id, plan.need, plan.chosen)   # how they like to be supported: a fixed note, never the words
    defer(_after_turn, state.conversation_id, user_id, "deterministic" if (harbor_shown or turn.harbor.deterministic) else turn.route, safety.state, len(persisted), timings)
    try:
        ops_telemetry.note(**{f"stage_{name}_ms": ms for name, ms in stage.items()}, stage_post_ms=_ms(post_started))
    except Exception:  # noqa: BLE001 - telemetry never interrupts a reply
        pass

    payload = {
        "response": response_text,
        "memory_saved": state.memory_saved,
        "sentiment": sentiment,
        "kind": kind,
        "safety": safety_dict,
        "health_events": persisted,
        "health_event_ids": [e["id"] for e in persisted],
        "conflicts": turn.conflicts[:5],
        "message_id": bubbles_message_id,
        "user_message_id": user_message_id,
        "consent_required": state.consent_required,
        "suggestions": suggestions,
        **({"blocks": blocks} if blocks else {}),
        "consent_ask": consent_ask["ask"] if state.consent_required else False,
        "conversation_id": state.conversation_id,
        "user_id": state.user.id,
        "evidence": [
            {
                "chunk_id": row.get("chunk_id"),
                "title": row.get("title"),
                "source_name": row.get("source_name"),
                "source_url": row.get("source_url"),
                "publisher": row.get("publisher"),
                "evidence_level": row.get("evidence_level"),
                "fused_score": row.get("fused_score"),
                "source_type": "external_knowledge",
            }
            for row in shown_rows
        ],
    }
    if harbor_shown:
        payload["harbor"] = harbor_shown
    if plan and not harbor_shown:
        payload["plan"] = {k: v for k, v in plan.to_meta().items() if k in ("need", "stage", "chosen", "sure")}   # the line under a Heart-to-heart reply: how this moment was read
    if _debug_trace_enabled():
        payload["debug"] = {"route": turn.route, "timings_ms": timings, "trace": semantic_trace(turn),
                            "facts": [f.to_dict(include_text=True) for f in turn.facts][:40]}
    return payload


# An urgent message never waits behind other people's replies: the deterministic triage reads it first (no model, no database) and a RED one
# gets threads of its own. The reply itself is decided exactly as for any other message.
_urgent_pool = ThreadPoolExecutor(max_workers=20, thread_name_prefix="chat-urgent")


async def _on_thread(urgent: bool, fn, *args):
    if not urgent:
        return await run_in_threadpool(fn, *args)
    return await asyncio.get_running_loop().run_in_executor(_urgent_pool, contextvars.copy_context().run, fn, *args)


@app.post("/chat")
async def chat(
    request: ChatRequest,
    background: BackgroundTasks,
    authorization: str | None = Header(default=None)
):
    def respond():
        user = get_authenticated_user(authorization)
        user_id = _chat_gate(user, request)
        state = _chat_prepare(user, user_id, request)
        return _chat_respond(state, background.add_task)

    return await _on_thread(assess_safety(request.message).level == "RED", respond)


def _sse(event: str, data: Any) -> str:
    return f"event: {event}\ndata: {json.dumps(data, ensure_ascii=False, default=str)}\n\n"


_SENTENCE_PIECE = re.compile(r"[^.!?\n]*[.!?]*\s*")


def _delta_chunks(text: str) -> list[str]:
    """The finished (already scrubbed and checked) reply cut after each sentence, so that joining the pieces gives the reply back exactly."""
    return [piece for piece in _SENTENCE_PIECE.findall(text or "") if piece]


# The replies being written for open streams. Bounded: a burst waits its turn here (the stream sends pings meanwhile).
_stream_pool = ThreadPoolExecutor(max_workers=REQUEST_THREADS, thread_name_prefix="chat-stream")


@app.post("/chat/stream")
async def chat_stream(request: ChatRequest, authorization: str | None = Header(default=None)):
    """POST /chat as server-sent events: ``meta`` the moment the safety gate is known, ``delta`` pieces of the finished reply, ``done`` (the
    same JSON /chat returns) or ``error``. Sign-in, rate limit and the gate run before the stream opens, so their errors are ordinary
    HTTP errors. Text is streamed only after the whole reply passed the dose scrubber and the other output checks: no raw model output
    is ever sent. Deterministic routes (emergency, daily log, consent card...) send ``meta`` and ``done`` only. Its api telemetry event is
    written when the reply is finished (not when the stream opens), with every stage time and the whole duration, like /chat's.
    While the model thinks, an open stream holds no request thread: many people waiting does not stop other requests."""
    started = perf_counter()

    def prepare():
        user = get_authenticated_user(authorization)
        user_id = _chat_gate(user, request)
        return user_id, _chat_prepare(user, user_id, request), contextvars.copy_context()

    urgent = assess_safety(request.message).level == "RED"
    user_id, state, ctx = await _on_thread(urgent, prepare)
    result: dict[str, Any] = {}
    loop = asyncio.get_running_loop()
    pieces: "asyncio.Queue[str | None]" = asyncio.Queue()

    def put(piece: str | None) -> None:
        try:
            loop.call_soon_threadsafe(pieces.put_nowait, piece)
        except RuntimeError:   # the server is shutting down: nobody is reading
            pass

    live = reply_stream.ReplyStream(put)

    def work() -> None:
        try:
            result["payload"] = _chat_respond(state, lambda fn, *args: chat_concurrency.submit_io(fn, *args), live)
        except HTTPException as error:
            result["error"] = {"status": error.status_code, "detail": error.detail}
        except Exception as error:  # noqa: BLE001
            from logging_util import logger
            logger.error(component="CHAT", operation="stream_reply", error=error, user_id=user_id, fallback_action="error_event")
            result["error"] = {"status": 500, "detail": "Something went wrong. Please try again."}
        finally:
            try:
                if live.committed and "payload" in result:
                    ops_telemetry.note(stream_first_ms=(live.first_piece_at or 0) * 1000, stream_replaced=not live.matches(result["payload"]["response"]))
                _emit_api_event("POST", "/chat/stream", (result.get("error") or {}).get("status", 200), round((perf_counter() - started) * 1000, 1))
            except Exception:  # noqa: BLE001 - telemetry never holds a reply back
                pass
            put(None)   # wakes the reader at once when the reply is finished

    # Started before the response exists: a person who closes the tab still gets the reply saved, and the request is always counted.
    (_urgent_pool if urgent else _stream_pool).submit(ctx.run, work)

    async def events():
        yield _sse("meta", state.meta())
        while True:
            try:
                piece = await asyncio.wait_for(pieces.get(), timeout=10)   # a checked sentence, as soon as the model finishes it
            except TimeoutError:
                yield ": ping\n\n"   # keeps proxies from closing a quiet connection while the model thinks
                continue
            if piece is None:
                break
            yield _sse("delta", {"text": piece})
        if "error" in result:
            yield _sse("error", result["error"])
            return
        payload = result["payload"]
        if not live.committed and not state.deterministic and state.early is None:
            for piece in _delta_chunks(payload["response"]):   # no live stream (a provider that cannot stream, a plan that needs the whole reply): cut after the checks
                yield _sse("delta", {"text": piece})
        replaced = live.committed and not live.matches(payload["response"])
        yield _sse("done", {**payload, "replace": True} if replaced else payload)   # same JSON as /chat; "replace" only when the screen must swap the streamed text

    return StreamingResponse(events(), media_type="text/event-stream",
                             headers={"Cache-Control": "no-store", "X-Accel-Buffering": "no", "Connection": "keep-alive"})


# --------------------------------------------------
# PERSONAL MEMORY / PROFILE DIAGNOSTICS
# --------------------------------------------------

@app.get("/memory/diagnostics")
def memory_diagnostics_api(authorization: str | None = Header(default=None)):
    user = get_authenticated_user(authorization)
    return {"status":"success","memory":memory_diagnostics(str(user.id))}

@app.get("/chat/history")
def chat_history_api(authorization: str | None = Header(default=None), limit: int = Query(10, ge=1, le=50),
                     before: str | None = Query(None, max_length=40)):
    """Recent conversations, newest first. ``before`` (an ISO time, the oldest ``updated_at`` already shown) pages to older ones."""
    user = get_authenticated_user(authorization)
    user_id = str(user.id)
    if before:
        try:
            datetime.fromisoformat(before.replace("Z", "+00:00"))
        except ValueError:
            raise HTTPException(status_code=400, detail="before must be an ISO date and time")
    try:
        # Get conversations with message count
        query = (supabase.table("chat_conversations")
                 .select("id,title,created_at,updated_at")
                 .eq("user_id", user_id))
        if before:
            query = query.lt("updated_at", before)
        conversations = query.order("updated_at", desc=True).limit(limit + 1).execute().data or []
        has_more = len(conversations) > limit
        conversations = conversations[:limit]

        # One round trip for every count (chat_counts.py); it was one query per conversation, up to 50.
        counts = message_counts(supabase, user_id, [c["id"] for c in conversations])
        for conv in conversations:
            conv["message_count"] = counts.get(str(conv["id"]), 0)

        # Heart-to-heart threads are marked when they start (see /chat); the rest are ordinary talk. One read for the whole page.
        try:
            orbit_ids = doc_store.get_many(supabase, user_id, "conversation_mode", [str(c["id"]) for c in conversations])
        except Exception:  # noqa: BLE001 - a missing label must never hide the history
            orbit_ids = {}
        for conv in conversations:
            conv["mode"] = "orbit" if (orbit_ids.get(str(conv["id"])) or {}).get("mode") == "orbit" else "talk"

        return {"conversations": conversations, "has_more": has_more}
    except Exception as e:
        from logging_util import logger
        logger.error(
            component="CHAT",
            operation="history",
            error=e,
            user_id=user_id,
            context={"limit": limit},
            fallback_action="returning_empty_list",
        )
        # `degraded` lets the UI say "history is unavailable" instead of pretending the user has no conversations
        return {"conversations": [], "has_more": False, "degraded": True}

@app.get("/chat/conversations/{conversation_id}/messages")
def chat_conversation_messages_api(
    conversation_id: str,
    authorization: str | None = Header(default=None),
    limit: int = Query(100, ge=1, le=200),
    before: str | None = Query(None, max_length=40),
):
    """Owner-scoped read of one conversation's latest messages, oldest first. `before` (an ISO time) pages to older ones."""
    user = get_authenticated_user(authorization)
    user_id = str(user.id)
    # Same ownership gate as /chat: 400 for a malformed id, 404 for anyone else's conversation.
    _ensure_conversation(user_id, conversation_id, "")
    return _conversation_messages(user_id, conversation_id, limit, before)


def _conversation_messages(user_id: str, conversation_id: str, limit: int, before: str | None = None) -> dict:
    query = (supabase.table("chat_messages")
             .select("id,role,content,created_at,metadata")
             .eq("conversation_id", conversation_id)
             .eq("user_id", user_id))
    if before:
        try:
            datetime.fromisoformat(before.replace("Z", "+00:00"))
        except ValueError:
            raise HTTPException(status_code=400, detail="before must be an ISO date and time")
        query = query.lt("created_at", before)
    rows = query.order("created_at", desc=True).limit(limit + 1).execute().data or []
    has_more = len(rows) > limit
    rows = rows[:limit]
    overlay_event_status(supabase, user_id, [r["metadata"]["health_events"] for r in rows
                                             if isinstance(r.get("metadata"), dict) and isinstance(r["metadata"].get("health_events"), list)])
    def _message(row: dict) -> dict:
        meta = row.get("metadata") if isinstance(row.get("metadata"), dict) else {}
        safety = meta.get("safety") if isinstance(meta.get("safety"), dict) else {}
        out = {
            "id": str(row.get("id")),
            "role": row.get("role"),
            "content": repair_text(row.get("content")) if row.get("role") == "bubbles" else row.get("content") or "",
            "created_at": row.get("created_at"),
            "safety_level": safety.get("level"),
        }
        if safety:
            # The persisted safety object keeps the original level and text for audit; `retracted` tells the UI to
            # render a withdrawn warning calmly after a reload.
            out["safety"] = {
                "level": safety.get("level"), "state": safety.get("state"), "reasons": safety.get("reasons") or [],
                "retracted": safety.get("retracted") is True, "retracted_at": safety.get("retracted_at"),
                "retracted_by_message_id": safety.get("retracted_by"),
                **({"call": safety["call"]} if isinstance(safety.get("call"), list) else {}),
            }
        if meta.get("kind"):
            out["kind"] = meta.get("kind")
        if isinstance(meta.get("health_events"), list):
            out["health_events"] = meta["health_events"]
            if isinstance(meta.get("health_events_more"), int):
                out["health_events_more"] = meta["health_events_more"]   # cards beyond the stored cap: the UI says "N more"
        if meta.get("consent_required") is True:
            out["consent_required"] = True
        if isinstance(meta.get("harbor"), dict):
            out["harbor"] = {k: v for k, v in meta["harbor"].items() if k in ("tier", "mode", "step", "resources", "actions")}   # a reload shows the same Safe Harbor reply
        if rich_blocks.stored(meta):
            out["blocks"] = rich_blocks.stored(meta)
        return out

    return {
        "status": "success",
        "conversation_id": conversation_id,
        "messages": [_message(row) for row in reversed(rows)],
        "has_more": has_more,
    }


@app.get("/chat/latest")
def chat_latest_api(authorization: str | None = Header(default=None), limit: int = Query(100, ge=1, le=200)):
    """The conversation with the newest message, with its latest messages: what Talk opens on. One owner-scoped read of the newest message first."""
    user = get_authenticated_user(authorization)
    user_id = str(user.id)
    try:
        newest = (supabase.table("chat_messages").select("conversation_id").eq("user_id", user_id)
                  .order("created_at", desc=True).limit(1).execute().data or [])
        if not newest:
            return {"status": "success", "conversation": None, "messages": [], "has_more": False}
        conversation_id = str(newest[0]["conversation_id"])
        conv = (supabase.table("chat_conversations").select("id,title,created_at,updated_at")
                .eq("id", conversation_id).eq("user_id", user_id).limit(1).execute().data or [])
    except Exception as error:  # noqa: BLE001
        from logging_util import logger
        logger.error(component="CHAT", operation="chat_latest", error=error, user_id=user_id, fallback_action="degraded")
        return {"status": "success", "conversation": None, "messages": [], "has_more": False, "degraded": True}
    payload = _conversation_messages(user_id, conversation_id, limit)
    payload["conversation"] = conv[0] if conv else {"id": conversation_id, "title": None}
    payload.pop("conversation_id", None)
    return payload

def resolve_display_name(setup_name: object, profile_name: object, auth_name: object) -> str | None:
    """The one name every screen shows: what the person last told Bubbles in setup/settings, else the profile row, else the sign-up name."""
    for candidate in (setup_name, profile_name, auth_name):
        if isinstance(candidate, str) and candidate.strip():
            return candidate.strip()[:40]
    return None


@app.get("/profile")
def profile_api(authorization: str | None = Header(default=None)):
    import context_engine
    import doc_store
    user = get_authenticated_user(authorization)
    sync_profile_from_auth(user)
    uid = str(user.id)
    from parallel import together

    def read_row():
        try:
            return supabase.table("profiles").select("*").eq("id", uid).limit(1).execute().data or []
        except Exception:
            return []

    def read_docs():
        try:
            return doc_store.get_pairs(supabase, uid, [("experience", "main"), ("profile", "me")])
        except Exception:
            return {}
    rows, docs = together(read_row, read_docs)   # two independent reads, side by side
    meta = getattr(user, "user_metadata", {}) or {}
    profile = dict(rows[0]) if rows else {"id": uid}
    setup_name = (docs.get(("experience", "main")) or {}).get("name")
    body = docs.get(("profile", "me")) or {}
    name = resolve_display_name(setup_name, profile.get("display_name"), meta.get("display_name") or meta.get("full_name") or meta.get("name"))
    if name and name != profile.get("display_name"):
        # The profile row fell behind what the person told Bubbles: bring it up to date once, so every other reader agrees.
        profile["display_name"] = name
        try:
            supabase.table("profiles").upsert({"id": uid, "display_name": name}, on_conflict="id").execute()
            chat_cache.forget_user(uid)
            context_engine.forget_profile(uid)
        except Exception:
            pass
    # Height and gender may live only in the body profile (chat, setup); show the saved value rather than a blank.
    if profile.get("height_cm") is None and isinstance(body.get("height_cm"), (int, float)):
        profile["height_cm"] = body["height_cm"]
    return {"profile": profile}


# --------------------------------------------------
# LONGITUDINAL PATTERNS + WEEKLY INSIGHTS
# --------------------------------------------------

class PatternAnalysisRequest(BaseModel):
    days: int = 30


def _recall_text(user_id: str, message: str, account_name: str | None) -> str:
    """"What's my boyfriend's name?": answered from what the person told Bubbles (no model, no consent question). Never raises."""
    try:
        from memory_retrieval import fetch_memory_rows
        from people_memory import recall_reply, recall_target
        facts = []
        for row in fetch_memory_rows(user_id):
            data = row.get("structured_data") if isinstance(row.get("structured_data"), dict) else {}
            if data.get("source") == "explicit_user_statement" and row.get("verification_status") not in {"rejected", "superseded"}:
                facts.append({"key": data.get("key"), "value": data.get("value"), "relation": data.get("relation")})
        return recall_reply(recall_target(message) or "name", facts, account_name=account_name)
    except Exception as error:  # noqa: BLE001
        from logging_util import logger
        logger.warning(component="CHAT", operation="recall", error=error, fallback_action="generic_reply")
        return "I couldn't look that up just now. Ask me again in a moment?"


def _fitness_text(user_id: str, message: str) -> str:
    """Deterministic Fitness answer for chat (no model). Never raises."""
    try:
        from fitness_chat import reply as fitness_reply
        return fitness_reply(supabase, user_id, message)
    except Exception as error:  # noqa: BLE001
        from logging_util import logger
        logger.warning(component="FITNESS_CHAT", operation="reply", error=error, fallback_action="generic_reply")
        return "I couldn't look that up right now. You can find it under Fitness in the menu."


# One request may need the same events for several parts (the Today bundle asks for the brief, the week and the living map). While a request
# holds a memo, a read that a longer earlier read already covers is answered from it instead of asking the database again.
_EVENT_MEMO: contextvars.ContextVar[dict | None] = contextvars.ContextVar("event_memo", default=None)


def _memoised_events(user_id: str, days: int) -> list[dict] | None:
    memo = _EVENT_MEMO.get()
    if memo is None:
        return None
    for (uid, have_days), rows in memo.items():
        if uid == user_id and have_days >= days:
            cutoff = (datetime.now(timezone.utc) - timedelta(days=days)).isoformat()
            return [dict(r) for r in rows if str(r.get("ingested_at") or r.get("created_at") or "") >= cutoff]   # the recording time, as the database filtered on
    return None


_STATE_MEMO: contextvars.ContextVar[dict | None] = contextvars.ContextVar("state_memo", default=None)


def _get_user_health_events(user_id: str, days: int = 30) -> list[dict]:
    days = max(1, min(days, 730))
    held = _memoised_events(user_id, days)
    if held is not None:
        return held
    cutoff = (datetime.now(timezone.utc) - timedelta(days=days)).isoformat()
    try:
        result = (
            supabase
            .table("extracted_health_events")
            .select("id, event_type, extracted_data, confidence, created_at, user_confirmed, extraction_status")
            .eq("user_id", user_id)
            .gte("created_at", cutoff)
            .order("created_at", desc=True)
            .limit(1000)
            .execute()
        )
        rows = list(result.data or [])
        # Analytics date events by created_at (when they were recorded). A log written about yesterday carries its own
        # date, so use that as the event's moment and keep the recording time as ingested_at.
        for row in rows:
            try:
                moment = event_moment(row)
                if moment and row.get("created_at") and moment.isoformat() != row["created_at"]:
                    row["ingested_at"] = row["created_at"]
                    row["created_at"] = moment.isoformat()
            except Exception:
                continue
        memo = _EVENT_MEMO.get()
        if memo is not None:
            memo[(user_id, days)] = [dict(r) for r in rows]   # copies, so a caller changing its rows cannot change what the next part is given
        return rows
    except Exception as error:
        from logging_util import logger
        logger.error(
            component="HEALTH_EVENT",
            operation="get_user_health_events",
            error=error,
            user_id=user_id,
            context={"days": days, "cutoff": cutoff},
            fallback_action="returning_empty_events",
        )
        return []


@app.get("/insights/weekly", response_model=WeeklyInsightsResponse)
def weekly_insights(
    authorization: str | None = Header(default=None),
):
    user = get_authenticated_user(authorization)
    events = _get_user_health_events(str(user.id), days=30)
    insights_data = build_weekly_insights(events)
    return WeeklyInsightsResponse(insights=WeeklyInsightsData(**weekly_insights_response_shape(insights_data)))


@app.post("/patterns/analyze")
def pattern_analysis(
    request: PatternAnalysisRequest,
    authorization: str | None = Header(default=None),
):
    user = get_authenticated_user(authorization)
    days = max(1, min(request.days, 365))
    events = _get_user_health_events(str(user.id), days=days)
    return {
        "status": "success",
        "analysis": analyze_patterns(events, days=days),
    }


TODAY_TRACKERS = ("cycle", "sleep", "mood", "activity", "hydration", "nutrition")


@app.get("/today")
def today_bundle(authorization: str | None = Header(default=None), days: int = Query(default=14, ge=1, le=90)):
    """Everything Today shows in one call. Each part is read side by side and fails alone: a part that could not be read is null
    (a gap), never a guess. The old per-part routes stay for other screens. The health events the brief, the week and the living map all
    need are read once. ponytail: no server cache yet; add a per-user TTLCache invalidated on writes if the load test asks for it."""
    import association_insights
    import association_loader
    import orbit
    import today_brief
    from health_logs import DOMAINS, list_domain
    from parallel import together

    user = get_authenticated_user(authorization)
    uid = str(user.id)

    def safe(job):
        def run():
            try:
                return job()
            except Exception:  # noqa: BLE001 - one broken part must not blank Today
                return None
        return run

    def tracker(slug):
        return safe(lambda: list_domain(supabase, slug, DOMAINS[slug], uid, 365 if slug == "cycle" else 30))

    token, state_token = _EVENT_MEMO.set({}), _STATE_MEMO.set({})
    try:
        with doc_store.remember_reads():
            _get_user_health_events(uid, 30)   # once, before the parts fan out; the parts below take their window from it
            parts = together(
                *[tracker(slug) for slug in TODAY_TRACKERS],
                safe(lambda: list_domain(supabase, "visits", DOMAINS["visits"], uid, 365)),
                safe(lambda: intelligence_brief(InteractionRequest(days=days), authorization).model_dump()["brief"]),
                safe(lambda: weekly_insights(authorization).model_dump()["insights"]),
                safe(lambda: living_signal_map(authorization, 14).model_dump()["map"]),
                safe(lambda: __import__("deficiency_api").load(supabase, uid)),
                safe(lambda: profile_api(authorization)),
                safe(lambda: orbit.home(supabase, uid)),
                safe(lambda: __import__("prediction_api").run(supabase, uid)),   # the self-checking loop runs by itself each time Today opens
                safe(lambda: __import__("inspector").today(supabase, uid, request_tz())),   # "For you": the first open of a day runs the cheap steps inline
                safe(lambda: __import__("loop_api").shortcuts_for_today(supabase, uid, request_tz())),   # one-tap "repeat yesterday" and "your usual"
                safe(lambda: __import__("calm_api").evening_line(supabase, uid, request_tz())),   # the bedtime Bubbles knows, only in the evening
            )
    finally:
        _EVENT_MEMO.reset(token)
        _STATE_MEMO.reset(state_token)
    n = len(TODAY_TRACKERS)
    trackers = dict(zip(TODAY_TRACKERS, parts[:n]))
    visits, brief, weekly, living, nudges, profile, orbit_home, learned, inbox, shortcuts, calm = parts[n:]
    cached = association_loader.cached(uid)   # never waits: an empty cache simply means no pattern line today
    lines = association_insights.chat_lines(cached) if cached else []
    waiting = bool(orbit_home and (orbit_home.get("question") or {}).get("answered") is False)
    lede = today_brief.pick(uid=uid, day=user_today().isoformat(), association=lines[0] if lines else None, orbit_waiting=waiting,
                           learned=((learned or {}).get("today") or [None])[0])
    return {"status": "success", "lede": lede, "trackers": trackers, "visits": visits, "brief": brief, "weekly": weekly,
            "living_map": living, "nudges": nudges, "profile": profile, "orbit": orbit_home, "learned": learned, "inbox": inbox, "shortcuts": shortcuts or [],
            "calm": calm,
            "notice": admin_settings.banner()}   # the maintenance notice chosen in the admin console (fixed wording), or null


app.include_router(build_insights_router(get_authenticated_user, supabase))   # GET /insights/{id}; after /insights/weekly so that path wins


# --------------------------------------------------
# RAG SEARCH
# --------------------------------------------------

class RAGSearchRequest(BaseModel):
    query: str
    topic: str | None = None
    country: str | None = None
    limit: int = 8


@app.post("/rag/search")
def rag_search(
    request: RAGSearchRequest,
    authorization: str | None = Header(default=None),
):
    user = get_authenticated_user(authorization)
    if not request.query.strip():
        raise HTTPException(status_code=400, detail="Query cannot be empty")
    results = hybrid_search(
        query=request.query,
        user_id=str(user.id),
        topic=request.topic,
        country=request.country,
        limit=request.limit,
    )
    return {"status": "success", "results": results}


# --------------------------------------------------
# SHARED READS FOR /today (called by it, not routed)
# --------------------------------------------------


def _health_state(events: list[dict], days: int) -> dict:
    """build_health_state, shared inside one Today request: the brief and the living map both build it from the same events and window."""
    memo = _STATE_MEMO.get()
    if memo is None:
        return build_health_state(events, days=days)
    key = (days, len(events), tuple(str(e.get("id")) for e in events[:3]), tuple(str(e.get("id")) for e in events[-3:]))
    if key not in memo:
        memo[key] = build_health_state(events, days=days)
    return copy.deepcopy(memo[key])   # a copy, so one part tidying its answer cannot change what the next part is given


class InteractionRequest(BaseModel):
    days: int = Field(default=14, ge=1, le=90)


def intelligence_brief(
    request: InteractionRequest,
    authorization: str | None = Header(default=None),
):
    """Single bounded read model for the dashboard command layer.

    It combines state, learning, companion context and adaptive actions so the
    frontend does not fan out into several overlapping intelligence requests.
    """
    user = get_authenticated_user(authorization)
    days = max(1, min(request.days, 90))
    user_id = str(user.id)
    events = _bounded_events(user_id, days * 2)
    state = _health_state(events, days)
    learning = build_learning_snapshot(events, days=min(days * 3, 90))
    companion = build_daily_companion(state, learning)

    normalized_state = normalize_health_state(state)

    gaps = list(normalized_state.get("data_gaps", {}).get("gaps", []))
    actions = []
    seen = set()

    def add(action_id: str, title: str, detail: str, target: str, priority: str = "normal"):
        if action_id not in seen:
            seen.add(action_id)
            actions.append({
                "id": action_id,
                "title": title,
                "detail": detail,
                "target": target,
                "priority": priority,
            })

    gap_text = " ".join(gaps).lower()
    if not events:
        add("start-signal", "Give Bubbles one signal", "Log one sleep, hydration, mood, movement, or symptom observation.", "companion", "high")
    else:
        if "sleep" in gap_text:
            add("log-sleep", "Log last night's sleep", "Build recovery context from an observed sleep entry.", "activity")
        if "hydration" in gap_text or "water" in gap_text:
            add("log-hydration", "Log hydration", "Improve hydration coverage instead of making assumptions.", "dashboard")
        if "activity" in gap_text or "exercise" in gap_text:
            add("log-movement", "Log movement", "Connect today's movement with recovery and fitness context.", "activity")
        if "cycle" in gap_text or "menstrual" in gap_text:
            add("log-cycle", "Add cycle context", "A cycle observation can improve women's-health context.", "health")

    for metric, deviation in list((normalized_state.get("deviations") or {}).items())[:2]:
        if isinstance(deviation, dict) and isinstance(deviation.get("delta"), (int, float)):
            add(
                f"review-{metric}",
                f"Review {plain_metric(metric)}",
                f"Your {plain_metric(metric)} moved compared with your usual. Open it to see the entries behind it.",
                "intelligence",
                "high",
            )

    add("ask-bubbles", "Ask Bubbles what changed", "Review recent evidence, uncertainty, and the next useful tracking step.", "companion")
    return IntelligenceBriefResponse(
        brief=IntelligenceBriefData(
            generated_at=datetime.now(timezone.utc).isoformat(),
            window_days=days,
            state=normalized_state,
            learning=learning,
            companion=companion,
            actions=actions[:6],
        )
    )

def living_signal_map(authorization: str | None = Header(default=None), days: int = Query(default=14, ge=1, le=90)):
    user = get_authenticated_user(authorization)
    events = _bounded_events(str(user.id), days * 2)
    state_payload = _health_state(events, days)
    analysis = analyze_longitudinal(events, days=days)
    correlations = analysis.get("correlations", []) if isinstance(analysis, dict) else []
    map_data = build_living_signal_map(state_payload, correlations=correlations)
    normalized_map = normalize_living_signal_map(map_data)
    return LivingSignalMapResponse(window_days=days, map=LivingSignalMapData(**normalized_map))


class CompanionRequest(BaseModel):
    days: int = 14


def _bounded_events(user_id: str, days: int) -> list[dict]:
    # Keep retrieval bounded and deterministic; the source table remains the existing event store.
    result = _get_user_health_events(user_id, days=max(1, min(days, 365)))
    # Defensive: ensure result is always list[dict], never string or other type
    if not isinstance(result, list):
        from logging_util import logger
        logger.warning(
            component="INTELLIGENCE",
            operation="bounded_events",
            user_id=user_id,
            message=f"Returned non-list type: {type(result)}, value: {str(result)[:100]}",
            context={"received_type": type(result).__name__, "input_days": days},
            fallback_action="returning_empty_list",
        )
        return []
    return result


class InteractionRequest(BaseModel):
    days: int = Field(default=14, ge=1, le=90)


@app.post("/companion/daily", response_model=DailyCompanionResponse)
def companion_daily(request: CompanionRequest, authorization: str | None = Header(default=None)):
    user = get_authenticated_user(authorization)
    days = max(1, min(request.days, 30))
    events = _bounded_events(str(user.id), days * 2)
    state = build_health_state(events, days=days)
    normalized_state = normalize_health_state(state)
    learning = build_learning_snapshot(events, days=min(days * 3, 90))
    companion = build_daily_companion(normalized_state, learning)
    return DailyCompanionResponse(companion=CompanionData(**companion), state=HealthStateData(**normalized_state))


# ============================================================
# BATCHES 19-25 — DEEP HEALTH INTELLIGENCE
# ============================================================

class WindowRequest(BaseModel):
    days: int = 90

class VisitRequest(BaseModel):
    days: int = 365
    concern: str | None = None

class MedicalSummaryRequest(BaseModel):
    days: int = 365


@app.post("/intelligence/longitudinal")
def longitudinal_intelligence(request: WindowRequest, authorization: str | None = Header(default=None)):
    user = get_authenticated_user(authorization)
    days = max(7, min(request.days, 730))
    return {"status":"success","analysis":analyze_longitudinal(_bounded_events(str(user.id), days), days=days)}

def _safe_table_rows(table: str, user_id: str, limit: int = 200) -> list[dict]:
    try:
        result = (supabase.table(table).select("*").eq("user_id", user_id)
                  .order("created_at", desc=True).limit(max(1,min(limit,500))).execute())
        return list(result.data or [])
    except Exception as error:
        from logging_util import logger
        logger.warning(
            component="MEDICAL",
            operation="table_retrieval",
            message=f"{table} retrieval failed",
            user_id=user_id,
            context={"table": table, "error_type": type(error).__name__},
        )
        return []

@app.post("/medical/summary")
def medical_summary(request: MedicalSummaryRequest, authorization: str | None = Header(default=None)):
    user = get_authenticated_user(authorization)
    uid = str(user.id)
    records = _safe_table_rows("medical_reports", uid)
    labs = _safe_table_rows("lab_results", uid)
    reports = records
    return {"status":"success","summary":summarize_medical_records(records,labs,reports),"questions":medical_questions(records,labs)}


@app.post("/doctor/prepare")
def doctor_visit_prepare(request: VisitRequest, authorization: str | None = Header(default=None)):
    user = get_authenticated_user(authorization)
    events = _bounded_events(str(user.id), max(7,min(request.days,730)))
    return {"status":"success","visit":prepare_visit(events, request.concern)}


@app.get("/intelligence/body-systems")
def body_system_intelligence(days: int = Query(default=90, ge=7, le=730), authorization: str | None = Header(default=None)):
    user=get_authenticated_user(authorization)
    return {"status":"success","intelligence":build_body_system_intelligence(_bounded_events(str(user.id),max(7,min(days,730))))}


