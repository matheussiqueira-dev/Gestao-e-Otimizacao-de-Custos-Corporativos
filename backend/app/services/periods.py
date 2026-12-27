"""Calendar windows shared by the routes and services (mirrored in frontend/lib/server/demo/dates.ts)."""

from datetime import date, timedelta

from dateutil.relativedelta import relativedelta


def month_start(value: date) -> date:
    return value.replace(day=1)


def month_end(value: date) -> date:
    return month_start(value) + relativedelta(months=1) - timedelta(days=1)


def lookback_window(end: date, months: int) -> tuple[date, date]:
    """The `months` months that end on `end`.

    A window that closes with a month covers whole months: 3 months to 30/11
    start on 01/09, not on the 31/08 given by plain month subtraction.
    """
    if end == month_end(end):
        return month_start(end) - relativedelta(months=months - 1), end
    return end - relativedelta(months=months) + timedelta(days=1), end


def whole_months(start: date, end: date) -> tuple[date, date]:
    """Budgets are monthly, so they are only comparable with complete months."""
    return month_start(start), month_end(end)


def months_between(start: date, end: date) -> list[date]:
    """First day of each calendar month touched by [start, end]."""
    count = (end.year - start.year) * 12 + end.month - start.month + 1
    return [month_start(start) + relativedelta(months=index) for index in range(count)]
