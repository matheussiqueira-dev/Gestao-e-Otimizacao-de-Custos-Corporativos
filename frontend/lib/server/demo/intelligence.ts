/**
 * Ports of ForecastService, BudgetService.variance_drivers and GoalSeekService
 * (backend/app/services). Each function mirrors the Python operation order and
 * summation style (`sum()` -> pySum, `+=` -> plain addition) so results match
 * the API bit for bit; tests/demo-engine.test.ts checks them against goldens.
 */

import type {
  BudgetVarianceDriversResponse,
  CategoryVarianceDriver,
  CenterProjection,
  ClosingForecastResponse,
  ForecastModelInfo,
  ForecastMonth,
  GoalSeekCenter,
  GoalSeekItem,
  GoalSeekResponse,
  MonthlyVariance,
  ProjectionStatus
} from "@/lib/types";

import { addDays, addMonths, daysBetween, monthEnd, monthRange, monthStart } from "./dates";
import { type DemoEngine, type DimensionScope, EMPTY_SCOPE, r2, sortDescending } from "./engine";
import { fitDampedHolt, forecast, type HoltModel } from "./forecasting";
import { pySum } from "./pymath";

const HISTORY_MONTHS = 24;
const STATUS_TOLERANCE_PERCENT = 3;

const optionalR2 = (value: number | null | undefined) => (value === null || value === undefined ? null : r2(value));

function addTo<K>(map: Map<K, number>, key: K, value: number) {
  map.set(key, (map.get(key) ?? 0) + value);
}

// --- Closing forecast ------------------------------------------------------------

/** Monthly values from the first month with data up to asOfMonth, gaps filled with zero. */
function monthlySeries(totals: Map<string, number>, asOfMonth: string): number[] {
  if (totals.size === 0) {
    return [];
  }
  const first = [...totals.keys()].sort()[0];
  return monthRange(first, asOfMonth).map((month) => totals.get(month) ?? 0);
}

function projectionStatus(variancePercent: number | null): ProjectionStatus {
  if (variancePercent === null) {
    return "no_budget";
  }
  if (Math.abs(variancePercent) <= STATUS_TOLERANCE_PERCENT) {
    return "on_track";
  }
  return variancePercent > STATUS_TOLERANCE_PERCENT ? "over_budget" : "under_budget";
}

function modelInfo(model: HoltModel): ForecastModelInfo {
  return {
    method: model.method,
    alpha: model.alpha,
    beta: model.beta,
    phi: model.phi,
    sigma: r2(model.sigma),
    history_months: model.historyMonths
  };
}

function emptyForecast(year: number, budgetComparable: boolean): ClosingForecastResponse {
  return {
    year,
    as_of_month: null,
    budget_comparable: budgetComparable,
    method: "damped_holt_by_cost_center",
    months: [],
    actual_to_date: 0,
    forecast_remaining: 0,
    projected_total: 0,
    projected_lower: 0,
    projected_upper: 0,
    budget_total: null,
    budget_to_date: null,
    projected_variance: null,
    projected_variance_percent: null,
    by_cost_center: []
  };
}

