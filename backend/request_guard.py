"""Request-level protections that sit in front of every route: a streamed body-size cap, address-based limits and a log filter.

Kept in one small module so each rule can be tested without starting the app.
"""
from __future__ import annotations

import logging
import os
import re
from typing import Any

from fastapi import HTTPException

MAX_BODY_BYTES = 2_000_000
"""No request body anywhere in the API is larger than this. Guarded routes keep their own, lower cap (main.py)."""


def _too_large() -> HTTPException:
    return HTTPException(status_code=413, detail="That request is too large.")


class BodyLimitMiddleware:
    """Refuses oversized request bodies, including chunked bodies that carry no Content-Length header.

    A declared size over the limit is refused before anything is read. An undeclared (streamed) body is counted as it arrives and
    the read stops with a 413 the moment it passes the limit, so a client cannot make the server buffer an unbounded body.
    """

    def __init__(self, app: Any, max_bytes: int = MAX_BODY_BYTES) -> None:
        self.app = app
        self.max_bytes = max_bytes

    async def __call__(self, scope: dict, receive: Any, send: Any) -> None:
        if scope.get("type") != "http":
            await self.app(scope, receive, send)
            return
        declared = next((v for k, v in scope.get("headers", []) if k == b"content-length"), None)
        if declared is not None and declared.isdigit() and int(declared) > self.max_bytes:
            await self._refuse(send)
            return
        received = 0
        exceeded = False
        answered = False

        async def limited_receive() -> dict:
            nonlocal received, exceeded
            message = await receive()
            if message.get("type") == "http.request":
                received += len(message.get("body", b""))
                if received > self.max_bytes:
                    exceeded = True
                    raise _too_large()
            return message

        async def answering_send(message: dict) -> None:
            # Some layers between here and the route (Starlette's function middleware, FastAPI's body parser) turn the exception above into
            # a generic 400. Whatever they answer, the client is told what really happened: the body was too large.
            nonlocal answered
            if not exceeded:
                await send(message)
                return
            if not answered:
                answered = True
                await self._refuse(send)

        await self.app(scope, limited_receive, answering_send)

    @staticmethod
    async def _refuse(send: Any) -> None:
        body = b'{"detail":"That request is too large.","code":"too_large"}'
        headers = [(b"content-type", b"application/json"), (b"content-length", str(len(body)).encode())]
        try:  # this answer is sent from outside the layer that normally adds the security headers, so it adds them itself
            from privacy_security import security_headers
            headers += [(k.lower().encode(), v.encode()) for k, v in security_headers().items()]
        except Exception:  # noqa: BLE001 - a missing header set must never turn a refusal into an error
            pass
        await send({"type": "http.response.start", "status": 413, "headers": headers})
        await send({"type": "http.response.body", "body": body})


# Share links carry a secret token in the address. The server log must never keep it (or a search term in the query string).
_TOKEN_PATH = re.compile(r"(/(?:cycle/)?partner/)[^/\s?#]+")


def redact_path(target: str) -> str:
    """The request target with the query string removed and any share token replaced."""
    path = target.split("?", 1)[0]
    return _TOKEN_PATH.sub(r"\1[redacted]", path)


class AccessLogRedactor(logging.Filter):
    """Applied to uvicorn's access log: the logged path is redacted (see ``redact_path``)."""

    def filter(self, record: logging.LogRecord) -> bool:  # noqa: A003 - the logging API's name
        args = record.args
        if isinstance(args, tuple) and len(args) >= 3 and isinstance(args[2], str):
            record.args = (*args[:2], redact_path(args[2]), *args[3:])
        return True


def install_access_log_redaction() -> None:
    """Attach the filter once (importing the app twice must not stack filters)."""
    logger = logging.getLogger("uvicorn.access")
    if not any(isinstance(f, AccessLogRedactor) for f in logger.filters):
        logger.addFilter(AccessLogRedactor())


DEFAULT_FRONTEND_ORIGINS = "http://localhost:3000,http://127.0.0.1:3000,https://heybubbles.in,https://www.heybubbles.in"
LOOPBACK_ORIGIN = r"^http://(localhost|127\.0\.0\.1)(:\d{2,5})?$"


def frontend_origins() -> list[str]:
    """The web addresses allowed to call the API (``BUBBLES_FRONTEND_ORIGINS``, comma separated). CORS and the app lock both read this."""
    return [o.strip() for o in os.getenv("BUBBLES_FRONTEND_ORIGINS", DEFAULT_FRONTEND_ORIGINS).split(",") if o.strip()]


def origin_allowed(origin: str | None) -> bool:
    """True for a listed web address, or (off Render) any loopback port: the same rule CORS applies."""
    if not origin:
        return False
    return origin in frontend_origins() or (not os.getenv("RENDER") and re.match(LOOPBACK_ORIGIN, origin) is not None)


def admin_ids() -> frozenset[str]:
    """User ids allowed to read operational data (``BUBBLES_ADMIN_USER_IDS``, comma separated). Empty means nobody."""
    return frozenset(part.strip() for part in os.getenv("BUBBLES_ADMIN_USER_IDS", "").split(",") if part.strip())


