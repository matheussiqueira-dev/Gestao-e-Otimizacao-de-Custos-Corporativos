from datetime import date
from typing import ClassVar

import pytest
from pydantic import ValidationError

from app.schemas.costs import DimensionScope
from app.schemas.simulations import GoalSeekRequest
from app.services import BudgetService, ForecastService, GoalSeekService
from app.services.forecasting import fit_damped_holt, forecast

# --- forecasting ---------------------------------------------------------------


def test_holt_tracks_a_linear_trend_exactly() -> None:
    model = fit_damped_holt([100.0, 110.0, 120.0, 130.0, 140.0])

    point, lower, upper = forecast(model, 2)

    assert model.method == "damped_holt"
    assert model.sigma == 0.0
    assert point == pytest.approx(160.0)
    assert lower == upper == point


def test_holt_handles_short_and_empty_series() -> None:
    assert fit_damped_holt([]).method == "empty"
    short = fit_damped_holt([10.0, 20.0])
    assert short.method == "mean"
    assert forecast(short, 3)[0] == pytest.approx(15.0)


def test_forecast_is_never_negative_and_interval_widens() -> None:
    model = fit_damped_holt([500.0, 300.0, 200.0, 50.0, 80.0, 10.0])

    near = forecast(model, 1)
    far = forecast(model, 6)

    assert near[0] >= 0
    assert far[0] >= 0
    assert (far[2] - far[0]) >= (near[2] - near[0])


# --- fake repository -----------------------------------------------------------


class FakeRepository:
    """Two cost centers, monthly data Jan-Jun 2025, budget for the whole year."""

    centers: ClassVar[dict[int, str]] = {1: "Operacoes", 2: "Tecnologia"}

    def list_cost_centers(self):
        return [{"id": center_id, "code": f"CC-{center_id}", "name": name} for center_id, name in self.centers.items()]

    def get_reference_date_range(self):
        return {"min_date": date(2025, 1, 15), "max_date": date(2025, 6, 15)}

    def get_monthly_center_totals(self, start_date, end_date, scope=None):
        rows = []
        for month in range(1, 7):
            current = date(2025, month, 1)
            if not start_date <= current <= end_date:
                continue
            for center_id, name in self.centers.items():
                if scope and scope.cost_center_ids and center_id not in scope.cost_center_ids:
                    continue
                rows.append(
                    {"month": current, "cost_center_id": center_id, "cost_center": name, "total_amount": 1000.0 * center_id + 100 * month}
                )
        return rows

    def get_monthly_center_budget(self, start_date, end_date, cost_center_ids=None):
        return [
            {"month": date(2025, month, 1), "cost_center_id": center_id, "planned_amount": 1000.0 * center_id}
            for month in range(1, 13)
            for center_id in self.centers
            if (not cost_center_ids or center_id in cost_center_ids) and start_date <= date(2025, month, 1) <= end_date
        ]

    def get_category_totals(self, start_date, end_date, scope=None):
        if start_date.year < 2025:
            return [
                {"category_id": 10, "category": "Energia", "total_amount": 300.0},
                {"category_id": 20, "category": "Viagens", "total_amount": 100.0},
            ]
        return [
            {"category_id": 10, "category": "Energia", "total_amount": 600.0},
            {"category_id": 20, "category": "Viagens", "total_amount": 600.0},
        ]

    def get_simulation_matrix(self, filters):
        current = filters.start_date.year == 2025
        return [
            {
                "cost_center_id": 1,
                "cost_center_name": "Operacoes",
                "category_id": 10,
                "category_name": "Energia",
                "total_amount": 1000.0 if current else 800.0,
            },
            {
                "cost_center_id": 1,
                "cost_center_name": "Operacoes",
                "category_id": 20,
                "category_name": "Viagens",
                "total_amount": 500.0,
            },
            {
                "cost_center_id": 2,
                "cost_center_name": "Tecnologia",
                "category_id": 10,
                "category_name": "Energia",
                "total_amount": 2000.0 if current else 1900.0,
            },
        ]


# --- closing forecast ----------------------------------------------------------


def test_closing_forecast_is_bottom_up_and_compares_with_budget() -> None:
    result = ForecastService(FakeRepository()).closing_forecast()  # type: ignore[arg-type]

    assert result.as_of_month == date(2025, 6, 1)
    assert [month.forecast is None for month in result.months] == [True] * 6 + [False] * 6
    assert result.projected_total == pytest.approx(sum(center.projected_total for center in result.by_cost_center))
    assert result.budget_total == 36000.0
    assert result.by_cost_center[0].status == "over_budget"


