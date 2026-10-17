import type { ChartData } from "chart.js";

import { formatMonthLabel } from "@/lib/format";
import type { ClosingForecastResponse, ProjectionStatus } from "@/lib/types";

export const PROJECTION_STATUS_LABEL: Record<ProjectionStatus, string> = {
  over_budget: "Acima do orçado",
  on_track: "Dentro do orçado",
  under_budget: "Abaixo do orçado",
  no_budget: "Sem orçamento comparável"
};

/** Actuals (solid), forecast (dashed) with its 80% band, and the monthly budget. */
export function buildForecastChart(forecast: ClosingForecastResponse): ChartData<"line"> {
  let lastActualIndex = -1;
  forecast.months.forEach((month, index) => {
    if (forecast.as_of_month !== null && month.month <= forecast.as_of_month) {
      lastActualIndex = index;
    }
  });
  // The forecast line starts at the last actual so both segments connect.
  const forecastLine = forecast.months.map((month, index) =>
    index === lastActualIndex ? month.actual : index > lastActualIndex ? month.forecast : null
  );

  return {
    labels: forecast.months.map((month) => formatMonthLabel(month.month)),
    datasets: [
      {
        label: "Realizado",
        // All actuals, including months after as_of in a backtest (the model did not see them).
        data: forecast.months.map((month) => month.actual),
        borderColor: "#0f4c81",
        backgroundColor: "#0f4c81",
        borderWidth: 2,
        pointRadius: 3,
        tension: 0.25
      },
      {
        label: "Projeção",
        data: forecastLine,
        borderColor: "#f29f4b",
        backgroundColor: "#f29f4b",
        borderDash: [6, 4],
        borderWidth: 2,
        pointRadius: 2,
        tension: 0.25
      },
      {
        label: "Faixa de 80% (mín.)",
        data: forecast.months.map((month) => month.lower),
        borderColor: "transparent",
        pointRadius: 0
      },
      {
        label: "Faixa de 80%",
        data: forecast.months.map((month) => month.upper),
        borderColor: "transparent",
        backgroundColor: "rgba(242, 159, 75, 0.18)",
        pointRadius: 0,
        fill: "-1"
      },
      {
        label: "Orçamento mensal",
        data: forecast.months.map((month) => month.budget),
        borderColor: "#3d5671",
        backgroundColor: "#3d5671",
        borderDash: [2, 3],
        borderWidth: 1.5,
        pointRadius: 0,
        stepped: "middle"
      }
    ]
  };
}

/** Backtest view: actuals exist after the as-of month (the model did not see them). */
export function isBacktest(forecast: ClosingForecastResponse): boolean {
  return forecast.months.some((month) => month.forecast !== null && month.actual !== null);
}
