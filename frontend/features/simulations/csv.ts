import { explainAnomaly } from "@/features/dashboard/metrics";
import { BUDGET_STATUS_LABEL } from "@/features/budget/narrative";
import { escapeCsvCell } from "@/lib/csv";
import type { AnomalyDetectionResponse, BudgetVarianceResponse, SimulationResponse } from "@/lib/types";

export function buildSimulationCsv(result: SimulationResponse): string {
  const header = ["Tipo", "Nome", "Custo atual", "Custo projetado", "Economia", "Economia %"];
  const rows = [
    ...result.center_impact_ranking.map((item) => ["Centro", item.entity_name, item.baseline_amount, item.projected_amount, item.estimated_savings, item.impact_percent]),
    ...result.category_impact_ranking.map((item) => ["Categoria", item.entity_name, item.baseline_amount, item.projected_amount, item.estimated_savings, item.impact_percent])
  ];
  return [header, ...rows].map((row) => row.map(escapeCsvCell).join(";")).join("\n");
}

export function buildBudgetVarianceCsv(budget: BudgetVarianceResponse): string {
  const header = ["Centro", "Orçado", "Realizado", "Desvio", "Desvio %", "Situação"];
  const rows = budget.items.map((item) => [
    item.cost_center,
    item.planned_amount,
    item.actual_amount,
    item.variance_amount,
    item.variance_percent,
    BUDGET_STATUS_LABEL[item.status]
  ]);
  const totals = ["Total", budget.total_planned, budget.total_actual, budget.total_variance, "", ""];
  return [header, ...rows, totals].map((row) => row.map(escapeCsvCell).join(";")).join("\n");
}

/** One row per anomaly with the expected value and excess used by the dashboard table. */
export function buildAnomaliesCsv(anomalies: AnomalyDetectionResponse): string {
  const header = ["Mês", "Centro", "Categoria", "Valor", "Esperado", "Excesso", "Excesso %", "Desvio padrão", "Desvios acima da média"];
  const rows = anomalies.items.map((item) => {
    const explanation = explainAnomaly(item);
    const excessPercent = explanation.excessPercent === null ? "" : Math.round(explanation.excessPercent * 100) / 100;
    return [
      item.month,
      item.cost_center,
      item.category,
      item.amount,
      explanation.expected,
      explanation.excess,
      excessPercent,
      item.baseline_std,
      item.z_score
    ];
  });
  return [header, ...rows].map((row) => row.map(escapeCsvCell).join(";")).join("\n");
}
