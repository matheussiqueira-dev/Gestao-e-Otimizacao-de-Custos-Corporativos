"""Migration tests against a real PostgreSQL.

Set TEST_DATABASE_URL to a disposable database (it is dropped and recreated
schema-wise); without it these tests are skipped.
"""

import os
from pathlib import Path

import pytest
from alembic import command
from alembic.autogenerate import compare_metadata
from alembic.config import Config
from alembic.migration import MigrationContext
from sqlalchemy import Engine, create_engine, inspect, text

from app.models import Base

TEST_DATABASE_URL = os.environ.get("TEST_DATABASE_URL")
BACKEND_DIR = Path(__file__).resolve().parents[1]

pytestmark = pytest.mark.skipif(not TEST_DATABASE_URL, reason="TEST_DATABASE_URL not set")


@pytest.fixture
def alembic_config() -> Config:
    config = Config(str(BACKEND_DIR / "alembic.ini"))
    config.set_main_option("script_location", str(BACKEND_DIR / "migrations"))
    config.set_main_option("sqlalchemy.url", TEST_DATABASE_URL or "")
    return config


@pytest.fixture
def engine() -> Engine:
    # Fail fast instead of hanging when the test database is unreachable.
    engine = create_engine(TEST_DATABASE_URL or "", connect_args={"connect_timeout": 5})
    with engine.begin() as connection:
        connection.execute(text("DROP SCHEMA public CASCADE"))
        connection.execute(text("CREATE SCHEMA public"))
    yield engine
    engine.dispose()


def test_models_match_migrations(alembic_config: Config, engine: Engine) -> None:
    command.upgrade(alembic_config, "head")

    with engine.connect() as connection:
        context = MigrationContext.configure(connection, opts={"compare_server_default": True})
        diff = compare_metadata(context, Base.metadata)

    assert diff == [], f"Models and migrations drifted: {diff}"


def test_upgrade_creates_bi_views_and_downgrade_is_clean(alembic_config: Config, engine: Engine) -> None:
    command.upgrade(alembic_config, "head")
    assert {"vw_costs_monthly", "vw_waste_signals"} <= set(inspect(engine).get_view_names())

    command.downgrade(alembic_config, "base")
    remaining = set(inspect(engine).get_table_names()) - {"alembic_version"}
    assert remaining == set()
