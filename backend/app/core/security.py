from __future__ import annotations

import json
import re
import secrets
import threading
import time
from collections import defaultdict, deque
from dataclasses import dataclass
from typing import Any

from fastapi import HTTPException, Request, status
from fastapi.responses import JSONResponse
from starlette.middleware.base import BaseHTTPMiddleware

from app.core.config import Settings

ScopeSet = set[str]

CLIENT_ID_HEADER = "X-Client-ID"
# Opaque digest computed by the gateway; anything else is ignored.
_CLIENT_ID = re.compile(r"[0-9a-f]{32}")


@dataclass(frozen=True)
class ApiPrincipal:
    key_id: str
    scopes: ScopeSet

    def has_scope(self, required_scope: str) -> bool:
        return "*" in self.scopes or required_scope in self.scopes


def _normalize_scopes(raw_scopes: Any) -> ScopeSet:
    if isinstance(raw_scopes, list):
        return {str(item).strip() for item in raw_scopes if str(item).strip()}
    if isinstance(raw_scopes, str):
        return {scope.strip() for scope in raw_scopes.split(",") if scope.strip()}
    return set()


def _require_scopes(raw_scopes: Any, position: int) -> ScopeSet:
    # Deny by default: full access must be explicit ("*"). The message identifies the
    # entry by position because the key itself is a secret.
    scopes = _normalize_scopes(raw_scopes)
    if not scopes:
        raise ValueError(f'API_KEYS_JSON entry {position} must declare at least one scope (use "*" for full access)')
    return scopes


def _parse_api_keys_json(raw: str) -> dict[str, ScopeSet]:
    parsed = json.loads(raw)
    key_map: dict[str, ScopeSet] = {}

    if isinstance(parsed, dict):
        for position, (key, scopes) in enumerate(parsed.items(), start=1):
            clean_key = str(key).strip()
            if not clean_key:
                continue
            key_map[clean_key] = _require_scopes(scopes, position)
        return key_map

    if isinstance(parsed, list):
        for position, item in enumerate(parsed, start=1):
            if not isinstance(item, dict):
                continue
            clean_key = str(item.get("key", "")).strip()
            if not clean_key:
                continue
            key_map[clean_key] = _require_scopes(item.get("scopes"), position)
        return key_map

    raise ValueError("api_keys_json must be a JSON object or list")


class ApiKeyAuthorizer:
    def __init__(self, settings: Settings) -> None:
        self._enabled = settings.auth_enabled
        self.header_name = settings.api_key_header_name
        self._keys = self._load_keys(settings)

    @staticmethod
    def _load_keys(settings: Settings) -> dict[str, ScopeSet]:
        if settings.api_keys_json:
            return _parse_api_keys_json(settings.api_keys_json)
        if settings.api_key_value:
            return {settings.api_key_value: {"*"}}
        return {}

    @property
    def enabled(self) -> bool:
        return self._enabled

    def authenticate(self, request: Request) -> ApiPrincipal:
        if not self._enabled:
            return ApiPrincipal(key_id="auth-disabled", scopes={"*"})

        if not request.headers.get(self.header_name):
            raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Missing API key")
        principal = self._match(request)
        if principal is None:
            raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Invalid API key")
        return principal

    def has_valid_key(self, request: Request) -> bool:
        """True only when authentication is on and the request carries a known key."""
        return self._enabled and self._match(request) is not None

    def _match(self, request: Request) -> ApiPrincipal | None:
        # Header values are decoded as latin-1; compare the original bytes because
        # compare_digest raises TypeError for non-ASCII strings.
        provided_key = request.headers.get(self.header_name, "").encode("latin-1")
        for key_value, scopes in self._keys.items():
            if secrets.compare_digest(provided_key, key_value.encode("utf-8")):
                key_id = key_value[:4] + "..." if len(key_value) >= 4 else "***"
                return ApiPrincipal(key_id=key_id, scopes=scopes)
        return None

    def require_scope(self, request: Request, required_scope: str) -> ApiPrincipal:
        principal = self.authenticate(request)
        if not principal.has_scope(required_scope):
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail=f"Insufficient scope. Required scope: {required_scope}",
            )
        return principal


