"use client";

import { useEffect, useMemo, useState } from "react";

import { TimeChart } from "@/components/time-chart-lazy";
import { Block, EmptyState, Notice } from "@/components/ui";
import { type DimensionFilters, getClosingForecast, isAbortError } from "@/lib/api";
import { formatMonthLabel } from "@/lib/format";
import type { ClosingForecastResponse } from "@/lib/types";

import { buildForecastChart, describeClosing, describeForecastBasis, isBacktest } from "../forecast";
import { CenterProjectionTable, ForecastStats } from "./forecast-summary";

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

export function ClosingForecast({ initial, dimensions }: { initial: ClosingForecastResponse; dimensions: DimensionFilters }) {
  const [asOfMonth, setAsOfMonth] = useState("");
  const asOf = asOfMonth ? `${asOfMonth}-28` : null;
  const backtest = useBacktest(asOf, dimensions);
  const forecast = backtest.forecast ?? initial;
  const chart = useMemo(() => buildForecastChart(forecast), [forecast]);

  if (initial.as_of_month === null) {
    return <EmptyState title="Sem histórico para projetar">Não há lançamentos nos filtros escolhidos. Limpe os filtros para ver a projeção.</EmptyState>;
  }

  return (
    <>
      <p className="answer wide">{describeClosing(forecast)}</p>
      <p className="lead">{describeForecastBasis(forecast)}. A projeção sempre cobre o ano inteiro e não depende do período escolhido nos filtros.</p>

      <div className="block" style={{ marginTop: 20 }}>
        <ForecastStats forecast={forecast} />
      </div>

      <div className="split" style={{ marginTop: 32 }}>
        <Block
          title="Realizado, projeção e orçado por mês"
          actions={
            <>
              <label htmlFor="forecast-as-of">Projetar a partir de</label>
              <input
                id="forecast-as-of"
                type="month"
                style={{ width: "auto" }}
                min={`${initial.year - 1}-01`}
                max={initial.as_of_month.slice(0, 7)}
                value={asOfMonth}
                onChange={(event) => setAsOfMonth(event.target.value)}
              />
              {asOfMonth && (
                <button type="button" className="button" onClick={() => setAsOfMonth("")}>
                  Usar dados mais recentes
                </button>
              )}
            </>
          }
        >
          {backtest.error && <Notice kind="error">{backtest.error}</Notice>}
          {isBacktest(forecast) && forecast.as_of_month && (
            <Notice>
              Teste do modelo: ele usou dados só até {formatMonthLabel(forecast.as_of_month)}. Compare a linha tracejada com o realizado dos
              meses seguintes.
            </Notice>
          )}
          <div aria-busy={backtest.loading}>
            <TimeChart data={chart} ariaLabel="Realizado mensal, projeção até dezembro com faixa de 80% e orçado mensal" />
          </div>
        </Block>
        <Block title="Fechamento por centro">
          <CenterProjectionTable centers={forecast.by_cost_center} />
          <p className="note">Do maior estouro para a maior folga. Desvio em % do orçamento anual do centro.</p>
        </Block>
      </div>
    </>
  );
}
