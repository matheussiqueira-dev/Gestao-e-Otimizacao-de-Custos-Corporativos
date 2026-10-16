"""Load the synthetic demo dataset into an empty database.

Usage: python -m app.db.seed [path/to/seed_data.sql]

The seed truncates every table, so it only runs when `cost_centers` is empty;
pass --force to reload over existing data.
"""

import argparse
import logging
import os
from pathlib import Path

from sqlalchemy import Engine, func, select

from app.db.session import get_engine
from app.models import CostCenter

DEFAULT_SEED_FILE = Path(os.environ.get("SEED_FILE", Path(__file__).resolve().parents[3] / "db" / "seeds" / "seed_data.sql"))

logger = logging.getLogger("app.seed")


def database_is_empty(engine: Engine) -> bool:
    with engine.connect() as connection:
        return connection.execute(select(func.count()).select_from(CostCenter)).scalar_one() == 0


def run_seed_file(engine: Engine, seed_file: Path) -> None:
    sql = seed_file.read_text(encoding="utf-8")
    # The script manages its own transaction (BEGIN/COMMIT) and has no bind
    # parameters, so it runs as one multi-statement batch on the raw driver.
    raw = engine.raw_connection()
    try:
        raw.driver_connection.autocommit = True  # type: ignore[union-attr]
        with raw.driver_connection.cursor() as cursor:  # type: ignore[union-attr]
            cursor.execute(sql)
    finally:
        raw.close()


def seed(seed_file: Path = DEFAULT_SEED_FILE, force: bool = False) -> bool:
    engine = get_engine()
    if not force and not database_is_empty(engine):
        logger.info("Seed skipped: database already has data.")
        return False
    run_seed_file(engine, seed_file)
    logger.info("Seed loaded from %s.", seed_file)
    return True


def main() -> None:
    logging.basicConfig(level=logging.INFO, format="%(levelname)s [%(name)s] %(message)s")
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("seed_file", nargs="?", type=Path, default=DEFAULT_SEED_FILE)
    parser.add_argument("--force", action="store_true", help="reload even when data already exists")
    args = parser.parse_args()
    seed(args.seed_file, force=args.force)


if __name__ == "__main__":
    main()
