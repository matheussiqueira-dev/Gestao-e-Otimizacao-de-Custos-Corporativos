from __future__ import annotations

from datetime import date
from typing import Literal

from pydantic import BaseModel, Field

BudgetStatus = Literal["over_budget", "on_track", "under_budget"]


class BudgetVarianceItem(BaseModel):
    cost_center_id: int
    cost_center: str
    planned_amount: float
    actual_amount: float
    variance_amount: float
    variance_percent: float
    status: BudgetStatus


class BudgetVarianceResponse(BaseModel):
    period_start: date
    period_end: date
    tolerance_percent: float = Field(ge=0, le=100)
    total_planned: float
    total_actual: float
    total_variance: float
    items: list[BudgetVarianceItem]


class BudgetMatrixCell(BaseModel):
    month: date | None  # null in totals over the period
    planned_amount: float
    actual_amount: float
    variance_amount: float
    variance_percent: float
    status: BudgetStatus


class BudgetMatrixRow(BaseModel):
    cost_center_id: int
    cost_center: str
    cells: list[BudgetMatrixCell]
    total: BudgetMatrixCell


class BudgetMatrixResponse(BaseModel):
    period_start: date
    period_end: date
    tolerance_percent: float
    months: list[date]
    rows: list[BudgetMatrixRow]
    month_totals: list[BudgetMatrixCell]
    total: BudgetMatrixCell


class CategoryVarianceDriver(BaseModel):
    category_id: int
    category: str
    allocated_budget: float
    actual_amount: float
    variance_amount: float
    share_of_variance: float


class MonthlyVariance(BaseModel):
    month: date
    planned_amount: float
    actual_amount: float
    variance_amount: float


class BudgetVarianceDriversResponse(BaseModel):
    period_start: date
    period_end: date
    cost_center_ids: list[int]
    cost_centers: list[str]
    planned_amount: float
    actual_amount: float
    variance_amount: float
    variance_percent: float | None
    # Budgets exist per cost center; they are spread over categories by the mix of
    # the previous equivalent period ("previous_period") or, without history, by
    # the current mix ("current_mix"). Category variances always add up to the total.
    allocation_basis: Literal["previous_period", "current_mix"]
    basis_period_start: date | None
    basis_period_end: date | None
    by_category: list[CategoryVarianceDriver]
    by_month: list[MonthlyVariance]
