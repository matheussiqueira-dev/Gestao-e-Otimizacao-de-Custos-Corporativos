from functools import lru_cache
from typing import Self
from urllib.parse import urlsplit

from pydantic import model_validator
from pydantic_settings import BaseSettings, SettingsConfigDict

DEV_API_KEY = "costintel-dev-key"
DEV_DATABASE_URL = "postgresql+psycopg://cost_user:cost_pass@localhost:5432/costintel"


class Settings(BaseSettings):
    app_name: str = "Cost Intelligence Platform"
    # Product version, the same as frontend/package.json (checked by tests/test_config.py).
    app_version: str = "3.0.0"
    api_v1_prefix: str = "/api/v1"
    debug: bool = False
    environment: str = "development"

    database_url: str = DEV_DATABASE_URL
    db_pool_size: int = 10
    db_max_overflow: int = 20
    db_pool_recycle_seconds: int = 1800
    redis_url: str = "redis://localhost:6379/0"
    cache_enabled: bool = True
    cache_ttl_seconds: int = 300
    cache_socket_timeout_seconds: float = 0.5

    allowed_origins: str = "http://localhost:3000"
    allowed_hosts: str = "*"

    auth_enabled: bool = False
    api_key_header_name: str = "X-API-Key"
    api_key_value: str = DEV_API_KEY
    api_keys_json: str | None = None

    rate_limit_enabled: bool = True
    rate_limit_requests: int = 120
    # Ceiling for a trusted gateway (a caller with a valid API key that identifies
    # its own clients through X-Client-ID): all of its clients together.
    rate_limit_gateway_requests: int = 1200
    rate_limit_window_seconds: int = 60
    # Only enable behind a reverse proxy that overwrites X-Forwarded-For;
    # otherwise any client can spoof the header to bypass the limit.
    rate_limit_trust_forwarded_for: bool = False

    log_level: str = "INFO"

    model_config = SettingsConfigDict(env_file=".env", env_file_encoding="utf-8", case_sensitive=False)

    @model_validator(mode="after")
    def _reject_insecure_production_defaults(self) -> Self:
        # Fail fast instead of serving production traffic with the public dev key.
        if not self.is_production:
            return self
        if not self.auth_enabled:
            raise ValueError("AUTH_ENABLED must be true when ENVIRONMENT=production")
        # Mirrors ApiKeyAuthorizer: API_KEYS_JSON, when set, replaces API_KEY_VALUE.
        uses_dev_key = DEV_API_KEY in self.api_keys_json if self.api_keys_json else self.api_key_value == DEV_API_KEY
        if uses_dev_key:
            raise ValueError("The development API key must not be used when ENVIRONMENT=production")
        if urlsplit(self.database_url).password == urlsplit(DEV_DATABASE_URL).password:
            raise ValueError("The development database password must not be used when ENVIRONMENT=production")
        return self

    @property
    def is_production(self) -> bool:
        return self.environment.lower() == "production"


@lru_cache
def get_settings() -> Settings:
    return Settings()
