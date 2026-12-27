"""Evidence for keeping float after the SQL aggregation.

Postgres sums NUMERIC exactly and each aggregate becomes a float once. These
tests compare every kind of sum the services do with exact Decimal arithmetic,
at volumes far above the product's: no total is off by a single cent.
"""

import random
from datetime import date
from decimal import Decimal

import pytest

from app.schemas.simulations import SimulationRequest
from app.services import BudgetService, SimulationService

CENT = Decimal("0.01")


def _amounts(seed: int, count: int, limit_cents: int) -> list[Decimal]:
    rng = random.Random(seed)  # noqa: S311 - reproducible test data, not a secret
    return [Decimal(rng.randint(1, limit_cents)) / 100 for _ in range(count)]


@pytest.mark.parametrize("seed", range(20))
def test_float_totals_match_decimal_to_the_cent(seed: int) -> None:
    amounts = _amounts(seed, count=5_000, limit_cents=10**9)  # up to R$ 10 million each, R$ 25 billion in total
    exact = float(sum(amounts))

    accumulated = 0.0
    for amount in amounts:
        accumulated += float(amount)

    assert round(sum(float(amount) for amount in amounts), 2) == exact
    assert round(accumulated, 2) == exact


def test_largest_column_value_survives_the_conversion() -> None:
    for cents in (1, 10, 99, 10**14 - 1, 10**14 - 3):  # NUMERIC(14, 2) holds up to 999,999,999,999.99
        amount = Decimal(cents) / 100
        assert Decimal(str(round(float(amount), 2))) == amount


class _Repository:
    def __init__(self, amounts: list[Decimal]) -> None:
        self.amounts = amounts

    def get_simulation_matrix(self, filters: object) -> list[dict[str, object]]:
        return [
            {
                "cost_center_id": index % 10 + 1,
                "cost_center_name": f"Centro {index % 10}",
                "category_id": index,
                "category_name": f"Categoria {index}",
                "total_amount": float(amount),
            }
            for index, amount in enumerate(self.amounts, start=1)
        ]

    def get_budget_vs_actual_by_center(self, **_: object) -> list[dict[str, object]]:
        return [
            {
                "cost_center_id": index,
                "cost_center": f"Centro {index}",
                "planned_amount": float(amount),
                "actual_amount": float(amount + CENT),
            }
            for index, amount in enumerate(self.amounts, start=1)
        ]


@pytest.mark.parametrize("seed", range(5))
def test_simulation_is_exact_in_totals_and_within_a_cent_after_percent_cuts(seed: int) -> None:
    amounts = _amounts(seed, count=500, limit_cents=10**9)
    payload = SimulationRequest.model_validate(
        {
            "start_date": "2025-01-01",
            "end_date": "2025-12-31",
            "center_cuts": [{"cost_center_id": index, "percent_cut": 7.5} for index in range(1, 11)],
        }
    )

    result = SimulationService(_Repository(amounts)).run(payload)  # type: ignore[arg-type]

    total = sum(amounts)
    assert result.baseline_total == float(total)
    assert abs(Decimal(str(result.projected_total)) - total * Decimal("0.925")) <= CENT


def test_budget_variance_of_one_cent_per_center_is_not_lost() -> None:
    amounts = _amounts(1, count=300, limit_cents=10**9)

    result = BudgetService(_Repository(amounts)).variance_by_center(date(2025, 1, 1), date(2025, 12, 31))  # type: ignore[arg-type]

    assert result.total_variance == 3.0
    assert {item.variance_amount for item in result.items} == {0.01}
