/**
 * In-memory port of the backend services (CostService, AnalyticsService,
 * BudgetService, SimulationService and the CostRepository queries they use),
 * run over the exported synthetic dataset. Operations keep the Python order so
 * results match the API to the last bit; tests/demo-engine.test.ts checks this
 * against golden responses captured from the real API.
 */

import type {
  AggregationDimension,
  AnomalyDetectionResponse,
  AnomalyItem,
  BudgetMatrixCell,
  BudgetMatrixResponse,
  BudgetVarianceItem,
  BudgetVarianceResponse,
  CostAggregateItem,
  CostAggregateResponse,
  CostDateRange,
  CostOverviewResponse,
  DimensionItem,
  ImpactRankingItem,
  QuickWinOpportunity,
  QuickWinsResponse,
  SimulationComparisonItem,
  SimulationComparisonResponse,
  SimulationResponse,
  WasteRankingItem,
  WasteRankingResponse
} from "@/lib/types";

import { addDays, daysBetween, monthEnd, monthRange, monthsBetween, monthStart } from "./dates";
import { fmean, pstdev, pyRound, pySum } from "./pymath";

export type DemoDataset = {
  cost_centers: DimensionItem[];
  projects: DimensionItem[];
  categories: DimensionItem[];
  /** [cost_center_id, project_id, category_id, reference_date, amount_cents] */
  cost_entries: Array<[number, number, number, string, number]>;
  /** [cost_center_id | null, project_id | null, month_date, planned_cents] */
  budget_entries: Array<[number | null, number | null, string, number]>;
};

export type CostFilters = {
  startDate: string;
  endDate: string;
  costCenterIds: number[];
  projectIds: number[];
  categoryIds: number[];
};

/** Optional dimension filters (empty = all), like DimensionScope in the backend. */
export type DimensionScope = { costCenterIds: number[]; projectIds: number[]; categoryIds: number[] };

export const EMPTY_SCOPE: DimensionScope = { costCenterIds: [], projectIds: [], categoryIds: [] };

export type Cut = { id: number; percentCut: number; absoluteCut: number };
export type ScenarioCuts = { centerCuts: Cut[]; categoryCuts: Cut[] };

type CostRow = {
  costCenterId: number;
  costCenter: string;
  projectId: number;
  project: string;
  categoryId: number;
  category: string;
  referenceDate: string;
  month: string;
  cents: number;
};

type SimulationBucket = {
  costCenterId: number;
  costCenterName: string;
  categoryId: number;
  categoryName: string;
  baselineAmount: number;
  projectedAmount: number;
};

// Postgres orders text with the database collation (en_US.utf8).
const collator = new Intl.Collator("en-US");
const r2 = (value: number) => pyRound(value, 2);
/** Cents summed exactly (like NUMERIC), converted once to the nearest float. */
const centsToAmount = (cents: number) => cents / 100;

function compareKeys(a: Array<string>, b: Array<string>): number {
  for (let index = 0; index < a.length; index += 1) {
    const order = collator.compare(a[index], b[index]);
    if (order !== 0) {
      return order;
    }
  }
  return 0;
}

/** _compare (budget_service.py): variance, percent and status rounded to cents. */
function compareWithBudget(plannedAmount: number, actualAmount: number, tolerancePercent: number) {
  const planned = r2(plannedAmount);
  const actual = r2(actualAmount);
  const variance = r2(actual - planned);
  const variancePercent = planned > 0 ? r2((variance / planned) * 100) : actual > 0 ? 100 : 0;
  let status: BudgetVarianceItem["status"];
  if (planned <= 0 && actual > 0) {
    status = "over_budget";
  } else if (Math.abs(variancePercent) <= tolerancePercent) {
    status = "on_track";
  } else {
    status = variancePercent > tolerancePercent ? "over_budget" : "under_budget";
  }
  return { planned_amount: planned, actual_amount: actual, variance_amount: variance, variance_percent: variancePercent, status };
}

/** Spread assumed for a constant history, as a share of its mean. */
const FLAT_HISTORY_SPREAD = 0.05;

