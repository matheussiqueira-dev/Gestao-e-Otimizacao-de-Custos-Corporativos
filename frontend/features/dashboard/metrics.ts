import type { ChartData } from "chart.js";

import { formatMonthLabel } from "@/lib/format";
import type { AnomalyItem, BudgetVarianceResponse, CostOverviewResponse, QuickWinsResponse } from "@/lib/types";

export const CHART_PALETTE = ["#0f4c81", "#3db9a8", "#f29f4b", "#6a7ccf", "#de5f54", "#47a2d7"] as const;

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

export function buildTrendChart(overview: CostOverviewResponse): ChartData<"line"> {
  return {
    labels: overview.trend.map((item) => (item.month ? formatMonthLabel(item.month) : "")),
    datasets: [
      {
        label: "Custos totais",
        data: overview.trend.map((item) => item.total_amount),
        borderColor: CHART_PALETTE[0],
        backgroundColor: "rgba(15, 76, 129, 0.18)",
        borderWidth: 2,
        pointRadius: 3,
        tension: 0.3
      }
    ]
  };
}

export function buildCenterChart(overview: CostOverviewResponse): ChartData<"bar"> {
  return {
    labels: overview.by_cost_center.map((item) => item.cost_center ?? "N/A"),
    datasets: [
      {
        label: "Total por centro",
        data: overview.by_cost_center.map((item) => item.total_amount),
        backgroundColor: CHART_PALETTE[1]
      }
    ]
  };
}

export function buildCategoryChart(overview: CostOverviewResponse): ChartData<"doughnut"> {
  return {
    labels: overview.by_category.map((item) => item.category ?? "N/A"),
    datasets: [
      {
        label: "Distribuição por categoria",
        data: overview.by_category.map((item) => item.total_amount),
        backgroundColor: overview.by_category.map((_, index) => CHART_PALETTE[index % CHART_PALETTE.length])
      }
    ]
  };
}
