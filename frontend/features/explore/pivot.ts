import { escapeCsvCell } from "@/lib/csv";
import { formatMonthLabel, formatShortMonth } from "@/lib/format";
import type { AggregationDimension, CostAggregateItem } from "@/lib/types";

export const DIMENSION_LABEL: Record<AggregationDimension, string> = {
  cost_center: "Centro de custo",
  category: "Categoria",
  project: "Projeto",
  month: "Mês"
};

export type Pivot = {
  columns: string[];
  rows: Array<{ key: string; cells: number[]; total: number }>;
  columnTotals: number[];
  total: number;
};

const cents = (value: number) => Math.round(value * 100);
const sum = (values: number[]) => values.reduce((total, value) => total + value, 0);

/** Months in calendar order; everything else from the largest cost to the smallest. */
function orderKeys(totals: Map<string, number>, dimension: AggregationDimension): string[] {
  const keys = [...totals.keys()];
  return dimension === "month" ? keys.sort() : keys.sort((a, b) => (totals.get(b) ?? 0) - (totals.get(a) ?? 0) || a.localeCompare(b, "pt-BR"));
}

/** Crosses two dimensions of an aggregate; sums in cents, so both axes add up to the same total. */
export function buildPivot(items: CostAggregateItem[], row: AggregationDimension, column: AggregationDimension | null): Pivot {
  const cells = new Map<string, Map<string, number>>();
  const rowTotals = new Map<string, number>();
  const columnTotals = new Map<string, number>();
  for (const item of items) {
    const rowKey = item[row] ?? "";
    const columnKey = column ? (item[column] ?? "") : "";
    const amount = cents(item.total_amount);
    const rowCells = cells.get(rowKey) ?? new Map<string, number>();
    rowCells.set(columnKey, (rowCells.get(columnKey) ?? 0) + amount);
    cells.set(rowKey, rowCells);
    rowTotals.set(rowKey, (rowTotals.get(rowKey) ?? 0) + amount);
    columnTotals.set(columnKey, (columnTotals.get(columnKey) ?? 0) + amount);
  }
  const columns = column ? orderKeys(columnTotals, column) : [];
  return {
    columns,
    rows: orderKeys(rowTotals, row).map((key) => ({
      key,
      cells: columns.map((columnKey) => (cells.get(key)?.get(columnKey) ?? 0) / 100),
      total: (rowTotals.get(key) ?? 0) / 100
    })),
    columnTotals: columns.map((key) => (columnTotals.get(key) ?? 0) / 100),
    total: sum([...rowTotals.values()]) / 100
  };
}

export function labelKey(key: string, dimension: AggregationDimension, short = false): string {
  if (!key) {
    return dimension === "project" ? "Sem projeto" : "Sem nome";
  }
  return dimension === "month" ? (short ? formatShortMonth(key) : formatMonthLabel(key)) : key;
}

export function buildPivotCsv(pivot: Pivot, row: AggregationDimension, column: AggregationDimension | null): string {
  const header = [DIMENSION_LABEL[row], ...pivot.columns.map((key) => labelKey(key, column ?? row)), "Total"];
  const rows = pivot.rows.map((item) => [labelKey(item.key, row), ...item.cells, item.total]);
  return [header, ...rows, ["Total", ...pivot.columnTotals, pivot.total]].map((line) => line.map(escapeCsvCell).join(";")).join("\n");
}
