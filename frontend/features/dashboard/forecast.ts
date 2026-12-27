import type { ChartSeries, TimeChartData } from "@/components/time-chart";
import { ON_TRACK_TOLERANCE_PERCENT } from "@/features/budget/narrative";
import { formatCompactCurrency, formatCompactPercent } from "@/lib/format";
import type { ClosingForecastResponse, ProjectionStatus } from "@/lib/types";

export const PROJECTION_STATUS_LABEL: Record<ProjectionStatus, string> = {
  over_budget: "Acima do orçado",
  on_track: "Dentro do orçado",
  under_budget: "Abaixo do orçado",
  no_budget: "Sem orçamento comparável"
};

/** Actuals, forecast with its 80% band, and the monthly budget. */
export function buildForecastChart(forecast: ClosingForecastResponse): TimeChartData {
  let lastActualIndex = -1;
  forecast.months.forEach((month, index) => {
    if (forecast.as_of_month !== null && month.month <= forecast.as_of_month) {
      lastActualIndex = index;
    }
  });
  const series: ChartSeries[] = [
    // All actuals, including months after as_of in a backtest (the model did not see them).
    { name: "Realizado", variant: "actual", values: forecast.months.map((month) => month.actual) },
    {
      name: "Projeção",
      variant: "projection",
      // The forecast line starts at the last actual so both segments connect.
      values: forecast.months.map((month, index) => (index === lastActualIndex ? month.actual : index > lastActualIndex ? month.forecast : null))
    }
  ];
  if (forecast.months.some((month) => month.budget !== null)) {
    series.push({ name: "Orçado", variant: "plan", values: forecast.months.map((month) => month.budget) });
  }

  return {
    months: forecast.months.map((month) => month.month),
    series,
    band: {
      name: "Faixa de 80%",
      lower: forecast.months.map((month) => month.lower),
      upper: forecast.months.map((month) => month.upper)
    }
  };
}

/** "2026 deve fechar 25,8% acima do orçado": the headline of the dashboard, the report and the home page. */
export function describeClosing(forecast: ClosingForecastResponse): string {
  const variance = forecast.projected_variance_percent;
  if (variance === null) {
    return `${forecast.year} deve fechar em ${formatCompactCurrency(forecast.projected_total)}`;
  }
  if (Math.abs(variance) <= ON_TRACK_TOLERANCE_PERCENT) {
    return `${forecast.year} deve fechar dentro do orçado`;
  }
  return `${forecast.year} deve fechar ${formatCompactPercent(Math.abs(variance))} ${variance > 0 ? "acima" : "abaixo"} do orçado`;
}

/** How much of the year is known and how much is projected. */
export function describeForecastBasis(forecast: ClosingForecastResponse): string {
  const actual = forecast.months.filter((month) => forecast.as_of_month !== null && month.month <= forecast.as_of_month).length;
  const projected = forecast.months.length - actual;
  const months = (count: number) => `${count} ${count === 1 ? "mês" : "meses"}`;
  return projected === 0 ? `${months(actual)} realizados, nenhum projetado` : `${months(actual)} de realizado e ${months(projected)} de projeção`;
}

/** Backtest view: actuals exist after the as-of month (the model did not see them). */
export function isBacktest(forecast: ClosingForecastResponse): boolean {
  return forecast.months.some((month) => month.forecast !== null && month.actual !== null);
}