/** Python's stable `list.sort(key=..., reverse=True)` for numeric keys (ties keep input order). */
function sortDescending<T>(items: T[], key: (item: T) => number[]): T[] {
  return [...items].sort((a, b) => {
    const ka = key(a);
    const kb = key(b);
    for (let index = 0; index < ka.length; index += 1) {
      if (ka[index] !== kb[index]) {
        return kb[index] - ka[index];
      }
    }
    return 0;
  });
}

/** Groups rows by key preserving first-seen key order (Python dict insertion order). */
function groupBy<T>(rows: T[], key: (row: T) => string): Map<string, T[]> {
  const groups = new Map<string, T[]>();
  for (const row of rows) {
    const id = key(row);
    const bucket = groups.get(id);
    if (bucket) {
      bucket.push(row);
    } else {
      groups.set(id, [row]);
    }
  }
  return groups;
}

export class DemoEngine {
  private readonly rows: CostRow[];
  private readonly dataset: DemoDataset;

  constructor(dataset: DemoDataset) {
    this.dataset = dataset;
    const names = (items: DimensionItem[]) => new Map(items.map((item) => [item.id, item.name]));
    const centers = names(dataset.cost_centers);
    const projects = names(dataset.projects);
    const categories = names(dataset.categories);
    this.rows = dataset.cost_entries.map(([costCenterId, projectId, categoryId, referenceDate, cents]) => ({
      costCenterId,
      costCenter: centers.get(costCenterId) ?? "",
      projectId,
      project: projects.get(projectId) ?? "",
      categoryId,
      category: categories.get(categoryId) ?? "",
      referenceDate,
      month: monthStart(referenceDate),
      cents
    }));
  }

  // --- Reference data -------------------------------------------------------

  listDimension(kind: "cost_centers" | "projects" | "categories"): DimensionItem[] {
    return [...this.dataset[kind]].sort((a, b) => collator.compare(a.name, b.name));
  }

  dateRange(): CostDateRange {
    const dates = this.rows.map((row) => row.referenceDate).sort();
    return { min_date: dates[0] ?? null, max_date: dates.at(-1) ?? null };
  }

  // --- Repository queries ---------------------------------------------------

  private inWindow(start: string, end: string, scope: DimensionScope = EMPTY_SCOPE): CostRow[] {
    return this.rows.filter(
      (row) =>
        row.referenceDate >= start &&
        row.referenceDate <= end &&
        (scope.costCenterIds.length === 0 || scope.costCenterIds.includes(row.costCenterId)) &&
        (scope.projectIds.length === 0 || scope.projectIds.includes(row.projectId)) &&
        (scope.categoryIds.length === 0 || scope.categoryIds.includes(row.categoryId))
    );
  }

  private filtered(filters: CostFilters): CostRow[] {
    return this.inWindow(filters.startDate, filters.endDate).filter(
      (row) =>
        (filters.costCenterIds.length === 0 || filters.costCenterIds.includes(row.costCenterId)) &&
        (filters.projectIds.length === 0 || filters.projectIds.includes(row.projectId)) &&
        (filters.categoryIds.length === 0 || filters.categoryIds.includes(row.categoryId))
    );
  }

  private totalCost(filters: CostFilters): number {
    return centsToAmount(this.filtered(filters).reduce((sum, row) => sum + row.cents, 0));
  }

  private aggregatedCosts(filters: CostFilters, dimensions: AggregationDimension[]): CostAggregateItem[] {
    const valueOf = (row: CostRow, dimension: AggregationDimension) =>
      dimension === "month" ? row.month : dimension === "cost_center" ? row.costCenter : dimension === "project" ? row.project : row.category;
    const groups = groupBy(this.filtered(filters), (row) => JSON.stringify(dimensions.map((dimension) => valueOf(row, dimension))));
    return [...groups.values()]
      .map((rows) => ({ key: dimensions.map((dimension) => valueOf(rows[0], dimension)), cents: rows.reduce((sum, row) => sum + row.cents, 0) }))
      .sort((a, b) => compareKeys(a.key, b.key))
      .map(({ key, cents }) => {
        const item: CostAggregateItem = { month: null, cost_center: null, project: null, category: null, total_amount: centsToAmount(cents) };
        dimensions.forEach((dimension, index) => {
          item[dimension] = key[index];
        });
        return item;
      });
  }

