from datetime import date
from typing import Literal

from pydantic import BaseModel

ProjectionStatus = Literal["over_budget", "on_track", "under_budget", "no_budget"]


class ForecastModelInfo(BaseModel):
    method: Literal["damped_holt", "mean", "empty"]
    alpha: float | None
    beta: float | None
    phi: float
    sigma: float
    history_months: int


class ForecastMonth(BaseModel):
    month: date
    actual: float | None
    forecast: float | None
    lower: float | None
    upper: float | None
    budget: float | None


class CenterProjection(BaseModel):
    cost_center_id: int
    cost_center: str
    model: ForecastModelInfo
    actual_to_date: float
    projected_total: float
    budget_total: float | None
    projected_variance: float | None
    projected_variance_percent: float | None
    status: ProjectionStatus


class ClosingForecastResponse(BaseModel):
    year: int
    as_of_month: date | None
    # False when project/category filters are active: budgets exist per cost center only.
    budget_comparable: bool
    # Bottom-up: one model per cost center; totals and monthly values are their sums.
    method: Literal["damped_holt_by_cost_center"]
    months: list[ForecastMonth]
    actual_to_date: float
    forecast_remaining: float
    projected_total: float
    projected_lower: float
    projected_upper: float
    budget_total: float | None
    budget_to_date: float | None
    projected_variance: float | None
    projected_variance_percent: float | None
    by_cost_center: list[CenterProjection]
