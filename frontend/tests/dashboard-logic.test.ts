import { describe, expect, it } from "vitest";

import {
  countActiveFilters,
  type DashboardFilters,
  filtersFromSearchParams,
  filtersKey,
  filtersToSearchParams,
  parseIdParam,
  toCostScope
} from "@/features/dashboard/filters";
import {
  budgetDeviationPercent,
  buildCategoryChart,
  buildTrendChart,
  explainAnomaly,
  percentChange,
  topQuickWinSavings
} from "@/features/dashboard/metrics";
import type { AnomalyItem, BudgetVarianceResponse, CostOverviewResponse, QuickWinsResponse } from "@/lib/types";

const defaults = { startDate: "2025-08-01", endDate: "2026-01-31" };

describe("dashboard filters", () => {
  it("falls back to defaults for missing or malformed URL values", () => {
    const filters = filtersFromSearchParams(new URLSearchParams("start=2025-13&center=abc&project=-2&category=4"), defaults);

    expect(filters).toEqual({ startDate: "2025-08-01", endDate: "2026-01-31", centerId: "", projectId: "", categoryId: 4 });
  });

  it("round-trips through the query string", () => {
    const filters: DashboardFilters = { startDate: "2025-01-01", endDate: "2025-06-30", centerId: 3, projectId: "", categoryId: 7 };

    const params = filtersToSearchParams(filters);

    expect(params.toString()).toBe("start=2025-01-01&end=2025-06-30&center=3&category=7");
    expect(filtersFromSearchParams(params, defaults)).toEqual(filters);
    expect(filtersKey(filters)).toBe(params.toString());
  });

  it("accepts only positive integer ids", () => {
    expect(parseIdParam("12")).toBe(12);
    expect(parseIdParam("1.5")).toBe("");
    expect(parseIdParam("0")).toBe("");
    expect(parseIdParam(null)).toBe("");
  });

  it("counts dimension filters and maps them to API scope", () => {
    const filters: DashboardFilters = { ...defaults, centerId: 1, projectId: "", categoryId: 9 };

    expect(countActiveFilters(filters)).toBe(2);
    expect(toCostScope(filters, { startDate: "2025-02-01", endDate: "2025-07-31" })).toEqual({
      startDate: "2025-02-01",
      endDate: "2025-07-31",
      costCenterIds: [1],
      projectIds: undefined,
      categoryIds: [9]
    });
  });
});

describe("dashboard metrics", () => {
  it("computes percent change only against a positive baseline", () => {
    expect(percentChange(110, 100)).toBeCloseTo(10);
    expect(percentChange(50, 0)).toBeNull();
    expect(percentChange(50, null)).toBeNull();
  });

  it("measures budget deviation against the plan", () => {
    const budget = { total_planned: 200, total_variance: -20 } as BudgetVarianceResponse;

    expect(budgetDeviationPercent(budget)).toBe(-10);
    expect(budgetDeviationPercent({ ...budget, total_planned: 0 })).toBe(0);
    expect(budgetDeviationPercent(null)).toBe(0);
  });

  it("explains an anomaly as expected value plus excess", () => {
    const item: AnomalyItem = {
      month: "2025-11-01",
      cost_center: "CC-MKT",
      category: "Viagens",
      amount: 17500.1,
      baseline_mean: 10000.05,
      baseline_std: 1500,
      z_score: 5
    };

    const explanation = explainAnomaly(item);
    expect(explanation.expected).toBe(10000.05);
    expect(explanation.excess).toBe(7500.05);
    expect(explanation.excessPercent).toBeCloseTo(75, 2);
    expect(explainAnomaly({ ...item, amount: 300, baseline_mean: 0 })).toEqual({ expected: 0, excess: 300, excessPercent: null });
  });

  it("sums the top quick wins only", () => {
    const quickWins = { items: [{ estimated_savings: 10 }, { estimated_savings: 5 }, { estimated_savings: 2 }, { estimated_savings: 1 }] } as QuickWinsResponse;

    expect(topQuickWinSavings(quickWins)).toBe(17);
    expect(topQuickWinSavings(null)).toBe(0);
  });

  it("builds chart datasets from the overview", () => {
    const overview = {
      trend: [{ month: "2025-01-01", cost_center: null, project: null, category: null, total_amount: 10 }],
      by_category: [
        { month: null, cost_center: null, project: null, category: "Energia", total_amount: 3 },
        { month: null, cost_center: null, project: null, category: null, total_amount: 1 }
      ]
    } as CostOverviewResponse;

    expect(buildTrendChart(overview).datasets[0].data).toEqual([10]);
    const categories = buildCategoryChart(overview);
    expect(categories.labels).toEqual(["Energia", "N/A"]);
    expect(categories.datasets[0].backgroundColor).toHaveLength(2);
  });
});