class RateLimitMiddleware(BaseHTTPMiddleware):
    """Sliding-window limit per client.

    Callers are identified by network address. A gateway (the Next.js BFF) hides
    its visitors behind one address, so it may name them through X-Client-ID;
    the header only counts together with a valid API key, and the gateway as a
    whole still has a ceiling.
    """

    def __init__(
        self,
        app,  # type: ignore[no-untyped-def]
        max_requests: int,
        window_seconds: int,
        enabled: bool = True,
        trust_forwarded_for: bool = False,
        max_gateway_requests: int | None = None,
        authorizer: ApiKeyAuthorizer | None = None,
    ) -> None:
        super().__init__(app)
        self._enabled = enabled
        self._trust_forwarded_for = trust_forwarded_for
        self._max_requests = max_requests
        self._max_gateway_requests = max_gateway_requests or max_requests
        self._authorizer = authorizer
        self._window_seconds = window_seconds
        self._last_eviction = 0.0
        self._events: defaultdict[str, deque[float]] = defaultdict(deque)
        self._lock = threading.Lock()

    def _get_client_key(self, request: Request) -> str:
        if self._trust_forwarded_for:
            forwarded_for = request.headers.get("X-Forwarded-For", "").split(",")[0].strip()
            if forwarded_for:
                return forwarded_for
        if request.client and request.client.host:
            return request.client.host
        return "unknown"

    def _get_buckets(self, request: Request) -> list[tuple[str, int]]:
        """(key, limit) pairs the request counts against. The client comes first:
        what its limit denies must not use up the ceiling shared with the others."""
        address = self._get_client_key(request)
        client_id = request.headers.get(CLIENT_ID_HEADER, "")
        if self._authorizer and _CLIENT_ID.fullmatch(client_id) and self._authorizer.has_valid_key(request):
            return [(f"client:{client_id}", self._max_requests), (f"gateway:{address}", self._max_gateway_requests)]
        return [(address, self._max_requests)]

    def _consume(self, key: str, now: float, limit: int | None = None) -> tuple[bool, int, int]:
        max_requests = limit or self._max_requests
        window_start = now - self._window_seconds
        with self._lock:
            self._evict_idle_clients(window_start)
            timestamps = self._events[key]
            while timestamps and timestamps[0] <= window_start:
                timestamps.popleft()

            remaining = max_requests - len(timestamps)
            if remaining <= 0:
                reset_after = max(1, int(timestamps[0] + self._window_seconds - now))
                return False, 0, reset_after

            timestamps.append(now)
            remaining_after_request = max_requests - len(timestamps)
            return True, remaining_after_request, self._window_seconds

    def _evict_idle_clients(self, window_start: float) -> None:
        # Keeps memory bounded by active clients; called with the lock held. One
        # sweep per window: scanning every client on every request would be O(n).
        if window_start < self._last_eviction:
            return
        self._last_eviction = window_start + self._window_seconds
        idle_keys = [key for key, timestamps in self._events.items() if not timestamps or timestamps[-1] <= window_start]
        for key in idle_keys:
            del self._events[key]

    async def dispatch(self, request: Request, call_next):  # type: ignore[no-untyped-def]
        if not self._enabled or request.url.path == "/health":
            return await call_next(request)

        now = time.monotonic()
        limit = self._max_requests
        allowed, remaining, reset_after = True, 0, self._window_seconds
        for key, limit in self._get_buckets(request):
            allowed, remaining, reset_after = self._consume(key, now, limit)
            if not allowed:
                break

        if not allowed:
            response = JSONResponse(status_code=429, content={"detail": "Rate limit exceeded"})
            response.headers["Retry-After"] = str(reset_after)
            response.headers["X-RateLimit-Limit"] = str(limit)
            response.headers["X-RateLimit-Remaining"] = "0"
            response.headers["X-RateLimit-Reset"] = str(reset_after)
            return response

        response = await call_next(request)
        response.headers["X-RateLimit-Limit"] = str(limit)
        response.headers["X-RateLimit-Remaining"] = str(remaining)
        response.headers["X-RateLimit-Reset"] = str(reset_after)
        return response