  /** Totals per (cost center, category), ordered by names. */
  private bucketTotals(start: string, end: string, scope: DimensionScope = EMPTY_SCOPE) {
    const groups = groupBy(this.inWindow(start, end, scope), (row) => `${row.costCenter}\u0000${row.category}`);
    return [...groups.values()]
      .map((rows) => ({
        costCenter: rows[0].costCenter,
        category: rows[0].category,
        total: centsToAmount(rows.reduce((sum, row) => sum + row.cents, 0))
      }))
      .sort((a, b) => compareKeys([a.costCenter, a.category], [b.costCenter, b.category]));
  }

  /** Totals per (month, cost center, category), ordered by month then names. */
  private monthlyBucketTotals(start: string, end: string, scope: DimensionScope = EMPTY_SCOPE) {
    const groups = groupBy(this.inWindow(start, end, scope), (row) => `${row.month}\u0000${row.costCenter}\u0000${row.category}`);
    return [...groups.values()]
      .map((rows) => ({
        month: rows[0].month,
        costCenter: rows[0].costCenter,
        category: rows[0].category,
        total: centsToAmount(rows.reduce((sum, row) => sum + row.cents, 0))
      }))
      .sort((a, b) => (a.month === b.month ? compareKeys([a.costCenter, a.category], [b.costCenter, b.category]) : a.month < b.month ? -1 : 1));
  }

  // --- CostService ----------------------------------------------------------

  aggregate(filters: CostFilters, groupBy: AggregationDimension[]): CostAggregateResponse {
    return {
      group_by: groupBy,
      total_amount: r2(this.totalCost(filters)),
      items: this.aggregatedCosts(filters, groupBy)
    };
  }

  overview(filters: CostFilters): CostOverviewResponse {
    const totalCost = this.totalCost(filters);
    const months = monthsBetween(filters.startDate, filters.endDate);
    return {
      total_cost: r2(totalCost),
      monthly_average: r2(totalCost / months),
      period_start: filters.startDate,
      period_end: filters.endDate,
      trend: this.aggregatedCosts(filters, ["month"]),
      by_cost_center: this.aggregatedCosts(filters, ["cost_center"]),
      by_category: this.aggregatedCosts(filters, ["category"])
    };
  }

  // --- AnalyticsService -----------------------------------------------------

  wasteRanking(periodStart: string, periodEnd: string, topN: number, scope: DimensionScope = EMPTY_SCOPE): WasteRankingResponse {
    const days = Math.max(30, daysBetween(periodStart, periodEnd) + 1);
    const previousEnd = addDays(periodStart, -1);
    const previousStart = addDays(previousEnd, -(days - 1));

    const previous = new Map(
      this.bucketTotals(previousStart, previousEnd, scope).map((item) => [`${item.costCenter}\u0000${item.category}`, item.total])
    );
    const ranking: WasteRankingItem[] = this.bucketTotals(periodStart, periodEnd, scope).flatMap((row) => {
      const previousTotal = previous.get(`${row.costCenter}\u0000${row.category}`) ?? 0;
      const estimatedWaste = Math.max(0, row.total - previousTotal);
      if (estimatedWaste === 0) {
        return []; // stable or falling spend is not waste
      }
      const variationPercent = previousTotal ? ((row.total - previousTotal) / previousTotal) * 100 : 100;
      return [
        {
          cost_center: row.costCenter,
          category: row.category,
          previous_period_total: r2(previousTotal),
          current_period_total: r2(row.total),
          estimated_waste: r2(estimatedWaste),
          variation_percent: r2(variationPercent)
        }
      ];
    });

    return {
      period_start: periodStart,
      period_end: periodEnd,
      items: sortDescending(ranking, (item) => [item.estimated_waste]).slice(0, topN)
    };
  }

