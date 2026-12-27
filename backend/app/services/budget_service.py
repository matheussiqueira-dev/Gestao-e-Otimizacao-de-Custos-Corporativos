from __future__ import annotations

from datetime import date, timedelta

from app.repositories.cost_repository import CostRepository
from app.schemas.budgets import (
    BudgetMatrixCell,
    BudgetMatrixResponse,
    BudgetMatrixRow,
    BudgetStatus,
    BudgetVarianceDriversResponse,
    BudgetVarianceItem,
    BudgetVarianceResponse,
    CategoryVarianceDriver,
    MonthlyVariance,
)
from app.schemas.costs import DimensionScope
from app.services.periods import months_between, whole_months


def _compare(planned: float, actual: float, tolerance_percent: float) -> tuple[float, float, float, float, BudgetStatus]:
    """(planned, actual, variance, variance %, status), rounded to cents."""
    planned, actual = round(planned, 2), round(actual, 2)
    variance = round(actual - planned, 2)
    if planned > 0:
        variance_percent = round((variance / planned) * 100, 2)
    elif actual > 0:
        variance_percent = 100.0
    else:
        variance_percent = 0.0

    status: BudgetStatus
    if planned <= 0 and actual > 0:
        status = "over_budget"
    elif abs(variance_percent) <= tolerance_percent:
        status = "on_track"
    else:
        status = "over_budget" if variance_percent > tolerance_percent else "under_budget"
    return planned, actual, variance, variance_percent, status


