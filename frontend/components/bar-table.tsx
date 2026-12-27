import { formatCompactPercent, formatCurrency } from "@/lib/format";

import { TableRegion } from "./ui";

export type BarRow = { key: string | number; label: string; value: number };

type BarTableProps = {
  rows: BarRow[];
  label: string;
  nameHeading: string;
  valueHeading: string;
};

/** Ordered bars inside a table: the largest first, with the exact value and its share of the total. */
export function BarTable({ rows, label, nameHeading, valueHeading }: BarTableProps) {
  const ordered = [...rows].sort((a, b) => b.value - a.value);
  const max = Math.max(1, ...ordered.map((row) => row.value));
  const total = ordered.reduce((sum, row) => sum + row.value, 0);

  return (
    <TableRegion label={label}>
      <table className="bar-table">
        <thead>
          <tr>
            <th scope="col">{nameHeading}</th>
            <th scope="col" className="bar-cell">
              <span className="sr-only">Proporção</span>
            </th>
            <th scope="col" className="num">
              {valueHeading}
            </th>
            <th scope="col" className="num">
              % do total
            </th>
          </tr>
        </thead>
        <tbody>
          {ordered.map((row) => (
            <tr key={row.key}>
              <th scope="row">{row.label}</th>
              <td className="bar-cell" aria-hidden="true">
                <span className="bar" style={{ width: `${(Math.max(0, row.value) / max) * 100}%` }} />
              </td>
              <td className="num">{formatCurrency(row.value)}</td>
              <td className="num">{formatCompactPercent(total > 0 ? (row.value / total) * 100 : 0)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </TableRegion>
  );
}
