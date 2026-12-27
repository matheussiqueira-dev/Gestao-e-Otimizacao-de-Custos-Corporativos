import type { BarRow } from "@/components/bar-table";
import type { TimeChartData } from "@/components/time-chart";
import type { AnomalyItem, BudgetVarianceItem, BudgetVarianceResponse, CostAggregateItem, CostOverviewResponse, QuickWinsResponse } from "@/lib/types";

/** Relative change in percent; null when there is no positive baseline to compare with. */
export function percentChange(current: number, previous: number | null | undefined): number | null {
  if (previous === null || previous === undefined || previous <= 0) {
    return null;
  }
  return ((current - previous) / previous) * 100;
}

/** Realized vs planned deviation in percent of the plan (0 when nothing was planned). */
export function budgetDeviationPercent(budget: BudgetVarianceResponse | null): number {
  if (!budget || budget.total_planned <= 0) {
    return 0;
  }
  return (budget.total_variance / budget.total_planned) * 100;
}

export type AnomalyExplanation = {
  /** Historical mean used as the expected value for the month. */
  expected: number;
  /** Amount above the expected value. */
  excess: number;
  /** Excess in percent of the expected value; null when the mean is not positive. */
  excessPercent: number | null;
};

/** Breaks a z-score anomaly into auditable parts: expected value, excess and relative excess. */
export function explainAnomaly(item: AnomalyItem): AnomalyExplanation {
  const excess = Math.round((item.amount - item.baseline_mean) * 100) / 100;
  return {
    expected: item.baseline_mean,
    excess,
    excessPercent: item.baseline_mean > 0 ? (excess / item.baseline_mean) * 100 : null
  };
}

export function topQuickWinSavings(quickWins: QuickWinsResponse | null, top = 3): number {
  return (quickWins?.items ?? []).slice(0, top).reduce((sum, item) => sum + item.estimated_savings, 0);
}

export function buildTrendChart(overview: CostOverviewResponse): TimeChartData {
  const items = overview.trend.filter((item) => item.month);
  return {
    months: items.map((item) => item.month ?? ""),
    series: [{ name: "Realizado", variant: "actual", values: items.map((item) => item.total_amount) }]
  };
}

/** Rows for the ordered bars of a cost breakdown. */
export function buildBreakdown(items: CostAggregateItem[], dimension: "cost_center" | "category"): BarRow[] {
  return items.map((item, index) => ({ key: item[dimension] ?? index, label: item[dimension] ?? "Sem nome", value: item.total_amount }));
}

/** The cost center to explain first: the largest amount over budget. */
export function largestOverrun(budget: BudgetVarianceResponse): BudgetVarianceItem | null {
  return budget.items.filter((item) => item.status === "over_budget").sort((a, b) => b.variance_amount - a.variance_amount)[0] ?? null;
}
