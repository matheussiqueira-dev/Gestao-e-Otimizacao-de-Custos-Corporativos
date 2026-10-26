"""Bring the database to the latest schema, then load the demo seed if empty.

Usage: python -m app.db.migrate [--no-seed]

Databases created by the legacy db/schema.sql (tables present, no
alembic_version) are stamped at the baseline revision, which reproduces that
schema exactly, before upgrading.
"""

import argparse
import logging
from pathlib import Path

from alembic import command
from alembic.config import Config
from sqlalchemy import inspect

from app.db.seed import seed
from app.db.session import get_engine

BACKEND_DIR = Path(__file__).resolve().parents[2]
BASELINE_REVISION = "0001"

logger = logging.getLogger("app.migrate")


def _alembic_config() -> Config:
    config = Config(str(BACKEND_DIR / "alembic.ini"))
    config.set_main_option("script_location", str(BACKEND_DIR / "migrations"))
    return config


def migrate(load_seed: bool = True) -> None:
    config = _alembic_config()
    tables = set(inspect(get_engine()).get_table_names())
    if "alembic_version" not in tables and "cost_centers" in tables:
        logger.info("Legacy schema detected; stamping baseline revision %s.", BASELINE_REVISION)
        command.stamp(config, BASELINE_REVISION)
    command.upgrade(config, "head")
    if load_seed:
        seed()


def main() -> None:
    logging.basicConfig(level=logging.INFO, format="%(levelname)s [%(name)s] %(message)s")
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("--no-seed", action="store_true", help="only apply migrations")
    args = parser.parse_args()
    migrate(load_seed=not args.no_seed)


if __name__ == "__main__":
    main()
