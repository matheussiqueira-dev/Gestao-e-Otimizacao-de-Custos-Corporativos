"use client";

import { useEffect, useRef, useState } from "react";

import { Deviation, EmptyState, Loading, Notice, TableRegion } from "@/components/ui";
import { buildVarianceNarrative, describeAllocationBasis } from "@/features/budget/narrative";
import { getBudgetVarianceDrivers, isAbortError } from "@/lib/api";
import { formatCompactPercent, formatCurrency, formatMonthLabel } from "@/lib/format";
import type { BudgetVarianceDriversResponse } from "@/lib/types";

export type ExplanationTarget = { costCenterId: number; costCenter: string; startDate: string; endDate: string };
type LoadResult = { key: string; drivers: BudgetVarianceDriversResponse | null; error: string | null };

function useVarianceDrivers(target: ExplanationTarget) {
  const key = `${target.costCenterId}|${target.startDate}|${target.endDate}`;
  const [result, setResult] = useState<LoadResult | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    const [centerId, startDate, endDate] = key.split("|");
    getBudgetVarianceDrivers({ startDate, endDate, costCenterIds: [Number(centerId)] }, { signal: controller.signal })
      .then((drivers) => setResult({ key, drivers, error: null }))
      .catch((error: unknown) => {
        if (!controller.signal.aborted && !isAbortError(error)) {
          setResult({ key, drivers: null, error: error instanceof Error ? error.message : "Falha ao explicar o desvio." });
        }
      });
    return () => controller.abort();
  }, [key]);

  const current = result?.key === key ? result : null;
  return { drivers: current?.drivers ?? null, error: current?.error ?? null, loading: current === null };
}

function Contributions({ drivers }: { drivers: BudgetVarianceDriversResponse }) {
  if (drivers.by_category.length === 0) {
    return <EmptyState title="Sem lançamentos">Este centro não teve custos no período.</EmptyState>;
  }
  const largest = Math.max(1, ...drivers.by_category.map((item) => Math.abs(item.variance_amount)));
  return (
    <TableRegion label="Contribuição de cada categoria para o desvio">
      <table className="bar-table">
        <thead>
          <tr>
            <th scope="col">Categoria</th>
            <th scope="col" className="bar-cell">
              <span className="sr-only">Proporção</span>
            </th>
            <th scope="col" className="num">
              Desvio
            </th>
            <th scope="col" className="num">
              % do desvio
            </th>
          </tr>
        </thead>
        <tbody>
          {drivers.by_category.map((item) => (
            <tr key={item.category_id}>
              <th scope="row">{item.category}</th>
              <td className="bar-cell" aria-hidden="true">
                <span className={`bar ${item.variance_amount > 0 ? "over" : "under"}`} style={{ width: `${(Math.abs(item.variance_amount) / largest) * 100}%` }} />
              </td>
              <td className="num">
                <Deviation value={item.variance_amount} />
              </td>
              <td className="num">{formatCompactPercent(item.share_of_variance)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </TableRegion>
  );
}

type VarianceExplanationProps = {
  target: ExplanationTarget;
  /** True when a click asked for it: the heading then receives the focus. */
  focusOnOpen?: boolean;
  onClose?: () => void;
  showMonths?: boolean;
};

/** Why a cost center deviated from budget: narrative, category contributions and the monthly path. */
export function VarianceExplanation({ target, focusOnOpen = false, onClose, showMonths = true }: VarianceExplanationProps) {
  const { drivers, error, loading } = useVarianceDrivers(target);
  const heading = useRef<HTMLHeadingElement>(null);

  useEffect(() => {
    if (focusOnOpen) {
      heading.current?.focus();
    }
  }, [focusOnOpen, target.costCenterId]);

  return (
    <div className="block" id="explicacao-desvio" aria-busy={loading}>
      <div className="block-head">
        <h3 ref={heading} tabIndex={-1}>
          Por que {target.costCenter} desviou do orçado?
        </h3>
        {onClose && (
          <div className="actions">
            <button type="button" className="button" onClick={onClose}>
              Fechar explicação
            </button>
          </div>
        )}
      </div>
      {error && <Notice kind="error">{error}</Notice>}
      {loading && <Loading height={320}>Calculando a explicação do desvio</Loading>}
      {drivers && (
        <>
          <ul className="narrative" aria-label="Explicação do desvio">
            {buildVarianceNarrative(drivers).map((sentence) => (
              <li key={sentence}>{sentence}</li>
            ))}
          </ul>
          <div className="split even" style={{ marginTop: 20 }}>
            <Contributions drivers={drivers} />
            {showMonths && (
              <TableRegion label="Desvio mês a mês">
                <table>
                  <thead>
                    <tr>
                      <th scope="col">Mês</th>
                      <th scope="col" className="num">
                        Orçado
                      </th>
                      <th scope="col" className="num">
                        Realizado
                      </th>
                      <th scope="col" className="num">
                        Desvio
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {drivers.by_month.map((month) => (
                      <tr key={month.month}>
                        <th scope="row">{formatMonthLabel(month.month)}</th>
                        <td className="num">{formatCurrency(month.planned_amount)}</td>
                        <td className="num">{formatCurrency(month.actual_amount)}</td>
                        <td className="num">
                          <Deviation value={month.variance_amount} />
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </TableRegion>
            )}
          </div>
          <p className="note" style={{ marginTop: 10 }}>
            As frases vêm de regras fixas aplicadas a estes números. {describeAllocationBasis(drivers)}
          </p>
        </>
      )}
    </div>
  );
}
