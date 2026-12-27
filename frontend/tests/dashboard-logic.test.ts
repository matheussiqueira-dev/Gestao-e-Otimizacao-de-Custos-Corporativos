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
  buildBreakdown,
  buildTrendChart,
  explainAnomaly,
  largestOverrun,
  percentChange,
  topQuickWinSavings
} from "@/features/dashboard/metrics";
import { axisTicks } from "@/components/time-chart";
import { matrixCellClass } from "@/features/dashboard/components/matrix-table";
import { describeDeviation, describeQuickWins, planHref } from "@/features/dashboard/sentences";
import type { DashboardData } from "@/features/dashboard/data";
import { describeScope } from "@/features/report/report-view";
import { formatPeriod, formatShortMonth, formatSignedCurrency, formatSignedPercent } from "@/lib/format";
import { handleDemoRequest } from "@/lib/server/demo/handler";
import type { AnomalyItem, BudgetMatrixCell, BudgetVarianceItem, BudgetVarianceResponse, CostOverviewResponse, QuickWinsResponse } from "@/lib/types";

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

    expect(buildTrendChart(overview)).toEqual({ months: ["2025-01-01"], series: [{ name: "Realizado", variant: "actual", values: [10] }] });
    expect(buildBreakdown(overview.by_category, "category")).toEqual([
      { key: "Energia", label: "Energia", value: 3 },
      { key: 1, label: "Sem nome", value: 1 }
    ]);
  });

  it("picks the largest overrun in currency, ignoring centers within or below plan", () => {
    const item = (cost_center: string, variance_amount: number, status: BudgetVarianceItem["status"]) => ({ cost_center, variance_amount, status }) as BudgetVarianceItem;
    const budget = { items: [item("A", 10, "over_budget"), item("B", 90, "over_budget"), item("C", 500, "on_track")] } as BudgetVarianceResponse;

    expect(largestOverrun(budget)?.cost_center).toBe("B");
    expect(largestOverrun({ ...budget, items: [item("C", -5, "under_budget")] })).toBeNull();
  });
});

describe("dashboard sentences", () => {
  const read = async <T>(route: string, query: string) => (await (await handleDemoRequest("GET", route, new URLSearchParams(query), undefined)).json()) as T;
  const period = "start_date=2025-08-01&end_date=2026-01-31";

  it("describes the deviation and carries it to the simulator as the target", async () => {
    const budget = await read<BudgetVarianceResponse>("budgets/variance", `${period}&tolerance_percent=3`);
    const data = { budget } as DashboardData;

    expect(describeDeviation(data)).toMatch(/^De ago\/2025 a jan\/2026, o realizado ficou \+R\$.*\d de 5 centros ficaram acima do orçado\.$/);
    expect(planHref(data, "")).toBe(`/simulacoes?start=2025-08-01&end=2026-01-31&meta=${Math.ceil(budget.total_variance)}`);
    expect(planHref({ budget: { ...budget, total_variance: -1 } } as DashboardData, 1)).toBe("/simulacoes?start=2025-08-01&end=2026-01-31&center=1");
  });

  it("adapts the savings sentence to the number of opportunities", () => {
    const quickWins = (count: number) =>
      ({
        quickWins: {
          period_start: "2025-08-01",
          period_end: "2026-01-31",
          target_reduction_percent: 8,
          items: Array.from({ length: count }, () => ({ estimated_savings: 100 }))
        }
      }) as unknown as DashboardData;

    expect(describeQuickWins(quickWins(5))).toContain("nas 3 primeiras oportunidades");
    expect(describeQuickWins(quickWins(1))).toContain("na única oportunidade");
    expect(describeQuickWins(quickWins(0))).toContain("Nenhuma oportunidade");
  });
});

describe("report scope", () => {
  const filters: DashboardFilters = { ...defaults, centerId: 1, projectId: "", categoryId: 8 };

  it("names the filters and never claims full coverage when the lists are missing", () => {
    const dimensions = { centers: [{ id: 1, code: "CC-OPS", name: "Operações" }], projects: [], categories: [] };

    expect(describeScope(filters, dimensions)).toBe("Operações, categoria 8");
    expect(describeScope({ ...filters, centerId: "", categoryId: "" }, dimensions)).toBe("Todos os centros, projetos e categorias");
  });
});

describe("formatting", () => {
  it("writes periods in the shortest exact form", () => {
    expect(formatPeriod("2025-08-01", "2026-01-31")).toBe("ago/2025 a jan/2026");
    expect(formatPeriod("2024-02-01", "2024-02-29")).toBe("fev/2024");
    expect(formatPeriod("2025-08-01", "2026-01-15")).toBe("01/08/2025 a 15/01/2026");
    expect(formatShortMonth("2025-12-01")).toBe("dez/25");
  });

  it("always signs deviations", () => {
    expect(formatSignedCurrency(10).replace(/\s/g, " ")).toBe("+R$ 10,00");
    expect(formatSignedPercent(-2.34)).toBe("-2,3%");
    expect(formatSignedPercent(0)).toBe("0,0%");
  });
});

describe("chart axis", () => {
  it("covers the maximum with round steps from zero", () => {
    expect(axisTicks(2_600_000)).toEqual([0, 1_000_000, 2_000_000, 3_000_000]);
    expect(axisTicks(0)).toEqual([0]);
    expect(axisTicks(7)).toEqual([0, 2, 4, 6, 8]);
  });
});

describe("matrix shading", () => {
  const cell = (variance_percent: number, status: BudgetVarianceItem["status"]) => ({ variance_percent, status }) as BudgetMatrixCell;

  it("grows with the distance from the plan", () => {
    expect(matrixCellClass(cell(2, "on_track"), 3)).toBe("");
    expect(matrixCellClass(cell(8, "over_budget"), 3)).toBe("cell-over-1");
    expect(matrixCellClass(cell(20, "over_budget"), 3)).toBe("cell-over-2");
    expect(matrixCellClass(cell(-40, "under_budget"), 3)).toBe("cell-under-3");
  });
});
