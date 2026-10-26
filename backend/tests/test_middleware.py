from fastapi import FastAPI
from fastapi.testclient import TestClient

from app.core.config import Settings
from app.core.middleware import configure_middleware
from app.core.security import RateLimitMiddleware

ALLOWED_ORIGIN = "http://localhost:3000"


def _build_client(**overrides: object) -> TestClient:
    values: dict[str, object] = {
        "allowed_origins": f"{ALLOWED_ORIGIN},https://app.example.com",
        "allowed_hosts": "*",
        "rate_limit_enabled": True,
        "rate_limit_requests": 1,
        "rate_limit_window_seconds": 60,
    }
    values.update(overrides)
    settings = Settings(**values)  # type: ignore[arg-type]
    app = FastAPI()
    configure_middleware(app, settings)

    @app.get("/ping")
    def ping() -> dict[str, str]:
        return {"status": "ok"}

    @app.get("/boom")
    def boom() -> dict[str, str]:
        raise RuntimeError("database unavailable")

    return TestClient(app, raise_server_exceptions=False)


def test_rate_limited_response_includes_cors_headers() -> None:
    client = _build_client()
    headers = {"Origin": ALLOWED_ORIGIN}

    first = client.get("/ping", headers=headers)
    assert first.status_code == 200

    blocked = client.get("/ping", headers=headers)
    assert blocked.status_code == 429
    assert blocked.json() == {"detail": "Rate limit exceeded"}
    assert blocked.headers.get("access-control-allow-origin") == ALLOWED_ORIGIN
    assert blocked.headers.get("access-control-allow-credentials") == "true"
    assert blocked.headers.get("retry-after") is not None
    exposed = blocked.headers.get("access-control-expose-headers", "").lower()
    assert "retry-after" in exposed


def test_rate_limited_response_does_not_allow_unknown_origin() -> None:
    client = _build_client()
    headers = {"Origin": "https://evil.example.com"}

    client.get("/ping", headers=headers)
    blocked = client.get("/ping", headers=headers)

    assert blocked.status_code == 429
    assert "access-control-allow-origin" not in blocked.headers


def test_trusted_host_still_rejects_unknown_hosts() -> None:
    client = _build_client(allowed_hosts="api.example.com")

    response = client.get("/ping", headers={"Origin": ALLOWED_ORIGIN})

    assert response.status_code == 400


def test_unhandled_error_returns_500_with_cors_and_request_id() -> None:
    client = _build_client(rate_limit_enabled=False)

    response = client.get("/boom", headers={"Origin": ALLOWED_ORIGIN, "X-Request-ID": "req-123"})

    assert response.status_code == 500
    assert response.json() == {
        "detail": "Internal server error",
        "request_id": "req-123",
        "code": "internal_error",
        "details": None,
    }
    assert response.headers.get("access-control-allow-origin") == ALLOWED_ORIGIN
    assert response.headers.get("x-request-id") == "req-123"
    assert "database unavailable" not in response.text


def test_spoofed_forwarded_for_does_not_bypass_rate_limit() -> None:
    client = _build_client()

    first = client.get("/ping", headers={"X-Forwarded-For": "203.0.113.1"})
    second = client.get("/ping", headers={"X-Forwarded-For": "203.0.113.2"})

    assert first.status_code == 200
    assert second.status_code == 429


def test_forwarded_for_is_used_when_proxy_is_trusted() -> None:
    client = _build_client(rate_limit_trust_forwarded_for=True)

    first = client.get("/ping", headers={"X-Forwarded-For": "203.0.113.1, 10.0.0.1"})
    other_client = client.get("/ping", headers={"X-Forwarded-For": "203.0.113.2"})
    same_client = client.get("/ping", headers={"X-Forwarded-For": "203.0.113.1"})

    assert first.status_code == 200
    assert other_client.status_code == 200
    assert same_client.status_code == 429


def test_rate_limiter_evicts_idle_clients() -> None:
    limiter = RateLimitMiddleware(FastAPI(), max_requests=5, window_seconds=60)

    for index in range(100):
        limiter._consume(f"client-{index}", now=0.0)
    limiter._consume("late-client", now=120.0)

    assert set(limiter._events) == {"late-client"}
