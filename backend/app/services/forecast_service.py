"""Year-end closing projection: actuals to date plus a damped-Holt forecast of
the remaining months, compared with the annual budget.

The projection is bottom-up: one model per cost center, and every total
(monthly and annual) is the sum of the centers, so the company view, the
filtered views and the per-center table always agree.
"""

from __future__ import annotations

from datetime import date

from dateutil.relativedelta import relativedelta

from app.repositories.cost_repository import CostRepository
from app.schemas.costs import DimensionScope
from app.schemas.forecast import CenterProjection, ClosingForecastResponse, ForecastModelInfo, ForecastMonth, ProjectionStatus
from app.services.forecasting import HoltModel, fit_damped_holt, forecast

HISTORY_MONTHS = 24
STATUS_TOLERANCE_PERCENT = 3.0


def _months(start: date, end: date) -> list[date]:
    months: list[date] = []
    current = start
    while current <= end:
        months.append(current)
        current = current + relativedelta(months=1)
    return months


def _series(totals: dict[date, float], as_of_month: date) -> list[float]:
    """Monthly values from the first month with data up to as_of_month, gaps filled with zero."""
    return [totals.get(month, 0.0) for month in _months(min(totals), as_of_month)] if totals else []


def _status(variance_percent: float | None) -> ProjectionStatus:
    if variance_percent is None:
        return "no_budget"
    if abs(variance_percent) <= STATUS_TOLERANCE_PERCENT:
        return "on_track"
    return "over_budget" if variance_percent > STATUS_TOLERANCE_PERCENT else "under_budget"


def _r2(value: float | None) -> float | None:
    return round(value, 2) if value is not None else None


def _model_info(model: HoltModel) -> ForecastModelInfo:
    return ForecastModelInfo(
        method=model.method,  # type: ignore[arg-type]
        alpha=model.alpha,
        beta=model.beta,
        phi=model.phi,
        sigma=round(model.sigma, 2),
        history_months=model.history_months,
    )


