from fastapi import FastAPI
from fastapi.testclient import TestClient

from app.core.config import Settings
from app.core.middleware import configure_middleware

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

    return TestClient(app)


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