class BudgetService:
    def __init__(self, repository: CostRepository) -> None:
        self.repository = repository

    def variance_by_center(
        self,
        period_start: date,
        period_end: date,
        cost_center_ids: list[int] | None = None,
        tolerance_percent: float = 3.0,
        include_on_track: bool = True,
        top_n: int | None = None,
    ) -> BudgetVarianceResponse:
        period_start, period_end = whole_months(period_start, period_end)
        rows = self.repository.get_budget_vs_actual_by_center(
            start_date=period_start,
            end_date=period_end,
            cost_center_ids=cost_center_ids,
        )

        all_items: list[BudgetVarianceItem] = []
        for row in rows:
            planned, actual, variance, variance_percent, status = _compare(row["planned_amount"], row["actual_amount"], tolerance_percent)

            all_items.append(
                BudgetVarianceItem(
                    cost_center_id=row["cost_center_id"],
                    cost_center=row["cost_center"],
                    planned_amount=planned,
                    actual_amount=actual,
                    variance_amount=variance,
                    variance_percent=variance_percent,
                    status=status,
                )
            )

        # Totals describe the whole period/selection; include_on_track and top_n
        # only shape the returned item list.
        total_planned = round(sum(item.planned_amount for item in all_items), 2)
        total_actual = round(sum(item.actual_amount for item in all_items), 2)
        total_variance = round(total_actual - total_planned, 2)

        items = [item for item in all_items if include_on_track or item.status != "on_track"]
        items.sort(key=lambda item: abs(item.variance_amount), reverse=True)
        if top_n is not None:
            items = items[:top_n]

        return BudgetVarianceResponse(
            period_start=period_start,
            period_end=period_end,
            tolerance_percent=tolerance_percent,
            total_planned=total_planned,
            total_actual=total_actual,
            total_variance=total_variance,
            items=items,
        )

    def monthly_matrix(
        self, period_start: date, period_end: date, cost_center_ids: list[int] | None = None, tolerance_percent: float = 3.0
    ) -> BudgetMatrixResponse:
        """Budget x actual of every cost center in every month, with totals on both axes."""
        period_start, period_end = whole_months(period_start, period_end)
        months = months_between(period_start, period_end)
        centers = [item for item in self.repository.list_cost_centers() if not cost_center_ids or item["id"] in cost_center_ids]
        actual = {
            (row["cost_center_id"], row["month"]): row["total_amount"]
            for row in self.repository.get_monthly_center_totals(
                period_start, period_end, scope=DimensionScope(cost_center_ids=cost_center_ids or [])
            )
        }
        planned = {
            (row["cost_center_id"], row["month"]): row["planned_amount"]
            for row in self.repository.get_monthly_center_budget(period_start, period_end, cost_center_ids or None)
        }

        def cell(keys: list[tuple[int, date]], month: date | None) -> BudgetMatrixCell:
            values = _compare(sum(planned.get(key, 0.0) for key in keys), sum(actual.get(key, 0.0) for key in keys), tolerance_percent)
            return BudgetMatrixCell(
                month=month,
                planned_amount=values[0],
                actual_amount=values[1],
                variance_amount=values[2],
                variance_percent=values[3],
                status=values[4],
            )

        ids = [center["id"] for center in centers]
        return BudgetMatrixResponse(
            period_start=period_start,
            period_end=period_end,
            tolerance_percent=tolerance_percent,
            months=months,
            rows=[
                BudgetMatrixRow(
                    cost_center_id=center["id"],
                    cost_center=center["name"],
                    cells=[cell([(center["id"], month)], month) for month in months],
                    total=cell([(center["id"], month) for month in months], None),
                )
                for center in centers
            ],
            month_totals=[cell([(center_id, month) for center_id in ids], month) for month in months],
            total=cell([(center_id, month) for center_id in ids for month in months], None),
        )

    def variance_drivers(
        self, period_start: date, period_end: date, cost_center_ids: list[int] | None = None
    ) -> BudgetVarianceDriversResponse:
        """Explains a budget variance by category and by month for one or more cost centers."""
        period_start, period_end = whole_months(period_start, period_end)
        scope = DimensionScope(cost_center_ids=cost_center_ids or [])
        days = (period_end - period_start).days + 1
        basis_end = period_start - timedelta(days=1)
        basis_start = basis_end - timedelta(days=days - 1)

        current = self.repository.get_category_totals(period_start, period_end, scope=scope)
        previous = self.repository.get_category_totals(basis_start, basis_end, scope=scope)
        actual_by_category = {row["category_id"]: row["total_amount"] for row in current}
        previous_by_category = {row["category_id"]: row["total_amount"] for row in previous}
        names = {row["category_id"]: row["category"] for row in [*previous, *current]}

        planned_by_month: dict[date, float] = {}
        for row in self.repository.get_monthly_center_budget(period_start, period_end, cost_center_ids or None):
            planned_by_month[row["month"]] = planned_by_month.get(row["month"], 0.0) + row["planned_amount"]
        actual_by_month: dict[date, float] = {}
        center_names: dict[int, str] = {}
        for row in self.repository.get_monthly_center_totals(period_start, period_end, scope=scope):
            actual_by_month[row["month"]] = actual_by_month.get(row["month"], 0.0) + row["total_amount"]
            center_names.setdefault(row["cost_center_id"], row["cost_center"])

        planned = sum(planned_by_month.values())
        # Sums and category order follow ids, so the demo engine can mirror them exactly.
        actual = sum(actual_by_category[category_id] for category_id in sorted(actual_by_category))
        variance = actual - planned
        previous_total = sum(previous_by_category[category_id] for category_id in sorted(previous_by_category))
        use_previous = previous_total > 0
        basis = previous_by_category if use_previous else actual_by_category
        basis_total = previous_total if use_previous else actual

        drivers: list[CategoryVarianceDriver] = []
        for category_id in sorted(names):
            share = basis.get(category_id, 0.0) / basis_total if basis_total else 0.0
            allocated = planned * share
            category_actual = actual_by_category.get(category_id, 0.0)
            category_variance = category_actual - allocated
            drivers.append(
                CategoryVarianceDriver(
                    category_id=category_id,
                    category=names[category_id],
                    allocated_budget=round(allocated, 2),
                    actual_amount=round(category_actual, 2),
                    variance_amount=round(category_variance, 2),
                    share_of_variance=round(category_variance / variance * 100, 2) if variance else 0.0,
                )
            )
        drivers.sort(key=lambda item: abs(item.variance_amount), reverse=True)

        by_month = [
            MonthlyVariance(
                month=month,
                planned_amount=round(planned_by_month.get(month, 0.0), 2),
                actual_amount=round(actual_by_month.get(month, 0.0), 2),
                variance_amount=round(actual_by_month.get(month, 0.0) - planned_by_month.get(month, 0.0), 2),
            )
            for month in sorted({*planned_by_month, *actual_by_month})
        ]

        return BudgetVarianceDriversResponse(
            period_start=period_start,
            period_end=period_end,
            cost_center_ids=sorted(cost_center_ids or center_names),
            cost_centers=[center_names[center_id] for center_id in sorted(center_names)],
            planned_amount=round(planned, 2),
            actual_amount=round(actual, 2),
            variance_amount=round(variance, 2),
            variance_percent=round(variance / planned * 100, 2) if planned else None,
            allocation_basis="previous_period" if use_previous else "current_mix",
            basis_period_start=basis_start if use_previous else None,
            basis_period_end=basis_end if use_previous else None,
            by_category=drivers,
            by_month=by_month,
        )
