import { explainAnomaly } from "@/features/dashboard/metrics";
import type { AnomalyDetectionResponse, BudgetVarianceResponse, SimulationResponse } from "@/lib/types";

// Spreadsheet apps execute cells starting with these characters as formulas.
// Leading whitespace and the full-width variants are also covered.
const FORMULA_TRIGGERS = /^(?:[\t\r\n]|\s*[=+\-@＝＋－＠])/;

/** Quotes a cell and neutralizes formula injection for text values (CWE-1236). */
export function escapeCsvCell(value: string | number): string {
  let text = String(value);
  if (typeof value === "string" && FORMULA_TRIGGERS.test(text)) {
    text = `'${text}`;
  }
  return `"${text.replaceAll('"', '""')}"`;
}

export function buildSimulationCsv(result: SimulationResponse): string {
  const header = ["Tipo", "Entidade", "Baseline", "Projetado", "Economia", "Impacto%"];
  const rows = [
    ...result.center_impact_ranking.map((item) => ["Centro", item.entity_name, item.baseline_amount, item.projected_amount, item.estimated_savings, item.impact_percent]),
    ...result.category_impact_ranking.map((item) => ["Categoria", item.entity_name, item.baseline_amount, item.projected_amount, item.estimated_savings, item.impact_percent])
  ];
  return [header, ...rows].map((row) => row.map(escapeCsvCell).join(";")).join("\n");
}

export function buildBudgetVarianceCsv(budget: BudgetVarianceResponse): string {
  const header = ["Centro", "Orçado", "Realizado", "Desvio", "Desvio%", "Status"];
  const rows = budget.items.map((item) => [
    item.cost_center,
    item.planned_amount,
    item.actual_amount,
    item.variance_amount,
    item.variance_percent,
    item.status
  ]);
  const totals = ["Total", budget.total_planned, budget.total_actual, budget.total_variance, "", ""];
  return [header, ...rows, totals].map((row) => row.map(escapeCsvCell).join(";")).join("\n");
}

/** One row per anomaly with the expected value and excess used by the dashboard table. */
export function buildAnomaliesCsv(anomalies: AnomalyDetectionResponse): string {
  const header = ["Mês", "Centro", "Categoria", "Valor", "Esperado", "Excesso", "Excesso%", "Desvio padrão", "Z-score"];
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

export function downloadCsv(filename: string, csv: string) {
  // The BOM makes Excel read the file as UTF-8 (accents in entity names).
  const blob = new Blob(["﻿", csv], { type: "text/csv;charset=utf-8;" });
  const url = window.URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  link.click();
  // Revoking synchronously can cancel the download in some browsers.
  setTimeout(() => window.URL.revokeObjectURL(url), 0);
}
