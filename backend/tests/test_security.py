import os
import subprocess
import sys
from pathlib import Path
from types import SimpleNamespace

import pytest
from fastapi import HTTPException

from app.core.config import Settings
from app.core.security import ApiKeyAuthorizer


def _build_request(header_name: str, value: str | None):
    headers = {}
    if value is not None:
        headers[header_name] = value
    return SimpleNamespace(headers=headers)


def test_api_key_authorizer_validates_scoped_key() -> None:
    settings = Settings(
        auth_enabled=True,
        api_key_header_name="X-API-Key",
        api_keys_json='{"analytics-key": ["analytics:read"], "writer-key": ["simulations:write"]}',
    )
    authorizer = ApiKeyAuthorizer(settings)

    analytics_request = _build_request("X-API-Key", "analytics-key")
    principal = authorizer.require_scope(analytics_request, "analytics:read")  # type: ignore[arg-type]

    assert principal.has_scope("analytics:read")

    with pytest.raises(HTTPException):
        authorizer.require_scope(analytics_request, "simulations:write")  # type: ignore[arg-type]


def test_api_key_authorizer_rejects_missing_key() -> None:
    settings = Settings(auth_enabled=True, api_key_header_name="X-API-Key", api_key_value="secret")
    authorizer = ApiKeyAuthorizer(settings)

    with pytest.raises(HTTPException):
        authorizer.authenticate(_build_request("X-API-Key", None))  # type: ignore[arg-type]


@pytest.mark.parametrize(
    "api_keys_json",
    [
        '{"partner-key": []}',
        '{"partner-key": ""}',
        '{"partner-key": [" "]}',
        '{"partner-key": null}',
        '[{"key": "partner-key"}]',
        '[{"key": "partner-key", "scopes": []}]',
    ],
)
def test_api_key_without_scopes_is_rejected(api_keys_json: str) -> None:
    settings = Settings(auth_enabled=True, api_keys_json=api_keys_json)

    with pytest.raises(ValueError, match="at least one scope") as error:
        ApiKeyAuthorizer(settings)

    assert "partner-key" not in str(error.value)


@pytest.mark.parametrize("api_keys_json", ['{"admin-key": ["*"]}', '[{"key": "admin-key", "scopes": "*"}]'])
def test_full_access_must_be_explicit(api_keys_json: str) -> None:
    authorizer = ApiKeyAuthorizer(Settings(auth_enabled=True, api_keys_json=api_keys_json))

    principal = authorizer.authenticate(_build_request("X-API-Key", "admin-key"))  # type: ignore[arg-type]

    assert principal.has_scope("simulations:write")


def test_api_refuses_to_start_with_a_key_without_scopes() -> None:
    result = subprocess.run(
        [sys.executable, "-c", "import app.main"],
        cwd=Path(__file__).resolve().parents[1],
        env={**os.environ, "AUTH_ENABLED": "true", "API_KEYS_JSON": '{"partner-key": []}'},
        capture_output=True,
        text=True,
        timeout=60,
    )

    assert result.returncode != 0
    assert "at least one scope" in result.stderr
    assert "partner-key" not in result.stderr
