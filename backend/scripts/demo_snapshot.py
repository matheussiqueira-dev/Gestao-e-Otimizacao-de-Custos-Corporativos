"""Export the demo dataset and golden API responses for the frontend demo engine.

The public demo runs without Postgres/Redis: the Next.js BFF answers /api/v1/*
from an in-memory TypeScript port of the services (frontend/lib/server/demo),
fed by the raw dataset exported here. Golden files capture the real API's
responses for a request matrix; the frontend test suite asserts the TypeScript
engine reproduces them exactly.

Usage (from backend/, with DATABASE_URL pointing to a migrated + seeded database):
    python -m scripts.demo_snapshot
"""

import json
import os
import random
from pathlib import Path
from typing import Any

# The API is exercised in-process with cache, rate limit and auth disabled.
os.environ.update({"CACHE_ENABLED": "false", "RATE_LIMIT_ENABLED": "false", "AUTH_ENABLED": "false"})

from fastapi.testclient import TestClient
from sqlalchemy import select

from app.db.session import get_session_factory
from app.main import app
from app.models import BudgetEntry, Category, CostCenter, CostEntry, Project

FRONTEND_DIR = Path(__file__).resolve().parents[2] / "frontend"
DATASET_FILE = FRONTEND_DIR / "lib" / "server" / "demo" / "dataset.json"
GOLDEN_FILE = FRONTEND_DIR / "tests" / "golden" / "api-responses.json"

Request = dict[str, Any]


def _cents(value: Any) -> int:
    # NUMERIC(14, 2) -> exact integer cents; the engine sums cents like Postgres sums NUMERIC.
    return int(value * 100)


def export_dataset() -> dict[str, Any]:
    with get_session_factory()() as db:
        dimension = lambda model: [  # noqa: E731
            {"id": row.id, "code": row.code, "name": row.name}
            for row in db.execute(select(model.id, model.code, model.name).order_by(model.id))
        ]
        costs = db.execute(
            select(
                CostEntry.cost_center_id,
                CostEntry.project_id,
                CostEntry.category_id,
                CostEntry.reference_date,
                CostEntry.amount,
            ).order_by(CostEntry.id)
        ).all()
        budgets = db.execute(
            select(BudgetEntry.cost_center_id, BudgetEntry.project_id, BudgetEntry.month_date, BudgetEntry.planned_amount).order_by(
                BudgetEntry.id
            )
        ).all()
        return {
            "description": "Dataset sintetico (db/seeds/seed_data.sql) exportado por backend/scripts/demo_snapshot.py.",
            "cost_centers": dimension(CostCenter),
            "projects": dimension(Project),
            "categories": dimension(Category),
            # [cost_center_id, project_id, category_id, reference_date, amount_cents]
            "cost_entries": [[r[0], r[1], r[2], r[3].isoformat(), _cents(r[4])] for r in costs],
            # [cost_center_id | null, project_id | null, month_date, planned_cents]
            "budget_entries": [[r[0], r[1], r[2].isoformat(), _cents(r[3])] for r in budgets],
        }


def _get(path: str, **query: Any) -> Request:
    return {"method": "GET", "path": path, "query": {k: v for k, v in query.items() if v is not None}}


def _post(path: str, body: dict[str, Any]) -> Request:
    return {"method": "POST", "path": path, "body": body}


WINDOWS = [
    ("2025-01-01", "2026-01-31"),
    ("2025-08-01", "2026-01-31"),
    ("2025-02-01", "2025-07-31"),
    ("2025-11-01", "2025-11-30"),
    ("2025-03-10", "2025-05-20"),
    ("2024-01-01", "2024-06-30"),
    ("2026-01-15", "2026-01-15"),
]
FILTERS: list[dict[str, Any]] = [
    {},
    {"cost_center_ids": [1]},
    {"project_ids": [2]},
    {"category_ids": [9]},
    {"cost_center_ids": [1, 3], "category_ids": [6, 8]},
    {"cost_center_ids": [999]},
]