  detectAnomalies(
    periodStart: string,
    periodEnd: string,
    thresholdZ: number,
    topN: number,
    scope: DimensionScope = EMPTY_SCOPE,
    historyWindow = 4
  ): AnomalyDetectionResponse {
    const grouped = groupBy(this.monthlyBucketTotals(periodStart, periodEnd, scope), (item) => `${item.costCenter}\u0000${item.category}`);
    const anomalies: AnomalyItem[] = [];

    for (const series of grouped.values()) {
      const amounts = series.map((row) => row.total);
      for (let index = historyWindow; index < series.length; index += 1) {
        const history = amounts.slice(Math.max(0, index - historyWindow), index);
        if (history.length < 2) {
          continue;
        }
        const mean = fmean(history);
        // A perfectly flat history has no spread to compare with, yet a jump after it matters.
        const std = pstdev(history) || mean * FLAT_HISTORY_SPREAD;
        if (std <= 0) {
          continue;
        }
        const current = amounts[index];
        const zScore = (current - mean) / std;
        if (zScore >= thresholdZ && current > mean) {
          anomalies.push({
            month: series[index].month,
            cost_center: series[index].costCenter,
            category: series[index].category,
            amount: r2(current),
            baseline_mean: r2(mean),
            baseline_std: r2(std),
            z_score: r2(zScore)
          });
        }
      }
    }

    return {
      period_start: periodStart,
      period_end: periodEnd,
      threshold_z: thresholdZ,
      items: sortDescending(anomalies, (item) => [item.z_score]).slice(0, topN)
    };
  }

  quickWins(
    periodStart: string,
    periodEnd: string,
    targetReductionPercent: number,
    minimumTotal: number,
    topN: number,
    scope: DimensionScope = EMPTY_SCOPE
  ): QuickWinsResponse {
    const monthly = this.monthlyBucketTotals(periodStart, periodEnd, scope);
    const grouped = groupBy(monthly, (item) => `${item.costCenter}\u0000${item.category}`);
    const portfolioTotal = pySum(monthly.map((item) => item.total));
    const opportunities: QuickWinOpportunity[] = [];

    for (const rows of grouped.values()) {
      const amounts = rows.map((row) => row.total);
      const periodTotal = pySum(amounts);
      if (periodTotal < minimumTotal) {
        continue;
      }
      const monthlyAverage = periodTotal / Math.max(1, amounts.length);
      const latestAmount = amounts.at(-1) ?? 0;
      const baselineSamples = amounts.length > 1 ? amounts.slice(0, -1) : amounts;
      const baselineAverage = baselineSamples.length > 0 ? fmean(baselineSamples) : 0;
      const trendPercent = baselineAverage ? ((latestAmount - baselineAverage) / baselineAverage) * 100 : 0;

      const std = amounts.length > 1 ? pstdev(amounts) : 0;
      const volatility = monthlyAverage ? (std / monthlyAverage) * 100 : 0;
      const concentration = portfolioTotal ? periodTotal / portfolioTotal : 0;

      const spendScore = Math.min(55, concentration * 140);
      const trendScore = Math.min(30, Math.max(0, trendPercent) * 0.7);
      const volatilityScore = Math.min(15, volatility * 0.35);

      opportunities.push({
        cost_center: rows[0].costCenter,
        category: rows[0].category,
        period_total: r2(periodTotal),
        monthly_average: r2(monthlyAverage),
        trend_percent: r2(trendPercent),
        volatility: r2(volatility),
        opportunity_score: r2(spendScore + trendScore + volatilityScore),
        estimated_savings: r2(periodTotal * (targetReductionPercent / 100))
      });
    }

    return {
      period_start: periodStart,
      period_end: periodEnd,
      target_reduction_percent: targetReductionPercent,
      minimum_total: minimumTotal,
      items: sortDescending(opportunities, (item) => [item.opportunity_score, item.estimated_savings]).slice(0, topN)
    };
  }

  // --- BudgetService --------------------------------------------------------

