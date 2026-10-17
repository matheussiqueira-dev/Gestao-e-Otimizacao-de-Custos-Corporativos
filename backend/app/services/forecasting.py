"""Damped-trend Holt exponential smoothing with a deterministic grid search.

Kept dependency-free and written as explicit loops on purpose: the demo engine
(frontend/lib/server/demo/forecasting.ts) mirrors it operation by operation, so
both produce bit-identical forecasts (verified by the golden-file tests).

Seasonality is not modelled: the dataset spans ~13 months, too short to
estimate a yearly seasonal component reliably.
"""

from __future__ import annotations

import math
from dataclasses import dataclass

ALPHAS = (0.1, 0.2, 0.3, 0.4, 0.5, 0.6, 0.7, 0.8, 0.9)
BETAS = (0.05, 0.1, 0.2, 0.3)
PHIS = (0.8, 0.9, 0.95, 0.98, 1.0)
# Two-sided 80% interval under a normal approximation of one-step errors.
Z_80 = 1.2815515655446004


@dataclass(frozen=True)
class HoltModel:
    method: str  # "damped_holt" | "mean" | "empty"
    level: float
    trend: float
    phi: float
    sigma: float
    history_months: int
    alpha: float | None = None
    beta: float | None = None


def fit_damped_holt(values: list[float]) -> HoltModel:
    n = len(values)
    if n == 0:
        return HoltModel(method="empty", level=0.0, trend=0.0, phi=1.0, sigma=0.0, history_months=0)
    if n < 3:
        total = 0.0
        for value in values:
            total += value
        return HoltModel(method="mean", level=total / n, trend=0.0, phi=1.0, sigma=0.0, history_months=n)

    best: tuple[float, float, float, float, float, float] | None = None
    for alpha in ALPHAS:
        for beta in BETAS:
            for phi in PHIS:
                level = values[0]
                trend = values[1] - values[0]
                sse = 0.0
                for t in range(1, n):
                    error = values[t] - (level + phi * trend)
                    sse += error * error
                    new_level = alpha * values[t] + (1 - alpha) * (level + phi * trend)
                    trend = beta * (new_level - level) + (1 - beta) * phi * trend
                    level = new_level
                if best is None or sse < best[0]:
                    best = (sse, alpha, beta, phi, level, trend)

    if best is None:  # unreachable: the grid is never empty
        raise RuntimeError("empty parameter grid")
    sse, alpha, beta, phi, level, trend = best
    return HoltModel(
        method="damped_holt",
        level=level,
        trend=trend,
        phi=phi,
        sigma=math.sqrt(sse / (n - 1)),
        history_months=n,
        alpha=alpha,
        beta=beta,
    )


def forecast(model: HoltModel, horizon: int) -> tuple[float, float, float]:
    """Point forecast and 80% interval `horizon` steps ahead (never negative)."""
    damping = 0.0
    power = 1.0
    for _ in range(horizon):
        power *= model.phi
        damping += power
    point = max(0.0, model.level + damping * model.trend)
    half_width = Z_80 * model.sigma * math.sqrt(horizon)
    return point, max(0.0, point - half_width), point + half_width