export function closingForecast(engine: DemoEngine, asOf: string | null, scope: DimensionScope = EMPTY_SCOPE): ClosingForecastResponse {
  const budgetComparable = !(scope.projectIds.length > 0 || scope.categoryIds.length > 0);
  const asOfDate = asOf ?? engine.dateRange().max_date;
  if (asOfDate === null) {
    return emptyForecast(new Date().getUTCFullYear(), budgetComparable);
  }

  const asOfMonth = monthStart(asOfDate);
  const yearText = asOfMonth.slice(0, 4);
  const yearStart = `${yearText}-01-01`;
  const yearEnd = `${yearText}-12-31`;
  const yearMonths = monthRange(yearStart, `${yearText}-12-01`);
  const forecastMonths = yearMonths.filter((month) => month > asOfMonth);

  // History used to fit the models: only data up to as_of (supports backtesting).
  const centerNames = new Map<number, string>();
  const centerHistory = new Map<number, Map<string, number>>();
  for (const row of engine.monthlyCenterTotals(addMonths(asOfMonth, -(HISTORY_MONTHS - 1)), monthEnd(asOfMonth), scope)) {
    if (!centerNames.has(row.costCenterId)) {
      centerNames.set(row.costCenterId, row.costCenter);
    }
    const history = centerHistory.get(row.costCenterId) ?? new Map<string, number>();
    history.set(row.month, row.total);
    centerHistory.set(row.costCenterId, history);
  }

  // Actuals of the whole year, shown even after as_of (backtest comparison).
  const actualByMonth = new Map<string, number>();
  const actualByCenter = new Map<number, number>();
  for (const row of engine.monthlyCenterTotals(yearStart, yearEnd, scope)) {
    addTo(actualByMonth, row.month, row.total);
    if (row.month <= asOfMonth) {
      addTo(actualByCenter, row.costCenterId, row.total);
    }
  }

  const budgetByMonth = new Map<string, number>();
  const budgetByCenter = new Map<number, number>();
  if (budgetComparable) {
    for (const row of engine.monthlyCenterBudget(yearStart, yearEnd, scope.costCenterIds)) {
      addTo(budgetByMonth, row.month, row.planned);
      addTo(budgetByCenter, row.costCenterId, row.planned);
    }
  }

  const pointByMonth = new Map<string, number>();
  const lowerByMonth = new Map<string, number>();
  const upperByMonth = new Map<string, number>();
  const projections: CenterProjection[] = [];
  for (const [centerId, name] of centerNames) {
    const model = fitDampedHolt(monthlySeries(centerHistory.get(centerId) ?? new Map(), asOfMonth));
    const points: number[] = [];
    forecastMonths.forEach((month, index) => {
      const [point, lower, upper] = forecast(model, index + 1);
      points.push(point);
      addTo(pointByMonth, month, point);
      addTo(lowerByMonth, month, lower);
      addTo(upperByMonth, month, upper);
    });
    const actual = actualByCenter.get(centerId) ?? 0;
    const projected = actual + pySum(points);
    const budget = budgetComparable ? (budgetByCenter.get(centerId) ?? null) : null;
    const variance = budget ? projected - budget : null;
    const variancePercent = variance !== null && budget ? (variance / budget) * 100 : null;
    projections.push({
      cost_center_id: centerId,
      cost_center: name,
      model: modelInfo(model),
      actual_to_date: r2(actual),
      projected_total: r2(projected),
      budget_total: optionalR2(budget),
      projected_variance: optionalR2(variance),
      projected_variance_percent: optionalR2(variancePercent),
      status: projectionStatus(optionalR2(variancePercent))
    });
  }

  const months: ForecastMonth[] = yearMonths.map((month) => ({
    month,
    actual: optionalR2(actualByMonth.get(month)),
    forecast: optionalR2(pointByMonth.get(month)),
    lower: optionalR2(lowerByMonth.get(month)),
    upper: optionalR2(upperByMonth.get(month)),
    budget: optionalR2(budgetByMonth.get(month))
  }));

  const upToAsOf = (map: Map<string, number>) => [...map].filter(([month]) => month <= asOfMonth).map(([, value]) => value);
  const actualToDate = pySum(upToAsOf(actualByMonth));
  const forecastRemaining = pySum(pointByMonth.values());
  const projectedTotal = actualToDate + forecastRemaining;
  const budgetTotal = budgetComparable ? pySum(budgetByMonth.values()) : null;
  const budgetToDate = budgetComparable ? pySum(upToAsOf(budgetByMonth)) : null;
  const variance = budgetTotal ? projectedTotal - budgetTotal : null;
  const variancePercent = variance !== null && budgetTotal ? (variance / budgetTotal) * 100 : null;

  return {
    year: Number(yearText),
    as_of_month: asOfMonth,
    budget_comparable: budgetComparable,
    method: "damped_holt_by_cost_center",
    months,
    actual_to_date: r2(actualToDate),
    forecast_remaining: r2(forecastRemaining),
    projected_total: r2(projectedTotal),
    projected_lower: r2(actualToDate + pySum(lowerByMonth.values())),
    projected_upper: r2(actualToDate + pySum(upperByMonth.values())),
    budget_total: optionalR2(budgetTotal),
    budget_to_date: optionalR2(budgetToDate),
    projected_variance: optionalR2(variance),
    projected_variance_percent: optionalR2(variancePercent),
    // Largest projected overrun first; centers without budget last.
    by_cost_center: sortDescending(projections, (item) => [item.projected_variance ?? Number.NEGATIVE_INFINITY])
  };
}

// --- Budget variance drivers ---------------------------------------------------------

