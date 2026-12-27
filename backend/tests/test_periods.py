from datetime import date

import pytest

from app.services.periods import lookback_window, months_between, whole_months


@pytest.mark.parametrize(
    ("end", "months", "start"),
    [
        (date(2025, 11, 30), 3, date(2025, 9, 1)),
        (date(2025, 2, 28), 3, date(2024, 12, 1)),
        (date(2024, 2, 29), 1, date(2024, 2, 1)),
        (date(2026, 1, 31), 12, date(2025, 2, 1)),
        (date(2026, 1, 15), 3, date(2025, 10, 16)),
    ],
)
def test_lookback_covers_whole_months_when_it_ends_with_one(end: date, months: int, start: date) -> None:
    assert lookback_window(end, months) == (start, end)


def test_whole_months_expands_partial_windows() -> None:
    assert whole_months(date(2025, 3, 10), date(2025, 5, 20)) == (date(2025, 3, 1), date(2025, 5, 31))


def test_months_between_crosses_years() -> None:
    assert months_between(date(2025, 11, 20), date(2026, 1, 2)) == [date(2025, 11, 1), date(2025, 12, 1), date(2026, 1, 1)]
