"use client";

import { useEffect, useState } from "react";

import { EmptyState, LoadingCards, Notice, Panel } from "@/components/ui";
import { buildVarianceNarrative, describeAllocationBasis } from "@/features/budget/narrative";
import { getBudgetVarianceDrivers, isAbortError } from "@/lib/api";
import { formatCompactPercent, formatCurrency, formatMonthLabel } from "@/lib/format";
import type { BudgetVarianceDriversResponse } from "@/lib/types";

type Target = { costCenterId: number; costCenter: string; startDate: string; endDate: string };
type LoadResult = { key: string; drivers: BudgetVarianceDriversResponse | null; error: string | null };

function useVarianceDrivers(target: Target) {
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

/** Why a cost center deviated from budget: narrative, category contributions and the monthly path. */
export function VarianceExplanation({ target, onClose }: { target: Target; onClose: () => void }) {
  const { drivers, error, loading } = useVarianceDrivers(target);
  const maxShare = drivers ? Math.max(...drivers.by_category.map((item) => Math.abs(item.share_of_variance)), 1) : 1;

  return (
    <Panel
      title={`Por que ${target.costCenter} desviou do orçamento?`}
      subtitle="Explicação gerada por regras fixas a partir dos dados: cada frase é rastreável aos números abaixo."
      actions={
        <button type="button" className="button" onClick={onClose}>
          Fechar explicação
        </button>
      }
    >
      <div id="explicacao-desvio" className="grid" aria-live="polite" aria-busy={loading}>
        {error && <Notice kind="error">{error}</Notice>}
        {loading && <LoadingCards count={2} />}
        {drivers && (
          <>
            <ul className="narrative">
              {buildVarianceNarrative(drivers).map((sentence) => (
                <li key={sentence}>{sentence}</li>
              ))}
            </ul>

            {drivers.by_category.length > 0 ? (
              <div className="contribution-list" role="list" aria-label="Contribuição de cada categoria para o desvio">
                {drivers.by_category.map((item) => (
                  <div key={item.category_id} className="contribution-row" role="listitem">
                    <span>{item.category}</span>
                    <span className={`contribution-bar${item.variance_amount < 0 ? " is-favorable" : ""}`} aria-hidden="true">
                      <span style={{ width: `${(Math.abs(item.share_of_variance) / maxShare) * 100}%` }} />
                    </span>
                    <span>
                      {formatCurrency(item.variance_amount)} ({formatCompactPercent(item.share_of_variance)})
                    </span>
                  </div>
                ))}
              </div>
            ) : (
              <EmptyState title="Sem lançamentos">Não há custos realizados para este centro no período.</EmptyState>
            )}

            <div className="table-shell" role="region" aria-label="Desvio mês a mês" tabIndex={0}>
              <table>
                <caption className="table-caption">Orçado e realizado mês a mês.</caption>
                <thead>
                  <tr>
                    <th scope="col">Mês</th>
                    <th scope="col">Orçado</th>
                    <th scope="col">Realizado</th>
                    <th scope="col">Desvio</th>
                  </tr>
                </thead>
                <tbody>
                  {drivers.by_month.map((month) => (
                    <tr key={month.month}>
                      <td>{formatMonthLabel(month.month)}</td>
                      <td>{formatCurrency(month.planned_amount)}</td>
                      <td>{formatCurrency(month.actual_amount)}</td>
                      <td>
                        <span className={`badge ${month.variance_amount > 0 ? "badge-danger" : "badge-positive"}`}>{formatCurrency(month.variance_amount)}</span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <p className="method-note">{describeAllocationBasis(drivers)}</p>
          </>
        )}
      </div>
    </Panel>
  );
}