export function varianceDrivers(engine: DemoEngine, startDate: string, endDate: string, costCenterIds: number[]): BudgetVarianceDriversResponse {
  const [periodStart, periodEnd] = [monthStart(startDate), monthEnd(endDate)];
  const scope: DimensionScope = { ...EMPTY_SCOPE, costCenterIds };
  const days = daysBetween(periodStart, periodEnd) + 1;
  const basisEnd = addDays(periodStart, -1);
  const basisStart = addDays(basisEnd, -(days - 1));

  const current = engine.categoryTotals(periodStart, periodEnd, scope);
  const previous = engine.categoryTotals(basisStart, basisEnd, scope);
  const actualByCategory = new Map(current.map((row) => [row.categoryId, row.total]));
  const previousByCategory = new Map(previous.map((row) => [row.categoryId, row.total]));
  const names = new Map<number, string>();
  for (const row of [...previous, ...current]) {
    names.set(row.categoryId, row.category);
  }

  const plannedByMonth = new Map<string, number>();
  for (const row of engine.monthlyCenterBudget(periodStart, periodEnd, costCenterIds)) {
    addTo(plannedByMonth, row.month, row.planned);
  }
  const actualByMonth = new Map<string, number>();
  const centerNames = new Map<number, string>();
  for (const row of engine.monthlyCenterTotals(periodStart, periodEnd, scope)) {
    addTo(actualByMonth, row.month, row.total);
    if (!centerNames.has(row.costCenterId)) {
      centerNames.set(row.costCenterId, row.costCenter);
    }
  }

  // Sums and category order follow ids, mirroring the backend.
  const sortedIds = (map: Map<number, unknown>) => [...map.keys()].sort((a, b) => a - b);
  const planned = pySum(plannedByMonth.values());
  const actual = pySum(sortedIds(actualByCategory).map((id) => actualByCategory.get(id) ?? 0));
  const variance = actual - planned;
  const previousTotal = pySum(sortedIds(previousByCategory).map((id) => previousByCategory.get(id) ?? 0));
  const usePrevious = previousTotal > 0;
  const basis = usePrevious ? previousByCategory : actualByCategory;
  const basisTotal = usePrevious ? previousTotal : actual;

  const drivers: CategoryVarianceDriver[] = sortedIds(names).map((categoryId) => {
    const share = basisTotal ? (basis.get(categoryId) ?? 0) / basisTotal : 0;
    const allocated = planned * share;
    const categoryActual = actualByCategory.get(categoryId) ?? 0;
    const categoryVariance = categoryActual - allocated;
    return {
      category_id: categoryId,
      category: names.get(categoryId) ?? "",
      allocated_budget: r2(allocated),
      actual_amount: r2(categoryActual),
      variance_amount: r2(categoryVariance),
      share_of_variance: variance ? r2((categoryVariance / variance) * 100) : 0
    };
  });

  const byMonth: MonthlyVariance[] = [...new Set([...plannedByMonth.keys(), ...actualByMonth.keys()])].sort().map((month) => ({
    month,
    planned_amount: r2(plannedByMonth.get(month) ?? 0),
    actual_amount: r2(actualByMonth.get(month) ?? 0),
    variance_amount: r2((actualByMonth.get(month) ?? 0) - (plannedByMonth.get(month) ?? 0))
  }));

  return {
    period_start: periodStart,
    period_end: periodEnd,
    cost_center_ids: costCenterIds.length > 0 ? [...costCenterIds].sort((a, b) => a - b) : sortedIds(centerNames),
    cost_centers: sortedIds(centerNames).map((id) => centerNames.get(id) ?? ""),
    planned_amount: r2(planned),
    actual_amount: r2(actual),
    variance_amount: r2(variance),
    variance_percent: planned ? r2((variance / planned) * 100) : null,
    allocation_basis: usePrevious ? "previous_period" : "current_mix",
    basis_period_start: usePrevious ? basisStart : null,
    basis_period_end: usePrevious ? basisEnd : null,
    by_category: sortDescending(drivers, (item) => [Math.abs(item.variance_amount)]),
    by_month: byMonth
  };
}

// --- Goal seek ------------------------------------------------------------------------

export type GoalSeekInput = {
  startDate: string;
  endDate: string;
  targetSavings: number;
  maxCutPercent: number;
  costCenterIds: number[];
  protectedCategoryIds: number[];
};

