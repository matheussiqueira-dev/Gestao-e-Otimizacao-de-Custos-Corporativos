from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from fastapi.middleware.gzip import GZipMiddleware
from starlette.middleware.trustedhost import TrustedHostMiddleware

from app.core.config import Settings
from app.core.observability import RequestContextMiddleware
from app.core.security import RateLimitMiddleware

# Not CORS-safelisted, so browsers hide them from cross-origin JS unless exposed.
RATE_LIMIT_HEADERS = ["Retry-After", "X-RateLimit-Limit", "X-RateLimit-Remaining", "X-RateLimit-Reset"]


def _split_csv(value: str) -> list[str]:
    return [item.strip() for item in value.split(",") if item.strip()]


def configure_middleware(app: FastAPI, settings: Settings) -> None:
    """Register the HTTP middleware stack.

    Starlette wraps middleware in reverse registration order: the last one added
    is the outermost. CORSMiddleware must wrap RateLimitMiddleware so that
    short-circuited responses (e.g. 429) still carry CORS headers and remain
    readable by the browser. TrustedHostMiddleware stays outermost so invalid
    hosts are rejected before anything else runs.
    """
    app.add_middleware(
        RateLimitMiddleware,
        enabled=settings.rate_limit_enabled,
        max_requests=settings.rate_limit_requests,
        window_seconds=settings.rate_limit_window_seconds,
        trust_forwarded_for=settings.rate_limit_trust_forwarded_for,
    )
    app.add_middleware(GZipMiddleware, minimum_size=512)
    app.add_middleware(RequestContextMiddleware)
    app.add_middleware(
        CORSMiddleware,
        allow_origins=_split_csv(settings.allowed_origins),
        allow_credentials=True,
        allow_methods=["*"],
        allow_headers=["*"],
        expose_headers=RATE_LIMIT_HEADERS,
    )

    allowed_hosts = _split_csv(settings.allowed_hosts)
    if allowed_hosts and "*" not in allowed_hosts:
        app.add_middleware(TrustedHostMiddleware, allowed_hosts=allowed_hosts)