def request_matrix(rng: random.Random) -> list[Request]:
    requests: list[Request] = [
        _get("/dimensions/cost-centers"),
        _get("/dimensions/projects"),
        _get("/dimensions/categories"),
        _get("/costs/date-range"),
    ]

    for start, end in WINDOWS:
        for filters in FILTERS:
            requests.append(_get("/costs/overview", start_date=start, end_date=end, **filters))
    for group_by in (["month"], ["cost_center", "category"], ["project"], ["category", "month", "cost_center"]):
        requests.append(_get("/costs/aggregate", start_date="2025-06-01", end_date="2025-12-31", group_by=group_by))
        requests.append(_get("/costs/aggregate", start_date="2025-01-01", end_date="2026-01-31", group_by=group_by, cost_center_ids=[2]))

    for end in ("2026-01-31", "2025-11-30", "2025-03-31", "2026-01-15", "2025-02-28"):
        for lookback in (1, 3, 6, 12):
            requests.append(_get("/waste/ranking", end_date=end, lookback_months=lookback, top_n=rng.choice([3, 10, 50])))

    for end in ("2026-01-31", "2025-12-31", "2025-11-30", "2025-06-30"):
        for lookback in (3, 6, 12, 36):
            for threshold in (1.0, 1.5, 2.0, 3.0):
                requests.append(
                    _get("/anomalies/detect", end_date=end, lookback_months=lookback, threshold_z=threshold, top_n=rng.choice([5, 20, 100]))
                )

    for end in ("2026-01-31", "2025-09-30", "2025-04-30"):
        for lookback in (2, 6, 12, 24):
            requests.append(
                _get(
                    "/opportunities/quick-wins",
                    end_date=end,
                    lookback_months=lookback,
                    target_reduction_percent=rng.choice([1.0, 8.0, 12.5, 30.0]),
                    minimum_total=rng.choice([1000.0, 7000.0, 10000.0, 250000.0]),
                    top_n=rng.choice([3, 8, 50]),
                )
            )

    for start, end in WINDOWS:
        for tolerance in (0.0, 3.0, 10.5):
            requests.append(
                _get(
                    "/budgets/variance",
                    start_date=start,
                    end_date=end,
                    tolerance_percent=tolerance,
                    include_on_track=rng.choice(["true", "false"]),
                    top_n=rng.choice([None, 2, 8]),
                    cost_center_ids=rng.choice([None, [1, 3], [5]]),
                )
            )

    def random_cuts(id_field: str, ids: list[int]) -> list[dict[str, Any]]:
        chosen = rng.sample(ids, rng.randint(0, len(ids)))
        return [
            {
                id_field: entity_id,
                "percent_cut": rng.choice([0, 0, rng.randint(1, 60), round(rng.uniform(0, 100), 3)]),
                "absolute_cut": rng.choice([0, 0, rng.randint(1, 40) * 500, round(rng.uniform(0, 3_000_000), 2)]),
            }
            for entity_id in chosen
        ]

    fixed_scenarios = [
        {"center_cuts": [{"cost_center_id": 1, "percent_cut": 10}], "category_cuts": []},
        {"center_cuts": [], "category_cuts": [{"category_id": 6, "percent_cut": 12, "absolute_cut": 5000}]},
        {"center_cuts": [{"cost_center_id": 2, "percent_cut": 0, "absolute_cut": 99_999_999}], "category_cuts": []},
        {"center_cuts": [{"cost_center_id": 1, "percent_cut": 100}], "category_cuts": [{"category_id": 4, "percent_cut": 100}]},
        {
            "center_cuts": [{"cost_center_id": 3, "percent_cut": 7.5, "absolute_cut": 12345.67}],
            "category_cuts": [{"category_id": 7, "percent_cut": 3.3, "absolute_cut": 777.77}],
        },
    ]
    for start, end in WINDOWS:
        for scenario in fixed_scenarios:
            requests.append(_post("/simulations/run", {"start_date": start, "end_date": end, **scenario}))

    center_ids = [1, 2, 3, 4, 5]
    category_ids = [4, 5, 6, 7, 8]
    while sum(1 for r in requests if r["path"] == "/simulations/run") < 80:
        start, end = rng.choice(WINDOWS[:5])
        center_cuts, category_cuts = random_cuts("cost_center_id", center_ids), random_cuts("category_id", category_ids)
        if any(c["percent_cut"] > 0 or c["absolute_cut"] > 0 for c in center_cuts + category_cuts):
            requests.append(
                _post(
                    "/simulations/run", {"start_date": start, "end_date": end, "center_cuts": center_cuts, "category_cuts": category_cuts}
                )
            )

    for start, end in WINDOWS[:4]:
        scenarios = [{"scenario_name": f"Plano {index}", **scenario} for index, scenario in enumerate(fixed_scenarios)]
        scenarios.append({"scenario_name": "Plano duplicado", **fixed_scenarios[0]})  # ties with "Plano 0"
        requests.append(_post("/simulations/compare", {"start_date": start, "end_date": end, "scenarios": scenarios}))

    # Analytics panels honor dimension filters.
    for scope in FILTERS[1:]:
        requests.append(_get("/waste/ranking", end_date="2026-01-31", lookback_months=3, top_n=10, **scope))
        requests.append(_get("/anomalies/detect", end_date="2026-01-31", lookback_months=12, threshold_z=1.5, top_n=20, **scope))
        requests.append(
            _get("/opportunities/quick-wins", end_date="2026-01-31", lookback_months=6, minimum_total=1000.0, top_n=20, **scope)
        )

    # Closing forecast: latest data, backtests and filtered scopes.
    for as_of in (None, "2025-03-31", "2025-06-30", "2025-09-15", "2025-12-31", "2025-02-10", "2024-06-30"):
        for scope in FILTERS:
            requests.append(_get("/forecast/closing", as_of=as_of, **scope))

    # Budget variance drivers.
    for start, end in WINDOWS:
        for centers in (None, [1], [3, 5], [999]):
            requests.append(_get("/budgets/variance/drivers", start_date=start, end_date=end, cost_center_ids=centers))

    # Budget matrix: center x month, whole months even for partial windows.
    for start, end in WINDOWS:
        for centers in (None, [2], [1, 4], [999]):
            requests.append(_get("/budgets/matrix", start_date=start, end_date=end, cost_center_ids=centers, tolerance_percent=5.0))

    # Goal seek: growth-only plans, water-filling, caps, protected categories, infeasible targets.
    for start, end in WINDOWS:
        for target in (50_000, 300_000, 1_500_000, 5_000_000, 99_000_000):
            requests.append(_post("/simulations/goal-seek", {"start_date": start, "end_date": end, "target_savings": target}))
    while sum(1 for r in requests if r["path"] == "/simulations/goal-seek") < 70:
        start, end = rng.choice(WINDOWS[:5])
        requests.append(
            _post(
                "/simulations/goal-seek",
                {
                    "start_date": start,
                    "end_date": end,
                    "target_savings": rng.choice([round(rng.uniform(1, 3_000_000), 2), rng.randint(1, 600) * 1000]),
                    "max_cut_percent": rng.choice([1, 5, 12.5, 20, 33.3, 60]),
                    "cost_center_ids": rng.choice([[], [1], [2, 4], [1, 3, 5]]),
                    "protected_category_ids": rng.choice([[], [4], [5, 8], [4, 5, 6, 7, 8]]),
                },
            )
        )

    # Error contracts: the engine must answer with the same status and error code.
    requests += [
        _get("/forecast/closing", as_of="2025-02-30"),
        _get("/budgets/variance/drivers", start_date="2025-06-01", end_date="2025-01-01"),
        _get("/budgets/variance/drivers", start_date="2025-06-01"),
        _post("/simulations/goal-seek", {"start_date": "2025-01-01", "end_date": "2025-06-30", "target_savings": 0}),
        _post(
            "/simulations/goal-seek", {"start_date": "2025-01-01", "end_date": "2025-06-30", "target_savings": 1000, "max_cut_percent": 75}
        ),
        _post("/simulations/goal-seek", {"start_date": "2025-07-01", "end_date": "2025-06-30", "target_savings": 1000}),
        _get("/costs/overview", start_date="2025-06-01", end_date="2025-01-01"),
        _get("/costs/overview", start_date="2025-06-01"),
        _get("/costs/overview", start_date="2025-13-01", end_date="2025-12-31"),
        _get("/costs/aggregate", start_date="2025-01-01", end_date="2025-12-31", group_by=["weekday"]),
        _get("/waste/ranking", end_date="2026-01-31", lookback_months=13),
        _get("/anomalies/detect", end_date="2026-01-31", threshold_z=0.5),
        _get("/opportunities/quick-wins", end_date="2026-01-31", minimum_total=10),
        _get("/budgets/variance", start_date="2025-01-01", end_date="2025-12-31", top_n=0),
        _post("/simulations/run", {"start_date": "2025-01-01", "end_date": "2025-01-31", "center_cuts": [], "category_cuts": []}),
        _post(
            "/simulations/run",
            {"start_date": "2025-02-01", "end_date": "2025-01-31", "center_cuts": [{"cost_center_id": 1, "percent_cut": 5}]},
        ),
        _post(
            "/simulations/run",
            {"start_date": "2025-01-01", "end_date": "2025-01-31", "center_cuts": [{"cost_center_id": 1, "percent_cut": 150}]},
        ),
        _post(
            "/simulations/run",
            {
                "start_date": "2025-01-01",
                "end_date": "2025-01-31",
                "center_cuts": [{"cost_center_id": 1, "percent_cut": 5}, {"cost_center_id": 1, "percent_cut": 6}],
            },
        ),
        _post(
            "/simulations/compare",
            {"start_date": "2025-01-01", "end_date": "2025-01-31", "scenarios": [{"scenario_name": "Unico", **fixed_scenarios[0]}]},
        ),
        _post(
            "/simulations/compare",
            {
                "start_date": "2025-01-01",
                "end_date": "2025-01-31",
                "scenarios": [{"scenario_name": "Plano", **fixed_scenarios[0]}, {"scenario_name": " plano ", **fixed_scenarios[1]}],
            },
        ),
        _post(
            "/simulations/compare",
            {
                "start_date": "2025-01-01",
                "end_date": "2025-01-31",
                "scenarios": [{"scenario_name": "AB", **fixed_scenarios[0]}, {"scenario_name": "Outro", **fixed_scenarios[1]}],
            },
        ),
        _get("/budgets/matrix", start_date="2025-06-01", end_date="2025-01-01"),
        _get("/budgets/matrix", start_date="2023-01-01", end_date="2026-01-31"),
        _get("/waste/ranking", end_date="2025-11-30", lookback_months=3),
        # Input bounds (app/schemas/limits.py) and repeated dimensions.
        _get("/costs/aggregate", start_date="2025-01-01", end_date="2025-12-31", group_by=["month", "month"]),
        _get("/costs/overview", start_date="2000-01-01", end_date="2099-12-31"),
        _get("/budgets/variance/drivers", start_date="2000-01-01", end_date="2099-12-31"),
        _get("/forecast/closing", as_of="2099-12-31"),
        _get("/forecast/closing", as_of="2000-01-01"),
        _get("/forecast/closing", as_of="2100-01-01"),
        _get("/waste/ranking", end_date="1999-12-31"),
        _get("/costs/overview", start_date="0001-01-01", end_date="9999-12-31"),
        _get("/costs/overview", start_date="2025-01-01", end_date="2025-12-31", cost_center_ids=[0]),
        _get("/costs/overview", start_date="2025-01-01", end_date="2025-12-31", cost_center_ids=[2**31]),
        _get("/opportunities/quick-wins", end_date="2026-01-31", minimum_total=1e13),
        _post("/simulations/goal-seek", {"start_date": "2025-01-01", "end_date": "2025-06-30", "target_savings": 1e13}),
        _post(
            "/simulations/run",
            {
                "start_date": "2025-01-01",
                "end_date": "2025-01-31",
                "center_cuts": [{"cost_center_id": index, "percent_cut": 1} for index in range(1, 202)],
            },
        ),
    ]
    return requests


def capture(client: TestClient, request: Request) -> dict[str, Any]:
    url = f"/api/v1{request['path']}"
    is_get = request["method"] == "GET"
    response = client.get(url, params=request["query"]) if is_get else client.post(url, json=request["body"])
    body = response.json()
    if response.status_code >= 400:
        # Error details (Pydantic messages) are not part of the parity contract.
        body = {"code": body.get("code")}
    return {"request": request, "status": response.status_code, "body": body}


def _write_json(path: Path, payload: Any) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(payload, ensure_ascii=False, indent=1) + "\n", encoding="utf-8", newline="\n")


def main() -> None:
    dataset = export_dataset()
    _write_json(DATASET_FILE, dataset)

    rng = random.Random(20261016)
    with TestClient(app) as client:
        cases = [capture(client, request) for request in request_matrix(rng)]
    # No timestamp: CI regenerates these files and fails on any diff.
    _write_json(GOLDEN_FILE, {"cases": cases})

    print(f"Dataset: {len(dataset['cost_entries'])} cost entries, {len(dataset['budget_entries'])} budget entries -> {DATASET_FILE}")
    print(f"Golden: {len(cases)} cases -> {GOLDEN_FILE}")


if __name__ == "__main__":
    main()