export function goalSeek(engine: DemoEngine, input: GoalSeekInput): GoalSeekResponse {
  const days = Math.max(30, daysBetween(input.startDate, input.endDate) + 1);
  const previousEnd = addDays(input.startDate, -1);
  const previousStart = addDays(previousEnd, -(days - 1));
  const previous = new Map(
    engine.bucketMatrix(previousStart, previousEnd, input.costCenterIds).map((row) => [`${row.costCenterId}:${row.categoryId}`, row.total])
  );
  const capRatio = input.maxCutPercent / 100;

  const buckets = engine.bucketMatrix(input.startDate, input.endDate, input.costCenterIds).map((row) => ({
    costCenterId: row.costCenterId,
    costCenter: row.costCenterName,
    categoryId: row.categoryId,
    category: row.categoryName,
    baseline: row.total,
    growth: Math.max(0, row.total - (previous.get(`${row.costCenterId}:${row.categoryId}`) ?? 0)),
    cap: row.total * capRatio,
    protected: input.protectedCategoryIds.includes(row.categoryId),
    growthCut: 0,
    proportionalCut: 0
  }));
  const candidates = buckets.filter((bucket) => !bucket.protected && bucket.baseline > 0);

  let remaining = input.targetSavings;
  // Phase 1: excess growth first, largest first (stable on ties).
  for (const bucket of sortDescending(candidates, (item) => [Math.min(item.growth, item.cap)])) {
    if (remaining <= 0) {
      break;
    }
    const take = Math.min(Math.min(bucket.growth, bucket.cap), remaining);
    bucket.growthCut = take;
    remaining -= take;
  }

  // Phase 2: one uniform extra percent of baseline over the remaining capacity.
  if (remaining > 0) {
    const ratio = (item: (typeof candidates)[number]) => (item.cap - item.growthCut) / item.baseline;
    const poolItems = candidates
      .filter((bucket) => bucket.cap - bucket.growthCut > 0)
      .sort((a, b) => {
        const ra = ratio(a);
        const rb = ratio(b);
        return ra === rb ? 0 : ra < rb ? -1 : 1;
      });
    let pool = 0;
    for (const bucket of poolItems) {
      pool += bucket.baseline;
    }
    for (let index = 0; index < poolItems.length; index += 1) {
      const bucket = poolItems[index];
      const capacity = bucket.cap - bucket.growthCut;
      const share = remaining / pool;
      if (share * bucket.baseline <= capacity) {
        for (const other of poolItems.slice(index)) {
          other.proportionalCut = share * other.baseline;
        }
        remaining = 0;
        break;
      }
      bucket.proportionalCut = capacity;
      remaining -= capacity;
      pool -= bucket.baseline;
    }
  }

  const items: GoalSeekItem[] = [];
  const cuts: number[] = [];
  const centerNames = new Map<number, string>();
  const centerBaseline = new Map<number, number>();
  const centerCut = new Map<number, number>();
  for (const bucket of buckets) {
    const cut = bucket.growthCut + bucket.proportionalCut;
    if (!centerNames.has(bucket.costCenterId)) {
      centerNames.set(bucket.costCenterId, bucket.costCenter);
    }
    addTo(centerBaseline, bucket.costCenterId, bucket.baseline);
    addTo(centerCut, bucket.costCenterId, cut);
    if (cut <= 0) {
      continue;
    }
    cuts.push(cut);
    items.push({
      cost_center_id: bucket.costCenterId,
      cost_center: bucket.costCenter,
      category_id: bucket.categoryId,
      category: bucket.category,
      baseline_amount: r2(bucket.baseline),
      growth_vs_previous: r2(bucket.growth),
      growth_cut: r2(bucket.growthCut),
      proportional_cut: r2(bucket.proportionalCut),
      cut_amount: r2(cut),
      cut_percent: r2((cut / bucket.baseline) * 100)
    });
  }

  const byCenter: GoalSeekCenter[] = [...centerNames]
    .filter(([centerId]) => (centerCut.get(centerId) ?? 0) > 0)
    .map(([centerId, name]) => {
      const baseline = centerBaseline.get(centerId) ?? 0;
      const cut = centerCut.get(centerId) ?? 0;
      return {
        cost_center_id: centerId,
        cost_center: name,
        baseline_amount: r2(baseline),
        cut_amount: r2(cut),
        cut_percent: baseline ? r2((cut / baseline) * 100) : 0
      };
    });

  const achieved = pySum(cuts);
  const baselineTotal = pySum(buckets.map((bucket) => bucket.baseline));
  return {
    period_start: input.startDate,
    period_end: input.endDate,
    target_savings: input.targetSavings,
    max_cut_percent: input.maxCutPercent,
    achievable: remaining <= 0,
    achieved_savings: r2(achieved),
    shortfall: r2(Math.max(0, remaining)),
    max_achievable_savings: r2(pySum(candidates.map((bucket) => bucket.cap))),
    baseline_total: r2(baselineTotal),
    achieved_percent: baselineTotal ? r2((achieved / baselineTotal) * 100) : 0,
    items: sortDescending(items, (item) => [item.cut_amount]),
    by_center: sortDescending(byCenter, (item) => [item.cut_amount])
  };
}
