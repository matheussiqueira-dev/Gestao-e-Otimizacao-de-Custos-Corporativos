import { TableRegion } from "@/components/ui";
import { formatCurrency, formatShortMonth, formatSignedCurrency, formatSignedPercent } from "@/lib/format";
import type { BudgetMatrixCell, BudgetMatrixResponse } from "@/lib/types";

export type Measure = "percent" | "amount" | "actual";

/** Shade steps of the deviation, in percent of the plan. */
export function matrixCellClass(cell: BudgetMatrixCell, tolerance: number): string {
  const size = Math.abs(cell.variance_percent);
  if (cell.status === "on_track" || size <= tolerance) {
    return "";
  }
  return `cell-${cell.status === "over_budget" ? "over" : "under"}-${size > 25 ? 3 : size > 10 ? 2 : 1}`;
}

function cellText(cell: BudgetMatrixCell, measure: Measure): string {
  if (measure === "actual") {
    return formatCurrency(cell.actual_amount);
  }
  if (cell.planned_amount <= 0) {
    return cell.actual_amount > 0 ? "sem orçado" : "";
  }
  return measure === "percent" ? formatSignedPercent(cell.variance_percent) : formatSignedCurrency(cell.variance_amount);
}

function Cell({ cell, measure, tolerance, total = false }: { cell: BudgetMatrixCell; measure: Measure; tolerance: number; total?: boolean }) {
  return (
    <td
      className={`num ${matrixCellClass(cell, tolerance)}${total ? " total-column" : ""}`}
      title={`Orçado ${formatCurrency(cell.planned_amount)}, realizado ${formatCurrency(cell.actual_amount)}`}
    >
      {cellText(cell, measure)}
    </td>
  );
}

/** Every cost center in every month, shaded by its distance from the plan. */
export function MatrixTable({ matrix, measure = "percent" }: { matrix: BudgetMatrixResponse; measure?: Measure }) {
  const tolerance = matrix.tolerance_percent;
  return (
    <>
      <TableRegion label="Matriz de desvio por centro e mês">
        <table className="matrix">
          <thead>
            <tr>
              <th scope="col">Centro</th>
              {matrix.months.map((month) => (
                <th key={month} scope="col" className="num">
                  {formatShortMonth(month)}
                </th>
              ))}
              <th scope="col" className="num total-column">
                Período
              </th>
            </tr>
          </thead>
          <tbody>
            {matrix.rows.map((row) => (
              <tr key={row.cost_center_id}>
                <th scope="row">{row.cost_center}</th>
                {row.cells.map((cell) => (
                  <Cell key={cell.month} cell={cell} measure={measure} tolerance={tolerance} />
                ))}
                <Cell cell={row.total} measure={measure} tolerance={tolerance} total />
              </tr>
            ))}
          </tbody>
          <tfoot>
            <tr>
              <th scope="row">Total</th>
              {matrix.month_totals.map((cell) => (
                <Cell key={cell.month} cell={cell} measure={measure} tolerance={tolerance} />
              ))}
              <Cell cell={matrix.total} measure={measure} tolerance={tolerance} total />
            </tr>
          </tfoot>
        </table>
      </TableRegion>
      <div className="matrix-key">
        <strong>Desvio do orçado:</strong>
        <span>
          <i className="matrix-swatch swatch-under" /> abaixo
        </span>
        <span>
          <i className="matrix-swatch" /> até {tolerance}%
        </span>
        <span>
          <i className="matrix-swatch swatch-over-1" /> até 10%
        </span>
        <span>
          <i className="matrix-swatch swatch-over-2" /> até 25%
        </span>
        <span>
          <i className="matrix-swatch swatch-over-3" /> mais de 25%
        </span>
      </div>
    </>
  );
}
