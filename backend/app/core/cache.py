import json
import logging
from collections.abc import Callable
from hashlib import sha256
from typing import Any

from app.core.config import get_settings

try:
    import redis  # type: ignore
except ModuleNotFoundError:  # pragma: no cover - environment fallback
    redis = None  # type: ignore


class RedisCache:
    def __init__(self) -> None:
        settings = get_settings()
        self._logger = logging.getLogger("app.cache")
        self._enabled = settings.cache_enabled and redis is not None
        self._default_ttl = settings.cache_ttl_seconds
        # Short timeouts: an unreachable Redis must degrade to a cache miss, not hang requests.
        self._client = (
            redis.Redis.from_url(
                settings.redis_url,
                decode_responses=True,
                socket_connect_timeout=settings.cache_socket_timeout_seconds,
                socket_timeout=settings.cache_socket_timeout_seconds,
            )
            if self._enabled
            else None
        )

    @property
    def enabled(self) -> bool:
        return self._enabled

    def get_json(self, key: str) -> Any | None:
        if not self._enabled or not self._client:
            return None
        try:
            value = self._client.get(key)
        except Exception:
            self._logger.exception("Cache read failed for key=%s", key)
            return None
        if value is None:
            return None
        try:
            return json.loads(value)
        except json.JSONDecodeError:
            self._logger.warning("Cache payload decode failed for key=%s", key)
            return None

    def set_json(self, key: str, payload: Any, ttl_seconds: int | None = None) -> None:
        if not self._enabled or not self._client:
            return
        try:
            self._client.setex(key, ttl_seconds or self._default_ttl, json.dumps(payload, default=str))
        except Exception:
            self._logger.exception("Cache write failed for key=%s", key)

    def get_or_set_json(self, key: str, loader: Callable[[], Any], ttl_seconds: int | None = None) -> Any:
        cached = self.get_json(key)
        if cached is not None:
            return cached
        fresh = loader()
        self.set_json(key, fresh, ttl_seconds=ttl_seconds)
        return fresh

    @staticmethod
    def build_key(prefix: str, **kwargs: Any) -> str:
        stable_payload = json.dumps(kwargs, sort_keys=True, default=str)
        digest = sha256(stable_payload.encode("utf-8")).hexdigest()
        # Namespaced by app version: a release never serves payloads cached by the previous one.
        return f"v{get_settings().app_version}:{prefix}:{digest}"


cache = RedisCache()
