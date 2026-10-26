/**
 * Port of backend/app/services/forecasting.py (damped-trend Holt with a
 * deterministic grid search). Same grid, same loop order and the same
 * expression shapes, so results are bit-identical to the API.
 */

const ALPHAS = [0.1, 0.2, 0.3, 0.4, 0.5, 0.6, 0.7, 0.8, 0.9];
const BETAS = [0.05, 0.1, 0.2, 0.3];
const PHIS = [0.8, 0.9, 0.95, 0.98, 1.0];
const Z_80 = 1.2815515655446004;

export type HoltModel = {
  method: "damped_holt" | "mean" | "empty";
  level: number;
  trend: number;
  phi: number;
  sigma: number;
  historyMonths: number;
  alpha: number | null;
  beta: number | null;
};

export function fitDampedHolt(values: number[]): HoltModel {
  const n = values.length;
  if (n === 0) {
    return { method: "empty", level: 0, trend: 0, phi: 1, sigma: 0, historyMonths: 0, alpha: null, beta: null };
  }
  if (n < 3) {
    let total = 0;
    for (const value of values) {
      total += value;
    }
    return { method: "mean", level: total / n, trend: 0, phi: 1, sigma: 0, historyMonths: n, alpha: null, beta: null };
  }

  let best: { sse: number; alpha: number; beta: number; phi: number; level: number; trend: number } | null = null;
  for (const alpha of ALPHAS) {
    for (const beta of BETAS) {
      for (const phi of PHIS) {
        let level = values[0];
        let trend = values[1] - values[0];
        let sse = 0;
        for (let t = 1; t < n; t += 1) {
          const error = values[t] - (level + phi * trend);
          sse += error * error;
          const newLevel = alpha * values[t] + (1 - alpha) * (level + phi * trend);
          trend = beta * (newLevel - level) + (1 - beta) * phi * trend;
          level = newLevel;
        }
        if (best === null || sse < best.sse) {
          best = { sse, alpha, beta, phi, level, trend };
        }
      }
    }
  }

  const chosen = best!;
  return {
    method: "damped_holt",
    level: chosen.level,
    trend: chosen.trend,
    phi: chosen.phi,
    sigma: Math.sqrt(chosen.sse / (n - 1)),
    historyMonths: n,
    alpha: chosen.alpha,
    beta: chosen.beta
  };
}

/** Point forecast and 80% interval `horizon` steps ahead (never negative). */
export function forecast(model: HoltModel, horizon: number): [number, number, number] {
  let damping = 0;
  let power = 1;
  for (let step = 0; step < horizon; step += 1) {
    power *= model.phi;
    damping += power;
  }
  const point = Math.max(0, model.level + damping * model.trend);
  const halfWidth = Z_80 * model.sigma * Math.sqrt(horizon);
  return [point, Math.max(0, point - halfWidth), point + halfWidth];
}