  budgetVariance(
    startDate: string,
    endDate: string,
    costCenterIds: number[],
    tolerancePercent: number,
    includeOnTrack: boolean,
    topN: number | null
  ): BudgetVarianceResponse {
    // Budgets are monthly, so they are only comparable with complete months.
    const [periodStart, periodEnd] = [monthStart(startDate), monthEnd(endDate)];
    const centers = this.listDimension("cost_centers").filter((center) => costCenterIds.length === 0 || costCenterIds.includes(center.id));
    const plannedCents = new Map<number, number>();
    for (const [centerId, , monthDate, cents] of this.dataset.budget_entries) {
      if (centerId !== null && monthDate >= periodStart && monthDate <= periodEnd) {
        plannedCents.set(centerId, (plannedCents.get(centerId) ?? 0) + cents);
      }
    }
    const actualCents = new Map<number, number>();
    for (const row of this.inWindow(periodStart, periodEnd)) {
      actualCents.set(row.costCenterId, (actualCents.get(row.costCenterId) ?? 0) + row.cents);
    }

    const allItems: BudgetVarianceItem[] = centers.map((center) => ({
      cost_center_id: center.id,
      cost_center: center.name,
      ...compareWithBudget(centsToAmount(plannedCents.get(center.id) ?? 0), centsToAmount(actualCents.get(center.id) ?? 0), tolerancePercent)
    }));

    // Totals describe the whole selection; include_on_track and top_n only shape the list.
    const totalPlanned = r2(pySum(allItems.map((item) => item.planned_amount)));
    const totalActual = r2(pySum(allItems.map((item) => item.actual_amount)));
    let items = sortDescending(
      allItems.filter((item) => includeOnTrack || item.status !== "on_track"),
      (item) => [Math.abs(item.variance_amount)]
    );
    if (topN !== null) {
      items = items.slice(0, topN);
    }

    return {
      period_start: periodStart,
      period_end: periodEnd,
      tolerance_percent: tolerancePercent,
      total_planned: totalPlanned,
      total_actual: totalActual,
      total_variance: r2(totalActual - totalPlanned),
      items
    };
  }

  /** BudgetService.monthly_matrix: every cost center in every month, with totals on both axes. */
  budgetMatrix(startDate: string, endDate: string, costCenterIds: number[], tolerancePercent: number): BudgetMatrixResponse {
    const [periodStart, periodEnd] = [monthStart(startDate), monthEnd(endDate)];
    const months = monthRange(periodStart, monthStart(periodEnd));
    const centers = this.listDimension("cost_centers").filter((center) => costCenterIds.length === 0 || costCenterIds.includes(center.id));
    const cellKey = (centerId: number, month: string) => `${centerId}:${month}`;
    const actual = new Map(
      this.monthlyCenterTotals(periodStart, periodEnd, { ...EMPTY_SCOPE, costCenterIds }).map((row) => [cellKey(row.costCenterId, row.month), row.total])
    );
    const planned = new Map(
      this.monthlyCenterBudget(periodStart, periodEnd, costCenterIds).map((row) => [cellKey(row.costCenterId, row.month), row.planned])
    );
    const cell = (keys: string[], month: string | null): BudgetMatrixCell => ({
      month,
      ...compareWithBudget(pySum(keys.map((key) => planned.get(key) ?? 0)), pySum(keys.map((key) => actual.get(key) ?? 0)), tolerancePercent)
    });

    return {
      period_start: periodStart,
      period_end: periodEnd,
      tolerance_percent: tolerancePercent,
      months,
      rows: centers.map((center) => ({
        cost_center_id: center.id,
        cost_center: center.name,
        cells: months.map((month) => cell([cellKey(center.id, month)], month)),
        total: cell(months.map((month) => cellKey(center.id, month)), null)
      })),
      month_totals: months.map((month) => cell(centers.map((center) => cellKey(center.id, month)), month)),
      total: cell(centers.flatMap((center) => months.map((month) => cellKey(center.id, month))), null)
    };
  }

  // --- SimulationService ----------------------------------------------------