def test_closing_forecast_has_no_budget_with_category_filters() -> None:
    result = ForecastService(FakeRepository()).closing_forecast(scope=DimensionScope(category_ids=[10]))  # type: ignore[arg-type]

    assert result.budget_comparable is False
    assert result.budget_total is None
    assert {center.status for center in result.by_cost_center} == {"no_budget"}


def test_closing_forecast_backtests_from_an_earlier_month() -> None:
    result = ForecastService(FakeRepository()).closing_forecast(as_of=date(2025, 3, 31))  # type: ignore[arg-type]

    april = result.months[3]
    assert april.actual is not None
    assert april.forecast is not None


# --- budget variance drivers ---------------------------------------------------


def test_drivers_split_the_budget_by_previous_mix_and_add_up() -> None:
    result = BudgetService(FakeRepository()).variance_drivers(date(2025, 1, 1), date(2025, 6, 30), [1])  # type: ignore[arg-type]

    assert result.allocation_basis == "previous_period"
    assert result.planned_amount == 6000.0
    by_name = {item.category: item for item in result.by_category}
    assert by_name["Energia"].allocated_budget == 4500.0  # 75% of the plan, from the previous mix
    assert sum(item.variance_amount for item in result.by_category) == pytest.approx(result.variance_amount)
    assert len(result.by_month) == 6


# --- goal seek -----------------------------------------------------------------


def _goal(**overrides) -> GoalSeekRequest:
    return GoalSeekRequest(start_date=date(2025, 1, 1), end_date=date(2025, 6, 30), **{"target_savings": 150.0, **overrides})


def test_goal_seek_cuts_excess_growth_first() -> None:
    result = GoalSeekService(FakeRepository()).plan(_goal())  # type: ignore[arg-type]

    assert result.achievable
    assert result.items[0].category == "Energia"
    assert result.items[0].cost_center == "Operacoes"
    assert result.items[0].growth_cut == 150.0
    assert result.achieved_savings == 150.0


def test_goal_seek_spreads_the_rest_uniformly_within_caps() -> None:
    result = GoalSeekService(FakeRepository()).plan(_goal(target_savings=500.0, max_cut_percent=20))  # type: ignore[arg-type]

    assert result.achievable
    assert result.achieved_savings == 500.0
    assert all(item.cut_percent <= 20.0 for item in result.items)


def test_goal_seek_reports_shortfall_and_respects_protected_categories() -> None:
    result = GoalSeekService(FakeRepository()).plan(_goal(target_savings=10_000.0, protected_category_ids=[20]))  # type: ignore[arg-type]

    assert not result.achievable
    assert result.max_achievable_savings == 600.0  # 20% of the two unprotected buckets
    assert result.shortfall == 9400.0
    assert all(item.category_id != 20 for item in result.items)


def test_goal_seek_validates_inputs() -> None:
    with pytest.raises(ValidationError):
        _goal(target_savings=0)
    with pytest.raises(ValidationError):
        _goal(max_cut_percent=80)


# --- budget matrix -------------------------------------------------------------


def test_budget_matrix_totals_agree_on_both_axes_and_cover_whole_months() -> None:
    matrix = BudgetService(FakeRepository()).monthly_matrix(date(2025, 2, 10), date(2025, 7, 5))  # type: ignore[arg-type]

    assert (matrix.period_start, matrix.period_end) == (date(2025, 2, 1), date(2025, 7, 31))
    assert matrix.months[-1] == date(2025, 7, 1)
    assert [row.cost_center for row in matrix.rows] == ["Operacoes", "Tecnologia"]
    assert sum(cell.actual_amount for cell in matrix.month_totals) == matrix.total.actual_amount
    assert sum(row.total.variance_amount for row in matrix.rows) == matrix.total.variance_amount
    # February, Operacoes: 1,200 spent against 1,000 planned. July has budget but no cost.
    first = matrix.rows[0].cells[0]
    assert (first.planned_amount, first.actual_amount, first.variance_percent, first.status) == (1000.0, 1200.0, 20.0, "over_budget")
    assert matrix.rows[0].cells[-1].status == "under_budget"


def test_budget_matrix_filters_cost_centers() -> None:
    matrix = BudgetService(FakeRepository()).monthly_matrix(date(2025, 1, 1), date(2025, 1, 31), [2])  # type: ignore[arg-type]

    assert [row.cost_center_id for row in matrix.rows] == [2]
    assert matrix.total == matrix.rows[0].total
