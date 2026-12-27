"""Bounds for every externally supplied value.

Outside them, date arithmetic overflows, ids do not fit the INTEGER columns and
responses can grow without limit. The demo engine mirrors these values in
frontend/lib/server/demo/limits.ts.
"""

from datetime import date
from typing import Annotated

from fastapi import Query
from pydantic import Field

MIN_DATE = date(2000, 1, 1)
MAX_DATE = date(2099, 12, 31)
MAX_ENTITY_ID = 2**31 - 1
MAX_AMOUNT = 1e12  # the columns are NUMERIC(14, 2)
MAX_LIST_ITEMS = 200
MAX_MATRIX_MONTHS = 36

CalendarDate = Annotated[date, Field(ge=MIN_DATE, le=MAX_DATE)]
# FastAPI drops Field constraints from a parameter whose default is Query(...).
RequiredDateQuery = Annotated[date, Query(ge=MIN_DATE, le=MAX_DATE)]
EntityId = Annotated[int, Field(ge=1, le=MAX_ENTITY_ID)]
