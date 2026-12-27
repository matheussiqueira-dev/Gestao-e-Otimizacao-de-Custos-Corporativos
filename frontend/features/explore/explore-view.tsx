"use client";

import { useEffect, useMemo, useState } from "react";

import { EmptyState, Loading, Notice, TableRegion } from "@/components/ui";
import { downloadCsv } from "@/lib/csv";
import { getCostAggregate, isAbortError } from "@/lib/api";
import { type DateWindow, getDefaultDashboardDates, isDateWindowValid, resolveReferenceDate } from "@/lib/date";
import { formatCurrency, formatPeriod } from "@/lib/format";
import { useLatestDataDate } from "@/lib/reference-data";
import type { AggregationDimension, CostAggregateItem } from "@/lib/types";

import { buildPivot, buildPivotCsv, DIMENSION_LABEL, labelKey } from "./pivot";

const DIMENSIONS = Object.keys(DIMENSION_LABEL) as AggregationDimension[];

type Query = DateWindow & { row: AggregationDimension; column: AggregationDimension | null };
type LoadResult = { key: string; query: Query; items: CostAggregateItem[]; error: string | null };

function useAggregate(query: Query, enabled: boolean) {
  const key = JSON.stringify(query);
  const [result, setResult] = useState<LoadResult | null>(null);

  useEffect(() => {
    if (!enabled) {
      return;
    }
    const controller = new AbortController();
    const current = JSON.parse(key) as Query;
    const groupBy = current.column ? [current.row, current.column] : [current.row];
    getCostAggregate({ startDate: current.startDate, endDate: current.endDate, groupBy }, { signal: controller.signal })
      .then((response) => setResult({ key, query: current, items: response.items, error: null }))
      .catch((error: unknown) => {
        if (!controller.signal.aborted && !isAbortError(error)) {
          setResult({ key, query: current, items: [], error: error instanceof Error ? error.message : "Falha ao carregar os custos." });
        }
      });
    return () => controller.abort();
  }, [key, enabled]);

  return { result, loading: enabled && result?.key !== key };
}

/** Cost crossed by any two dimensions, with totals on both axes. */
export function ExploreView() {
  const { latestDate, resolved } = useLatestDataDate();
  const [windowOverride, setWindowOverride] = useState<DateWindow | null>(null);
  const dateWindow = useMemo(() => windowOverride ?? getDefaultDashboardDates(resolveReferenceDate(latestDate)), [latestDate, windowOverride]);
  const [row, setRow] = useState<AggregationDimension>("category");
  const [column, setColumn] = useState<AggregationDimension | null>("cost_center");
  const windowValid = isDateWindowValid(dateWindow);
  const { result, loading } = useAggregate({ ...dateWindow, row, column }, resolved && windowValid);

  // The table always describes the query it came from, also while the next one loads.
  const shown = result?.query;
  const pivot = useMemo(() => (result && !result.error ? buildPivot(result.items, result.query.row, result.query.column) : null), [result]);

  const changeRow = (next: AggregationDimension) => {
    // Swaps the axes instead of allowing the same dimension twice.
    if (next === column) {
      setColumn(row);
    }
    setRow(next);
  };

  return (
    <>
      <div className="filter-bar form-row" role="group" aria-label="Configuração da tabela">
        <div className="field">
          <label htmlFor="explore-row">Linhas</label>
          <select id="explore-row" value={row} onChange={(event) => changeRow(event.target.value as AggregationDimension)}>
            {DIMENSIONS.map((dimension) => (
              <option key={dimension} value={dimension}>
                {DIMENSION_LABEL[dimension]}
              </option>
            ))}
          </select>
        </div>
        <div className="field">
          <label htmlFor="explore-column">Colunas</label>
          <select id="explore-column" value={column ?? ""} onChange={(event) => setColumn((event.target.value || null) as AggregationDimension | null)}>
            <option value="">Só o total</option>
            {DIMENSIONS.filter((dimension) => dimension !== row).map((dimension) => (
              <option key={dimension} value={dimension}>
                {DIMENSION_LABEL[dimension]}
              </option>
            ))}
          </select>
        </div>
        <div className="field">
          <label htmlFor="explore-start">Data inicial</label>
          <input
            id="explore-start"
            type="date"
            value={dateWindow.startDate}
            onChange={(event) => setWindowOverride({ ...dateWindow, startDate: event.target.value })}
          />
        </div>
        <div className="field">
          <label htmlFor="explore-end">Data final</label>
          <input
            id="explore-end"
            type="date"
            value={dateWindow.endDate}
            onChange={(event) => setWindowOverride({ ...dateWindow, endDate: event.target.value })}
          />
        </div>
        <button
          type="button"
          className="button"
          disabled={!pivot || !shown || loading || pivot.rows.length === 0}
          onClick={() => pivot && shown && downloadCsv(`custos-${shown.startDate}-${shown.endDate}.csv`, buildPivotCsv(pivot, shown.row, shown.column))}
        >
          Baixar em CSV
        </button>
      </div>

      {!windowValid && <Notice kind="error">A data inicial precisa ser menor ou igual à data final.</Notice>}
      {result?.error && !loading && <Notice kind="error">{result.error}</Notice>}
      {!result && windowValid && <Loading height={360}>Carregando os custos</Loading>}
      {pivot && shown && (
        <div aria-busy={loading} style={{ marginTop: 24 }}>
          {pivot.rows.length === 0 ? (
            <EmptyState title="Sem lançamentos no período">Escolha outras datas para ver os custos.</EmptyState>
          ) : (
            <TableRegion label="Tabela de custos por dimensão">
              <table>
                <caption className="sr-only">
                  Custo realizado de {formatPeriod(shown.startDate, shown.endDate)}, em reais
                </caption>
                <thead>
                  <tr>
                    <th scope="col">{DIMENSION_LABEL[shown.row]}</th>
                    {shown.column &&
                      pivot.columns.map((key) => (
                        <th key={key} scope="col" className="num">
                          {labelKey(key, shown.column ?? shown.row, true)}
                        </th>
                      ))}
                    <th scope="col" className="num">
                      Total
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {pivot.rows.map((item) => (
                    <tr key={item.key}>
                      <th scope="row">{labelKey(item.key, shown.row)}</th>
                      {item.cells.map((value, index) => (
                        <td key={pivot.columns[index]} className="num">
                          {value === 0 ? "" : formatCurrency(value)}
                        </td>
                      ))}
                      <td className="num">
                        <strong>{formatCurrency(item.total)}</strong>
                      </td>
                    </tr>
                  ))}
                </tbody>
                <tfoot>
                  <tr>
                    <th scope="row">Total</th>
                    {pivot.columnTotals.map((value, index) => (
                      <td key={pivot.columns[index]} className="num">
                        {formatCurrency(value)}
                      </td>
                    ))}
                    <td className="num">{formatCurrency(pivot.total)}</td>
                  </tr>
                </tfoot>
              </table>
            </TableRegion>
          )}
          <p className="note" style={{ marginTop: 8 }}>
            Custo realizado de {formatPeriod(shown.startDate, shown.endDate)}. Células vazias não tiveram lançamento.
          </p>
        </div>
      )}
    </>
  );
}
