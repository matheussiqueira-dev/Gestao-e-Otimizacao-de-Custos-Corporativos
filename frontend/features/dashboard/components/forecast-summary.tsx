import { Deviation, EmptyState, Stat, StatRow, TableRegion } from "@/components/ui";
import { formatCompactCurrency, formatCurrency, formatMonthLabel, formatSignedCurrency, formatSignedPercent } from "@/lib/format";
import type { CenterProjection, ClosingForecastResponse } from "@/lib/types";

import { PROJECTION_STATUS_LABEL } from "../forecast";

export function ForecastStats({ forecast }: { forecast: ClosingForecastResponse }) {
  const variance = forecast.projected_variance;
  const percent = forecast.projected_variance_percent;
  return (
    <StatRow label="Resumo do fechamento projetado">
      <Stat
        label={`Fechamento projetado ${forecast.year}`}
        value={formatCurrency(forecast.projected_total)}
        note={`Faixa de 80%: ${formatCompactCurrency(forecast.projected_lower)} a ${formatCompactCurrency(forecast.projected_upper)}`}
      />
      <Stat
        label="Orçamento anual"
        value={forecast.budget_total !== null ? formatCurrency(forecast.budget_total) : "Não se aplica"}
        note={forecast.budget_comparable ? "Soma dos centros de custo" : "O orçamento não é definido por projeto nem categoria"}
      />
      <Stat
        label="Desvio projetado"
        value={variance !== null ? formatSignedCurrency(variance) : "Não se aplica"}
        note={percent !== null ? `${formatSignedPercent(percent)} do orçamento anual` : undefined}
        tone={percent !== null && Math.abs(percent) > 3 ? (percent > 0 ? "over" : "under") : undefined}
      />
      <Stat
        label="Realizado no ano"
        value={formatCurrency(forecast.actual_to_date)}
        note={forecast.as_of_month ? `Até ${formatMonthLabel(forecast.as_of_month)}` : undefined}
      />
    </StatRow>
  );
}

export function CenterProjectionTable({ centers }: { centers: CenterProjection[] }) {
  if (centers.length === 0) {
    return <EmptyState title="Sem histórico para projetar">Não há lançamentos nos filtros escolhidos até o mês de referência.</EmptyState>;
  }
  return (
    <TableRegion label="Tabela de fechamento projetado por centro">
      <table>
        <thead>
          <tr>
            <th scope="col">Centro</th>
            <th scope="col" className="num">
              Projetado
            </th>
            <th scope="col" className="num">
              Orçado
            </th>
            <th scope="col" className="num">
              Desvio
            </th>
          </tr>
        </thead>
        <tbody>
          {centers.map((center) => (
            <tr key={center.cost_center_id}>
              <th scope="row">{center.cost_center}</th>
              <td className="num">{formatCurrency(center.projected_total)}</td>
              <td className="num">{center.budget_total !== null ? formatCurrency(center.budget_total) : "sem orçado"}</td>
              <td className="num">
                {center.projected_variance_percent !== null && (
                  <Deviation value={center.projected_variance_percent} unit="percent" neutral={center.status === "on_track"} />
                )}
                <span className="sr-only"> {PROJECTION_STATUS_LABEL[center.status]}</span>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </TableRegion>
  );
}