  private simulationMatrix(start: string, end: string, costCenterIds: number[] = []) {
    const groups = groupBy(this.inWindow(start, end, { ...EMPTY_SCOPE, costCenterIds }), (row) => `${row.costCenterId}:${row.categoryId}`);
    return [...groups.values()]
      .map((rows) => ({
        costCenterId: rows[0].costCenterId,
        costCenterName: rows[0].costCenter,
        categoryId: rows[0].categoryId,
        categoryName: rows[0].category,
        total: centsToAmount(rows.reduce((sum, row) => sum + row.cents, 0))
      }))
      .sort((a, b) => compareKeys([a.costCenterName, a.categoryName], [b.costCenterName, b.categoryName]));
  }

  private projectBuckets(matrix: ReturnType<DemoEngine["simulationMatrix"]>, cuts: ScenarioCuts): SimulationBucket[] {
    const centerPercent = new Map(cuts.centerCuts.map((cut) => [cut.id, cut.percentCut / 100]));
    const categoryPercent = new Map(cuts.categoryCuts.map((cut) => [cut.id, cut.percentCut / 100]));

    const buckets: SimulationBucket[] = matrix.map((bucket) => {
      const baseline = bucket.total;
      const reduction = 1 - (1 - (centerPercent.get(bucket.costCenterId) ?? 0)) * (1 - (categoryPercent.get(bucket.categoryId) ?? 0));
      return {
        costCenterId: bucket.costCenterId,
        costCenterName: bucket.costCenterName,
        categoryId: bucket.categoryId,
        categoryName: bucket.categoryName,
        baselineAmount: baseline,
        projectedAmount: baseline * Math.max(0, 1 - reduction)
      };
    });

    const applyAbsoluteCuts = (absoluteCuts: Cut[], groupField: "costCenterId" | "categoryId") => {
      const grouped = groupBy(buckets, (bucket) => String(bucket[groupField]));
      for (const cut of absoluteCuts.filter((item) => item.absoluteCut > 0)) {
        const selected = grouped.get(String(cut.id)) ?? [];
        const currentTotal = pySum(selected.map((item) => item.projectedAmount));
        if (currentTotal <= 0) {
          continue;
        }
        const factor = Math.min(1, cut.absoluteCut / currentTotal);
        for (const item of selected) {
          item.projectedAmount = item.projectedAmount * (1 - factor);
        }
      }
    };
    applyAbsoluteCuts(cuts.centerCuts, "costCenterId");
    applyAbsoluteCuts(cuts.categoryCuts, "categoryId");
    return buckets;
  }

  private entityRanking(buckets: SimulationBucket[], idField: "costCenterId" | "categoryId", nameField: "costCenterName" | "categoryName"): ImpactRankingItem[] {
    const aggregates = new Map<number, { name: string; baseline: number; projected: number }>();
    for (const item of buckets) {
      const entry = aggregates.get(item[idField]) ?? { name: item[nameField], baseline: 0, projected: 0 };
      entry.baseline = entry.baseline + item.baselineAmount;
      entry.projected = entry.projected + item.projectedAmount;
      aggregates.set(item[idField], entry);
    }

    const ranking = [...aggregates.entries()].map(([entityId, values]) => {
      const baseline = r2(values.baseline);
      const projected = r2(values.projected);
      const savings = r2(Math.max(0, baseline - projected));
      return {
        entity_id: entityId,
        entity_name: values.name,
        baseline_amount: baseline,
        projected_amount: projected,
        estimated_savings: savings,
        impact_percent: baseline ? r2((savings / baseline) * 100) : 0
      };
    });
    return sortDescending(ranking, (item) => [item.estimated_savings]);
  }

  private simulationResponse(buckets: SimulationBucket[]): SimulationResponse {
    const baselineTotal = r2(pySum(buckets.map((item) => item.baselineAmount)));
    const projectedTotal = r2(pySum(buckets.map((item) => item.projectedAmount)));
    const estimatedSavings = r2(Math.max(0, baselineTotal - projectedTotal));
    return {
      baseline_total: baselineTotal,
      projected_total: projectedTotal,
      estimated_savings: estimatedSavings,
      impact_percent: baselineTotal ? r2((estimatedSavings / baselineTotal) * 100) : 0,
      center_impact_ranking: this.entityRanking(buckets, "costCenterId", "costCenterName"),
      category_impact_ranking: this.entityRanking(buckets, "categoryId", "categoryName")
    };
  }

