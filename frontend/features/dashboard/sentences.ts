import { formatCompactPercent, formatCurrency, formatPeriod, formatSignedCurrency, formatSignedPercent } from "@/lib/format";

import type { DashboardData } from "./data";
import { budgetDeviationPercent, topQuickWinSavings } from "./metrics";

/** The simulator opens with the period, the filtered center and the overrun as the savings target. */
export function planHref(data: DashboardData, centerId: number | ""): string {
  const { period_start: start, period_end: end, total_variance: variance } = data.budget;
  const params = new URLSearchParams({ start, end });
  if (variance > 0) {
    params.set("meta", String(Math.ceil(variance)));
  }
  if (centerId) {
    params.set("center", String(centerId));
  }
  return `/simulacoes?${params.toString()}`;
}

export function describeDeviation(data: DashboardData): string {
  const percent = budgetDeviationPercent(data.budget);
  const period = formatPeriod(data.budget.period_start, data.budget.period_end);
  const over = data.budget.items.filter((item) => item.status === "over_budget").length;
  const centers = `${over} de ${data.budget.items.length} ${data.budget.items.length === 1 ? "centro ficou" : "centros ficaram"} acima do orçado.`;
  return `De ${period}, o realizado ficou ${formatSignedCurrency(data.budget.total_variance)} (${formatSignedPercent(percent)}) em relação ao orçado. ${centers}`;
}

export function describeQuickWins({ quickWins }: DashboardData): string {
  if (quickWins.items.length === 0) {
    return "Nenhuma oportunidade de corte passou do gasto mínimo nos filtros escolhidos.";
  }
  const period = formatPeriod(quickWins.period_start, quickWins.period_end);
  return `Um corte de ${formatCompactPercent(quickWins.target_reduction_percent)} ${quickWins.items.length > 1 ? `nas ${Math.min(3, quickWins.items.length)} primeiras oportunidades` : "na única oportunidade"} teria economizado ${formatCurrency(topQuickWinSavings(quickWins))} de ${period}.`;
}
