import { Deviation, EmptyState, TableRegion } from "@/components/ui";
import { BUDGET_STATUS_LABEL } from "@/features/budget/narrative";
import { formatCurrency } from "@/lib/format";
import type { BudgetVarianceResponse } from "@/lib/types";


type BudgetTableProps = {
  budget: BudgetVarianceResponse;
  explainingCenterId?: number | null;
  onExplain?: (costCenterId: number, costCenter: string) => void;
};

/** Planned x actual of the period, by cost center, largest deviation first. */
export function BudgetTable({ budget, explainingCenterId = null, onExplain }: BudgetTableProps) {
  if (budget.items.length === 0) {
    return <EmptyState title="Sem centros para comparar">Nenhum centro de custo corresponde ao filtro escolhido.</EmptyState>;
  }
  const totalPercent = budget.total_planned > 0 ? (budget.total_variance / budget.total_planned) * 100 : null;
  return (
    <TableRegion label="Tabela de variação orçamentária">
      <table>
        <thead>
          <tr>
            <th scope="col">Centro</th>
            <th scope="col" className="num">
              Orçado
            </th>
            <th scope="col" className="num">
              Realizado
            </th>
            <th scope="col" className="num">
              Desvio
            </th>
            <th scope="col" className="num">
              Desvio %
            </th>
            <th scope="col">Situação</th>
            {onExplain && (
              <th scope="col">
                <span className="sr-only">Ações</span>
              </th>
            )}
          </tr>
        </thead>
        <tbody>
          {budget.items.map((item) => (
            <tr key={item.cost_center_id}>
              <th scope="row">{item.cost_center}</th>
              <td className="num">{formatCurrency(item.planned_amount)}</td>
              <td className="num">{formatCurrency(item.actual_amount)}</td>
              <td className="num">
                <Deviation value={item.variance_amount} neutral={item.status === "on_track"} />
              </td>
              <td className="num">
                <Deviation value={item.variance_percent} unit="percent" neutral={item.status === "on_track"} />
              </td>
              <td>{BUDGET_STATUS_LABEL[item.status]}</td>
              {onExplain && (
                <td className="action">
                  <button
                    type="button"
                    className="button-link"
                    aria-expanded={explainingCenterId === item.cost_center_id}
                    aria-controls="explicacao-desvio"
                    aria-label={`Explicar desvio de ${item.cost_center}`}
                    onClick={() => onExplain(item.cost_center_id, item.cost_center)}
                  >
                    Explicar desvio
                  </button>
                </td>
              )}
            </tr>
          ))}
        </tbody>
        <tfoot>
          <tr>
            <th scope="row">Total</th>
            <td className="num">{formatCurrency(budget.total_planned)}</td>
            <td className="num">{formatCurrency(budget.total_actual)}</td>
            <td className="num">
              <Deviation value={budget.total_variance} />
            </td>
            <td className="num">{totalPercent !== null && <Deviation value={totalPercent} unit="percent" />}</td>
            <td colSpan={onExplain ? 2 : 1} />
          </tr>
        </tfoot>
      </table>
    </TableRegion>
  );
}