  simulate(startDate: string, endDate: string, cuts: ScenarioCuts): SimulationResponse {
    return this.simulationResponse(this.projectBuckets(this.simulationMatrix(startDate, endDate), cuts));
  }

  compare(startDate: string, endDate: string, scenarios: Array<ScenarioCuts & { name: string }>): SimulationComparisonResponse {
    const matrix = this.simulationMatrix(startDate, endDate);
    const results: SimulationComparisonItem[] = scenarios.map((scenario) => {
      const response = this.simulationResponse(this.projectBuckets(matrix, scenario));
      return {
        scenario_name: scenario.name,
        baseline_total: response.baseline_total,
        projected_total: response.projected_total,
        estimated_savings: response.estimated_savings,
        impact_percent: response.impact_percent,
        rank: 0
      };
    });
    const ranked = sortDescending(results, (item) => [item.estimated_savings, item.impact_percent]).map((item, index) => ({
      ...item,
      rank: index + 1
    }));
    return {
      period_start: startDate,
      period_end: endDate,
      best_scenario: ranked[0]?.scenario_name ?? null,
      items: ranked
    };
  }

  // --- Repository queries used by intelligence.ts ---------------------------

  /** Actual totals per (month, cost center), ordered by month then center name. */
  monthlyCenterTotals(start: string, end: string, scope: DimensionScope = EMPTY_SCOPE) {
    const groups = groupBy(this.inWindow(start, end, scope), (row) => `${row.month}\u0000${row.costCenterId}`);
    return [...groups.values()]
      .map((rows) => ({
        month: rows[0].month,
        costCenterId: rows[0].costCenterId,
        costCenter: rows[0].costCenter,
        total: centsToAmount(rows.reduce((sum, row) => sum + row.cents, 0))
      }))
      .sort((a, b) => (a.month === b.month ? collator.compare(a.costCenter, b.costCenter) : a.month < b.month ? -1 : 1));
  }

  /** Actual totals per category, ordered by category name. */
  categoryTotals(start: string, end: string, scope: DimensionScope = EMPTY_SCOPE) {
    const groups = groupBy(this.inWindow(start, end, scope), (row) => String(row.categoryId));
    return [...groups.values()]
      .map((rows) => ({
        categoryId: rows[0].categoryId,
        category: rows[0].category,
        total: centsToAmount(rows.reduce((sum, row) => sum + row.cents, 0))
      }))
      .sort((a, b) => collator.compare(a.category, b.category));
  }

  /** Planned amounts per (month, cost center), ordered by month then center id. */
  monthlyCenterBudget(start: string, end: string, costCenterIds: number[]) {
    const totals = new Map<string, { month: string; costCenterId: number; cents: number }>();
    for (const [centerId, , month, planned] of this.dataset.budget_entries) {
      if (centerId === null || month < start || month > end || (costCenterIds.length > 0 && !costCenterIds.includes(centerId))) {
        continue;
      }
      const key = `${month}:${centerId}`;
      const entry = totals.get(key) ?? { month, costCenterId: centerId, cents: 0 };
      entry.cents += planned;
      totals.set(key, entry);
    }
    return [...totals.values()]
      .sort((a, b) => (a.month === b.month ? a.costCenterId - b.costCenterId : a.month < b.month ? -1 : 1))
      .map((entry) => ({ month: entry.month, costCenterId: entry.costCenterId, planned: centsToAmount(entry.cents) }));
  }

  /** Simulation matrix (cost center x category totals) for goal seek. */
  bucketMatrix(start: string, end: string, costCenterIds: number[]) {
    return this.simulationMatrix(start, end, costCenterIds);
  }
}

export { r2, sortDescending };
