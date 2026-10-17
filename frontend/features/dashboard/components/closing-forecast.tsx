"use client";

import { useEffect, useMemo, useState } from "react";

import { LineChart } from "@/components/charts";
import { EmptyState, KpiCard, Notice, Panel, Pill } from "@/components/ui";
import { type DimensionFilters, getClosingForecast, isAbortError } from "@/lib/api";
import { formatCompactPercent, formatCurrency, formatMonthLabel } from "@/lib/format";
import type { ClosingForecastResponse } from "@/lib/types";

import { buildForecastChart, isBacktest, PROJECTION_STATUS_LABEL } from "../forecast";

const CHART_OPTIONS = {
  plugins: {
    // The lower band edge only exists to fill the band; keep it out of the legend.
    legend: { labels: { filter: (item: { text: string }) => !item.text.includes("(mín.)") } }
  }
} as const;

type BacktestResult = { asOf: string; forecast: ClosingForecastResponse | null; error: string | null };

/** Re-runs the projection as if `asOf` were the last closed month (null = latest data). */
function useBacktest(asOf: string | null, dimensions: DimensionFilters) {
  const [result, setResult] = useState<BacktestResult | null>(null);
  const dimensionsKey = JSON.stringify(dimensions);

  useEffect(() => {
    if (!asOf) {
      return;
    }
    const controller = new AbortController();
    getClosingForecast({ ...JSON.parse(dimensionsKey), asOf }, { signal: controller.signal })
      .then((forecast) => setResult({ asOf, forecast, error: null }))
      .catch((error: unknown) => {
        if (!controller.signal.aborted && !isAbortError(error)) {
          setResult({ asOf, forecast: null, error: error instanceof Error ? error.message : "Falha ao projetar." });
        }
      });
    return () => controller.abort();
  }, [asOf, dimensionsKey]);

  const current = asOf && result?.asOf === asOf ? result : null;
  return { forecast: current?.forecast ?? null, error: current?.error ?? null, loading: asOf !== null && current === null };
}

export function ClosingForecastPanel({ initial, dimensions }: { initial: ClosingForecastResponse; dimensions: DimensionFilters }) {
  const [asOfMonth, setAsOfMonth] = useState("");
  const asOf = asOfMonth ? `${asOfMonth}-28` : null;
  const backtest = useBacktest(asOf, dimensions);
  const forecast = backtest.forecast ?? initial;
  const chart = useMemo(() => buildForecastChart(forecast), [forecast]);
  const latestMonth = initial.as_of_month?.slice(0, 7) ?? "";

  if (initial.as_of_month === null) {
    return null;
  }

  const variance = forecast.projected_variance_percent;
  const backtesting = isBacktest(forecast);

  return (
    <section id="projecao-dashboard" className="grid" aria-label="Projeção de fechamento do ano">
      <div className="grid metrics-grid">
        <KpiCard
          label={`Fechamento projetado ${forecast.year}`}
          value={formatCurrency(forecast.projected_total)}
          subtitle={`Faixa de 80%: ${formatCurrency(forecast.projected_lower)} a ${formatCurrency(forecast.projected_upper)}`}
        />
        <KpiCard
          label="Realizado no ano"
          value={formatCurrency(forecast.actual_to_date)}
          subtitle={`Até ${formatMonthLabel(forecast.as_of_month ?? "")}`}
        />
        <KpiCard
          label="Orçamento anual"
          value={forecast.budget_total !== null ? formatCurrency(forecast.budget_total) : "—"}
          subtitle={forecast.budget_comparable ? "Soma dos centros no escopo" : "Indisponível com filtro de projeto/categoria"}
        />
        <KpiCard
          label="Desvio projetado"
          value={forecast.projected_variance !== null ? formatCurrency(forecast.projected_variance) : "—"}
          subtitle={variance !== null ? `${formatCompactPercent(variance)} do orçamento anual` : "Sem orçamento comparável"}
          tone={variance === null ? "neutral" : variance > 3 ? "danger" : "positive"}
        />
      </div>

      <div className="grid panels-grid">
        <Panel
          title="Projeção de fechamento"
          subtitle="Holt com tendência amortecida por centro de custo, somado de baixo para cima. A faixa cobre 80% dos cenários prováveis."
          actions={
            <div className="field field-inline">
              <label htmlFor="forecast-as-of">Projetar a partir de</label>
              <input
                id="forecast-as-of"
                type="month"
                min={`${initial.year - 1}-01`}
                max={latestMonth}
                value={asOfMonth}
                onChange={(event) => setAsOfMonth(event.target.value)}
              />
              {asOfMonth && (
                <button type="button" className="button" onClick={() => setAsOfMonth("")}>
                  Usar dados mais recentes
                </button>
              )}
            </div>
          }
        >
          {backtest.error && <Notice kind="error">{backtest.error}</Notice>}
          {backtesting && (
            <Notice>
              Backtest: o modelo usou dados só até {formatMonthLabel(forecast.as_of_month ?? "")}. Compare a linha tracejada com o realizado dos
              meses seguintes.
            </Notice>
          )}
          <div className="chart-shell" aria-busy={backtest.loading}>
            <LineChart data={chart} options={CHART_OPTIONS} ariaLabel="Gráfico do realizado mensal, da projeção até dezembro com faixa de 80% e do orçamento mensal" />
          </div>
        </Panel>

        <Panel title="Fechamento projetado por centro" subtitle="Onde o ano deve terminar acima ou abaixo do orçamento, se a tendência atual continuar.">
          {forecast.by_cost_center.length > 0 ? (
            <div className="table-shell" role="region" aria-label="Tabela de fechamento projetado por centro" tabIndex={0}>
              <table>
                <caption className="table-caption">Projeção anual por centro comparada ao orçamento.</caption>
                <thead>
                  <tr>
                    <th scope="col">Centro</th>
                    <th scope="col">Projetado</th>
                    <th scope="col">Orçado</th>
                    <th scope="col">Desvio</th>
                  </tr>
                </thead>
                <tbody>
                  {forecast.by_cost_center.map((center) => (
                    <tr key={center.cost_center_id}>
                      <td>{center.cost_center}</td>
                      <td>{formatCurrency(center.projected_total)}</td>
                      <td>{center.budget_total !== null ? formatCurrency(center.budget_total) : "—"}</td>
                      <td>
                        <Pill tone={center.status === "over_budget" ? "danger" : center.status === "no_budget" ? "neutral" : "positive"}>
                          {center.projected_variance_percent !== null ? formatCompactPercent(center.projected_variance_percent) : "—"}
                          <span className="sr-only"> · {PROJECTION_STATUS_LABEL[center.status]}</span>
                        </Pill>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <EmptyState title="Sem histórico para projetar">Não há lançamentos no escopo filtrado até o mês de referência.</EmptyState>
          )}
        </Panel>
      </div>
    </section>
  );
}
