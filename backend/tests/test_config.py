import json
from pathlib import Path

import pytest
from pydantic import ValidationError

from app.core.config import DEV_API_KEY, Settings


def test_api_and_frontend_share_the_product_version() -> None:
    package = json.loads((Path(__file__).parents[2] / "frontend" / "package.json").read_text(encoding="utf-8"))

    assert Settings.model_fields["app_version"].default == package["version"]


def test_development_allows_dev_defaults() -> None:
    settings = Settings(_env_file=None, environment="development")

    assert settings.api_key_value == DEV_API_KEY


def test_production_requires_auth() -> None:
    with pytest.raises(ValidationError, match="AUTH_ENABLED"):
        Settings(_env_file=None, environment="production", auth_enabled=False, api_key_value="strong-key")


def test_production_rejects_dev_api_key() -> None:
    with pytest.raises(ValidationError, match="development API key"):
        Settings(_env_file=None, environment="production", auth_enabled=True)

    with pytest.raises(ValidationError, match="development API key"):
        Settings(
            _env_file=None,
            environment="production",
            auth_enabled=True,
            api_key_value="strong-key",
            api_keys_json=f'{{"{DEV_API_KEY}": ["*"]}}',
        )


def test_production_rejects_dev_database_password() -> None:
    with pytest.raises(ValidationError, match="database password"):
        Settings(_env_file=None, environment="production", auth_enabled=True, api_key_value="strong-key")


def test_production_accepts_custom_credentials() -> None:
    settings = Settings(
        _env_file=None,
        environment="production",
        auth_enabled=True,
        api_key_value="strong-key",
        database_url="postgresql+psycopg://app:strong-password@db/costintel",
    )

    assert settings.auth_enabled is True