class ForecastService:
    def __init__(self, repository: CostRepository) -> None:
        self.repository = repository

    def closing_forecast(self, as_of: date | None = None, scope: DimensionScope | None = None) -> ClosingForecastResponse:
        scope = scope or DimensionScope()
        budget_comparable = not (scope.project_ids or scope.category_ids)
        if as_of is None:
            as_of = self.repository.get_reference_date_range()["max_date"]
        if as_of is None:
            return self._empty_response(date.today().year, budget_comparable)

        as_of_month = as_of.replace(day=1)
        year = as_of_month.year
        year_start, year_end = date(year, 1, 1), date(year, 12, 31)
        history_start = as_of_month - relativedelta(months=HISTORY_MONTHS - 1)
        as_of_month_end = as_of_month + relativedelta(months=1) - relativedelta(days=1)
        forecast_months = [month for month in _months(year_start, date(year, 12, 1)) if month > as_of_month]

        # History used to fit the models: only data up to as_of (supports backtesting).
        center_names: dict[int, str] = {}
        center_history: dict[int, dict[date, float]] = {}
        for row in self.repository.get_monthly_center_totals(history_start, as_of_month_end, scope=scope):
            center_names.setdefault(row["cost_center_id"], row["cost_center"])
            center_history.setdefault(row["cost_center_id"], {})[row["month"]] = row["total_amount"]

        # Actuals of the whole year, shown even after as_of (backtest comparison).
        actual_by_month: dict[date, float] = {}
        actual_by_center: dict[int, float] = {}
        for row in self.repository.get_monthly_center_totals(year_start, year_end, scope=scope):
            actual_by_month[row["month"]] = actual_by_month.get(row["month"], 0.0) + row["total_amount"]
            if row["month"] <= as_of_month:
                actual_by_center[row["cost_center_id"]] = actual_by_center.get(row["cost_center_id"], 0.0) + row["total_amount"]

        budget_by_month: dict[date, float] = {}
        budget_by_center: dict[int, float] = {}
        if budget_comparable:
            for row in self.repository.get_monthly_center_budget(year_start, year_end, scope.cost_center_ids or None):
                budget_by_month[row["month"]] = budget_by_month.get(row["month"], 0.0) + row["planned_amount"]
                budget_by_center[row["cost_center_id"]] = budget_by_center.get(row["cost_center_id"], 0.0) + row["planned_amount"]

        point_by_month: dict[date, float] = {}
        lower_by_month: dict[date, float] = {}
        upper_by_month: dict[date, float] = {}
        projections: list[CenterProjection] = []
        for center_id, name in center_names.items():
            model = fit_damped_holt(_series(center_history[center_id], as_of_month))
            points: list[float] = []
            for horizon, month in enumerate(forecast_months, start=1):
                point, lower, upper = forecast(model, horizon)
                points.append(point)
                point_by_month[month] = point_by_month.get(month, 0.0) + point
                lower_by_month[month] = lower_by_month.get(month, 0.0) + lower
                upper_by_month[month] = upper_by_month.get(month, 0.0) + upper
            actual = actual_by_center.get(center_id, 0.0)
            projected = actual + sum(points)
            budget = budget_by_center.get(center_id) if budget_comparable else None
            variance = projected - budget if budget else None
            variance_percent = variance / budget * 100 if variance is not None and budget else None
            projections.append(
                CenterProjection(
                    cost_center_id=center_id,
                    cost_center=name,
                    model=_model_info(model),
                    actual_to_date=round(actual, 2),
                    projected_total=round(projected, 2),
                    budget_total=_r2(budget),
                    projected_variance=_r2(variance),
                    projected_variance_percent=_r2(variance_percent),
                    status=_status(_r2(variance_percent)),
                )
            )
        # Largest projected overrun first; centers without budget last.
        projections.sort(key=lambda item: item.projected_variance if item.projected_variance is not None else float("-inf"), reverse=True)

        months = [
            ForecastMonth(
                month=month,
                actual=_r2(actual_by_month.get(month)),
                forecast=_r2(point_by_month.get(month)),
                lower=_r2(lower_by_month.get(month)),
                upper=_r2(upper_by_month.get(month)),
                budget=_r2(budget_by_month.get(month)),
            )
            for month in _months(year_start, date(year, 12, 1))
        ]

        actual_to_date = sum(value for month, value in actual_by_month.items() if month <= as_of_month)
        forecast_remaining = sum(point_by_month.values())
        projected_total = actual_to_date + forecast_remaining
        budget_total = sum(budget_by_month.values()) if budget_comparable else None
        budget_to_date = sum(value for month, value in budget_by_month.items() if month <= as_of_month) if budget_comparable else None
        variance = projected_total - budget_total if budget_total else None
        variance_percent = variance / budget_total * 100 if variance is not None and budget_total else None

        return ClosingForecastResponse(
            year=year,
            as_of_month=as_of_month,
            budget_comparable=budget_comparable,
            method="damped_holt_by_cost_center",
            months=months,
            actual_to_date=round(actual_to_date, 2),
            forecast_remaining=round(forecast_remaining, 2),
            projected_total=round(projected_total, 2),
            projected_lower=round(actual_to_date + sum(lower_by_month.values()), 2),
            projected_upper=round(actual_to_date + sum(upper_by_month.values()), 2),
            budget_total=_r2(budget_total),
            budget_to_date=_r2(budget_to_date),
            projected_variance=_r2(variance),
            projected_variance_percent=_r2(variance_percent),
            by_cost_center=projections,
        )

    @staticmethod
    def _empty_response(year: int, budget_comparable: bool) -> ClosingForecastResponse:
        return ClosingForecastResponse(
            year=year,
            as_of_month=None,
            budget_comparable=budget_comparable,
            method="damped_holt_by_cost_center",
            months=[],
            actual_to_date=0.0,
            forecast_remaining=0.0,
            projected_total=0.0,
            projected_lower=0.0,
            projected_upper=0.0,
            budget_total=None,
            budget_to_date=None,
            projected_variance=None,
            projected_variance_percent=None,
            by_cost_center=[],
        )
