from typing import Any

from fastapi import APIRouter, Depends, Query
from sqlalchemy.orm import Session

from app.api.dependencies import build_dimension_scope, require_scope
from app.core.cache import cache
from app.db.session import get_db
from app.repositories import CostRepository
from app.schemas.common import ErrorResponse
from app.schemas.forecast import ClosingForecastResponse
from app.schemas.limits import CalendarDate, EntityId
from app.services import ForecastService

ERROR_RESPONSES: dict[int | str, dict[str, Any]] = {
    401: {"model": ErrorResponse, "description": "Missing/invalid API key"},
    403: {"model": ErrorResponse, "description": "Insufficient scope"},
    422: {"model": ErrorResponse, "description": "Validation error"},
    500: {"model": ErrorResponse, "description": "Internal server error"},
}

router = APIRouter(tags=["forecast"])


@router.get("/forecast/closing", response_model=ClosingForecastResponse, responses=ERROR_RESPONSES)
def get_closing_forecast(
    as_of: CalendarDate | None = Query(default=None, description="Last closed month (defaults to the latest data); earlier dates backtest"),
    cost_center_ids: list[EntityId] | None = Query(default=None),
    project_ids: list[EntityId] | None = Query(default=None),
    category_ids: list[EntityId] | None = Query(default=None),
    db: Session = Depends(get_db),
    _auth=Depends(require_scope("analytics:read")),
) -> ClosingForecastResponse | dict:
    scope = build_dimension_scope(cost_center_ids, project_ids, category_ids)
    key = cache.build_key("forecast:closing", as_of=as_of.isoformat() if as_of else None, scope=scope.model_dump())

    def loader() -> dict:
        return ForecastService(CostRepository(db)).closing_forecast(as_of=as_of, scope=scope).model_dump(mode="json")

    return cache.get_or_set_json(key, loader)
