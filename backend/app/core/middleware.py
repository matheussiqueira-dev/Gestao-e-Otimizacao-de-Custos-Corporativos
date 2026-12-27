from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from fastapi.middleware.gzip import GZipMiddleware
from starlette.exceptions import HTTPException
from starlette.middleware.trustedhost import TrustedHostMiddleware
from starlette.types import ASGIApp, Message, Receive, Scope, Send

from app.core.config import Settings
from app.core.observability import RequestContextMiddleware
from app.core.security import ApiKeyAuthorizer, RateLimitMiddleware

# Not CORS-safelisted, so browsers hide them from cross-origin JS unless exposed.
RATE_LIMIT_HEADERS = ["Retry-After", "X-RateLimit-Limit", "X-RateLimit-Remaining", "X-RateLimit-Reset"]


# Matches the BFF limit; the largest legitimate body (10 scenarios) is far smaller.
MAX_BODY_BYTES = 64 * 1024


class BodySizeLimitMiddleware:
    """Rejects bodies over the limit, by Content-Length or while they are received."""

    def __init__(self, app: ASGIApp, max_bytes: int = MAX_BODY_BYTES) -> None:
        self._app = app
        self._max_bytes = max_bytes

    async def __call__(self, scope: Scope, receive: Receive, send: Send) -> None:
        if scope["type"] != "http":
            await self._app(scope, receive, send)
            return

        declared = dict(scope["headers"]).get(b"content-length", b"")
        declared_bytes = int(declared) if declared.isdigit() else 0
        received = 0

        async def limited_receive() -> Message:
            nonlocal received
            if declared_bytes > self._max_bytes:
                raise HTTPException(status_code=413, detail="Request body too large")
            message = await receive()
            received += len(message.get("body", b""))
            if received > self._max_bytes:
                raise HTTPException(status_code=413, detail="Request body too large")
            return message

        await self._app(scope, limited_receive, send)


def _split_csv(value: str) -> list[str]:
    return [item.strip() for item in value.split(",") if item.strip()]


def configure_middleware(app: FastAPI, settings: Settings, authorizer: ApiKeyAuthorizer | None = None) -> None:
    """Register the HTTP middleware stack.

    Starlette wraps middleware in reverse registration order: the last one added
    is the outermost. CORSMiddleware must wrap RateLimitMiddleware so that
    short-circuited responses (e.g. 429) still carry CORS headers and remain
    readable by the browser. TrustedHostMiddleware stays outermost so invalid
    hosts are rejected before anything else runs. The body limit is innermost so
    that its error is raised to the route and handled like any HTTPException.
    """
    app.add_middleware(BodySizeLimitMiddleware)
    app.add_middleware(
        RateLimitMiddleware,
        enabled=settings.rate_limit_enabled,
        max_requests=settings.rate_limit_requests,
        max_gateway_requests=settings.rate_limit_gateway_requests,
        authorizer=authorizer,
        window_seconds=settings.rate_limit_window_seconds,
        trust_forwarded_for=settings.rate_limit_trust_forwarded_for,
    )
    app.add_middleware(GZipMiddleware, minimum_size=512)
    app.add_middleware(RequestContextMiddleware)
    app.add_middleware(
        CORSMiddleware,
        allow_origins=_split_csv(settings.allowed_origins),
        # Authentication uses a header, never cookies.
        allow_credentials=False,
        allow_methods=["GET", "POST"],
        allow_headers=["Content-Type", "X-Request-ID", settings.api_key_header_name],
        expose_headers=RATE_LIMIT_HEADERS,
    )

    allowed_hosts = _split_csv(settings.allowed_hosts)
    if allowed_hosts and "*" not in allowed_hosts:
        app.add_middleware(TrustedHostMiddleware, allowed_hosts=allowed_hosts)
