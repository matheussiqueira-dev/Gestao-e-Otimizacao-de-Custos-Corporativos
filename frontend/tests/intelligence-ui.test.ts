import { describe, expect, it } from "vitest";

import { buildVarianceNarrative, describeAllocationBasis, findStepChange } from "@/features/budget/narrative";
import { buildForecastChart, describeClosing, describeForecastBasis, isBacktest } from "@/features/dashboard/forecast";
import { handleDemoRequest } from "@/lib/server/demo/handler";
import type { BudgetVarianceDriversResponse, ClosingForecastResponse, MonthlyVariance } from "@/lib/types";

const month = (value: string, planned: number, actual: number): MonthlyVariance => ({
  month: value,
  planned_amount: planned,
  actual_amount: actual,
  variance_amount: actual - planned
});

function drivers(overrides: Partial<BudgetVarianceDriversResponse> = {}): BudgetVarianceDriversResponse {
  return {
    period_start: "2025-08-01",
    period_end: "2025-10-31",
    cost_center_ids: [1],
    cost_centers: ["Operações"],
    planned_amount: 300,
    actual_amount: 360,
    variance_amount: 60,
    variance_percent: 20,
    allocation_basis: "previous_period",
    basis_period_start: "2025-05-01",
    basis_period_end: "2025-07-31",
    by_category: [
      { category_id: 1, category: "Energia", allocated_budget: 100, actual_amount: 140, variance_amount: 40, share_of_variance: 66.67 },
      { category_id: 2, category: "Viagens", allocated_budget: 200, actual_amount: 220, variance_amount: 20, share_of_variance: 33.33 }
    ],
    by_month: [month("2025-08-01", 100, 102), month("2025-09-01", 100, 128), month("2025-10-01", 100, 130)],
    ...overrides
  };
}

describe("variance narrative", () => {
  it("states the variance, its main drivers and a step change", async () => {
    const sentences = buildVarianceNarrative(drivers());

    expect(sentences[0]).toMatch(/^Operações ficou R\$\s60,00 \(20,0%\) acima do orçado entre/);
    expect(sentences[1]).toMatch(/^Energia explica 66,7% do desvio .*seguida de Viagens \(33,3%\)\.$/);
    expect(sentences.at(-1)).toMatch(/^Há uma mudança de patamar a partir de set\/2025/);
  });

  it("calls a small deviation on track and skips the driver ranking", () => {
    const sentences = buildVarianceNarrative(drivers({ variance_amount: 3, variance_percent: 1 }));

    expect(sentences[0]).toContain("ficou dentro do orçado");
    expect(sentences.some((sentence) => sentence.includes("explica"))).toBe(false);
  });

  it("flags a diffuse variance and handles missing budget", () => {
    const diffuse = drivers({
      by_category: [1, 2, 3, 4].map((id) => ({
        category_id: id,
        category: `C${id}`,
        allocated_budget: 75,
        actual_amount: 90,
        variance_amount: 15,
        share_of_variance: 25
      }))
    });
    expect(buildVarianceNarrative(diffuse)).toContain("O desvio é difuso: nenhuma categoria responde sozinha por 30% ou mais.");
    expect(buildVarianceNarrative(drivers({ planned_amount: 0, variance_percent: null }))[0]).toContain("não tem orçamento cadastrado");
  });

  it("finds the month where the variance level jumps", () => {
    expect(findStepChange(drivers().by_month)?.month).toBe("2025-09-01");
    expect(findStepChange([month("2025-01-01", 100, 105), month("2025-02-01", 100, 106)])).toBeNull();
  });

  it("explains how the budget was split across categories", () => {
    expect(describeAllocationBasis(drivers())).toContain("mix realizado de mai/2025 a jul/2025");
    expect(describeAllocationBasis(drivers({ allocation_basis: "current_mix" }))).toContain("Sem histórico anterior");
  });

  it("narrates real demo data", async () => {
    const response = handleDemoRequest("GET", "budgets/variance/drivers", new URLSearchParams("start_date=2025-08-01&end_date=2026-01-31&cost_center_ids=1"));
    const sentences = buildVarianceNarrative(await response.json());

    expect(sentences.join(" ")).toContain("mudança de patamar a partir de set/2025");
  });
});

describe("forecast chart", () => {
  const forecast = {
    as_of_month: "2025-02-01",
    months: [
      { month: "2025-01-01", actual: 10, forecast: null, lower: null, upper: null, budget: 9 },
      { month: "2025-02-01", actual: 12, forecast: null, lower: null, upper: null, budget: 9 },
      { month: "2025-03-01", actual: 15, forecast: 13, lower: 11, upper: 15, budget: 9 }
    ]
  } as ClosingForecastResponse;

  it("connects the forecast to the last actual and keeps later actuals for backtests", () => {
    const chart = buildForecastChart(forecast);

    expect(chart.series.map((item) => [item.variant, item.values])).toEqual([
      ["actual", [10, 12, 15]],
      ["projection", [null, 12, 13]],
      ["plan", [9, 9, 9]]
    ]);
    expect(chart.band).toMatchObject({ lower: [null, null, 11], upper: [null, null, 15] });
    expect(isBacktest(forecast)).toBe(true);
    expect(describeForecastBasis(forecast)).toBe("2 meses de realizado e 1 mês de projeção");
  });

  it("states the closing against the budget, when there is one", () => {
    const closing = (projected_variance_percent: number | null) =>
      describeClosing({ year: 2026, projected_total: 29_148_934.91, projected_variance_percent } as ClosingForecastResponse).replace(/\s/g, " ");

    expect(closing(25.82)).toBe("2026 deve fechar 25,8% acima do orçado");
    expect(closing(-10)).toBe("2026 deve fechar 10,0% abaixo do orçado");
    expect(closing(2.9)).toBe("2026 deve fechar dentro do orçado");
    expect(closing(null)).toBe("2026 deve fechar em R$ 29,1 mi");
  });
});
