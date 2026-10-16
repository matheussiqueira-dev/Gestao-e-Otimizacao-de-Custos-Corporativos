from app.core.cache import RedisCache
from app.core.config import get_settings


def test_cache_keys_are_stable_and_ignore_argument_order() -> None:
    first = RedisCache.build_key("costs:overview", start_date="2025-01-01", end_date="2025-12-31")
    second = RedisCache.build_key("costs:overview", end_date="2025-12-31", start_date="2025-01-01")

    assert first == second


def test_cache_keys_are_namespaced_by_app_version() -> None:
    key = RedisCache.build_key("costs:overview", start_date="2025-01-01")

    assert key.startswith(f"v{get_settings().app_version}:costs:overview:")
