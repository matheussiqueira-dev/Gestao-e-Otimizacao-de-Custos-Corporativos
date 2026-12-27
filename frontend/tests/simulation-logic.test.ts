import { describe, expect, it } from "vitest";

import { buildAnomaliesCsv, buildBudgetVarianceCsv, buildSimulationCsv } from "@/features/simulations/csv";
import {
  buildComparisonScenarios,
  buildTemplateCuts,
  clampPercent,
  hasEffectiveCuts,
  sanitizeAmount,
  simulationInputsKey
} from "@/features/simulations/scenario-logic";
import { escapeCsvCell } from "@/lib/csv";
import type { SavedScenario } from "@/lib/scenario-storage";
import type { SimulationResponse } from "@/lib/types";

const cut = { cost_center_id: 1, percent_cut: 5, absolute_cut: 0 };

function saved(id: string, name: string): SavedScenario {
  return { id, name, createdAt: "", startDate: "2025-01-01", endDate: "2025-01-31", centerCuts: [cut], categoryCuts: [] };
}

describe("cut inputs", () => {
  it("only counts cuts that reduce cost", () => {
    expect(hasEffectiveCuts({ centerCuts: [{ ...cut, percent_cut: 0 }], categoryCuts: [] })).toBe(false);
    expect(hasEffectiveCuts({ centerCuts: [], categoryCuts: [{ category_id: 2, percent_cut: 0, absolute_cut: 100 }] })).toBe(true);
  });

  it("sanitizes free-form amounts and clamps percents", () => {
    expect(sanitizeAmount("-500")).toBe(0);
    expect(sanitizeAmount("abc")).toBe(0);
    expect(sanitizeAmount("1500.5")).toBe(1500.5);
    expect(clampPercent(75)).toBe(60);
  });

  it("changes the inputs key when any input changes", () => {
    const window = { startDate: "2025-01-01", endDate: "2025-01-31" };
    const base = simulationInputsKey(window, { centerCuts: [cut], categoryCuts: [] });

    expect(simulationInputsKey(window, { centerCuts: [cut], categoryCuts: [] })).toBe(base);
    expect(simulationInputsKey(window, { centerCuts: [{ ...cut, percent_cut: 6 }], categoryCuts: [] })).not.toBe(base);
    expect(simulationInputsKey({ ...window, endDate: "2025-02-28" }, { centerCuts: [cut], categoryCuts: [] })).not.toBe(base);
  });

  it("builds templates from the first two centers and categories", () => {
    const items = [1, 2, 3].map((id) => ({ id, code: `C${id}`, name: `N${id}` }));

    const template = buildTemplateCuts("aggressive", items, items);

    expect(template.centerCuts.map((item) => [item.cost_center_id, item.percent_cut])).toEqual([
      [1, 12],
      [2, 12]
    ]);
    expect(template.categoryCuts.every((item) => item.percent_cut === 10)).toBe(true);
  });
});

describe("comparison payload", () => {
  it("puts the current scenario first and disambiguates colliding names", () => {
    const scenarios = buildComparisonScenarios({
      saved: [saved("a", "Plano"), saved("b", "plano"), saved("c", "Outro")],
      selectedIds: ["a", "b"],
      current: { name: "Plano", centerCuts: [cut], categoryCuts: [] }
    });

    expect(scenarios.map((item) => item.scenario_name)).toEqual(["Plano (Atual)", "Plano", "plano (2)"]);
  });

  it("replaces names the API would reject", () => {
    const scenarios = buildComparisonScenarios({
      saved: [saved("a", "AB"), saved("b", "x".repeat(120))],
      selectedIds: ["a", "b"],
      current: { name: "  ", centerCuts: [cut], categoryCuts: [] }
    });

    expect(scenarios[0].scenario_name).toBe("Cenário atual");
    expect(scenarios[1].scenario_name).toBe("Cenário salvo 1");
    expect([...scenarios[2].scenario_name].length).toBeLessThanOrEqual(80);
  });
});

describe("CSV export", () => {
  it("quotes cells and neutralizes spreadsheet formulas", () => {
    expect(escapeCsvCell('Centro "A"')).toBe('"Centro ""A"""');
    expect(escapeCsvCell("=HYPERLINK(\"x\")")).toBe('"\'=HYPERLINK(""x"")"');
    expect(escapeCsvCell(-150.5)).toBe('"-150,5"');
  });

  it("exports center and category rankings", () => {
    const item = { entity_id: 1, entity_name: "@Ops", baseline_amount: 100, projected_amount: 90, estimated_savings: 10, impact_percent: 10 };
    const result = { center_impact_ranking: [item], category_impact_ranking: [{ ...item, entity_name: "Energia" }] } as SimulationResponse;

    const lines = buildSimulationCsv(result).split("\n");

    expect(lines).toHaveLength(3);
    expect(lines[1]).toBe('"Centro";"\'@Ops";"100";"90";"10";"10"');
    expect(lines[2].startsWith('"Categoria";"Energia"')).toBe(true);
  });
});

describe("budget variance CSV", () => {
  it("exports one row per center, the portfolio totals and neutralized names", () => {
    const csv = buildBudgetVarianceCsv({
      period_start: "2025-01-01",
      period_end: "2025-03-31",
      tolerance_percent: 5,
      total_planned: 300,
      total_actual: 330,
      total_variance: 30,
      items: [
        {
          cost_center_id: 1,
          cost_center: "=Operações",
          planned_amount: 100,
          actual_amount: 130,
          variance_amount: 30,
          variance_percent: 30,
          status: "over_budget"
        }
      ]
    });

    expect(csv.split("\n")).toEqual([
      '"Centro";"Orçado";"Realizado";"Desvio";"Desvio %";"Situação"',
      '"\'=Operações";"100";"130";"30";"30";"Acima"',
      '"Total";"300";"330";"30";"";""'
    ]);
  });
});

describe("anomalies CSV", () => {
  it("exports expected value, excess and z-score with neutralized names", () => {
    const csv = buildAnomaliesCsv({
      period_start: "2025-01-01",
      period_end: "2025-12-31",
      threshold_z: 2,
      items: [
        { month: "2025-11-01", cost_center: "@Marketing", category: "Viagens", amount: 1750, baseline_mean: 1000, baseline_std: 250, z_score: 3 },
        { month: "2025-10-01", cost_center: "Operações", category: "Energia", amount: 300, baseline_mean: 0, baseline_std: 0, z_score: 4.5 }
      ]
    });

    expect(csv.split("\n")).toEqual([
      '"Mês";"Centro";"Categoria";"Valor";"Esperado";"Excesso";"Excesso %";"Desvio padrão";"Desvios acima da média"',
      '"2025-11-01";"\'@Marketing";"Viagens";"1750";"1000";"750";"75";"250";"3"',
      '"2025-10-01";"Operações";"Energia";"300";"0";"300";"";"0";"4,5"'
    ]);
  });

  it("exports only the header when there are no anomalies", () => {
    const csv = buildAnomaliesCsv({ period_start: "2025-01-01", period_end: "2025-01-31", threshold_z: 2, items: [] });
    expect(csv).toBe('"Mês";"Centro";"Categoria";"Valor";"Esperado";"Excesso";"Excesso %";"Desvio padrão";"Desvios acima da média"');
  });
});
