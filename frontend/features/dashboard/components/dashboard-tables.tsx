import { Deviation, EmptyState, TableRegion } from "@/components/ui";
import { formatCurrency, formatDecimal, formatMonthLabel, formatSignedPercent } from "@/lib/format";
import type { AnomalyDetectionResponse, QuickWinsResponse, WasteRankingResponse } from "@/lib/types";

import { explainAnomaly } from "../metrics";

export function GrowthTable({ waste }: { waste: WasteRankingResponse }) {
  if (waste.items.length === 0) {
    return <EmptyState title="Nenhum gasto cresceu">Nenhuma combinação de centro e categoria gastou mais do que no período anterior.</EmptyState>;
  }
  return (
    <TableRegion label="Tabela de crescimento de gastos">
      <table>
        <thead>
          <tr>
            <th scope="col">Centro</th>
            <th scope="col">Categoria</th>
            <th scope="col" className="num">
              Aumento
            </th>
            <th scope="col" className="num">
              Aumento %
            </th>
          </tr>
        </thead>
        <tbody>
          {waste.items.map((item) => (
            <tr key={`${item.cost_center}-${item.category}`}>
              <td>{item.cost_center}</td>
              <td>{item.category}</td>
              <td className="num">
                <Deviation value={item.estimated_waste} />
              </td>
              <td className="num">{item.previous_period_total > 0 ? formatSignedPercent(item.variation_percent) : "gasto novo"}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </TableRegion>
  );
}

export function AnomaliesTable({ anomalies }: { anomalies: AnomalyDetectionResponse }) {
  if (anomalies.items.length === 0) {
    return <EmptyState title="Nenhum valor fora do padrão">Todos os meses ficaram perto da média dos quatro meses anteriores.</EmptyState>;
  }
  return (
    <TableRegion label="Tabela de anomalias de custo">
      <table>
        <thead>
          <tr>
            <th scope="col">Mês</th>
            <th scope="col">Centro</th>
            <th scope="col">Categoria</th>
            <th scope="col" className="num">
              Realizado
            </th>
            <th scope="col" className="num">
              Esperado
            </th>
            <th scope="col" className="num">
              Excesso
            </th>
            <th scope="col" className="num">
              Excesso %
            </th>
            <th scope="col" className="num">
              Desvios padrão
            </th>
          </tr>
        </thead>
        <tbody>
          {anomalies.items.map((item) => {
            const { expected, excess, excessPercent } = explainAnomaly(item);
            return (
              <tr key={`${item.month}-${item.cost_center}-${item.category}`}>
                <td>{formatMonthLabel(item.month)}</td>
                <td>{item.cost_center}</td>
                <td>{item.category}</td>
                <td className="num">{formatCurrency(item.amount)}</td>
                <td className="num">{formatCurrency(expected)}</td>
                <td className="num">
                  <Deviation value={excess} />
                </td>
                <td className="num">{excessPercent !== null ? formatSignedPercent(excessPercent) : ""}</td>
                <td className="num">{formatDecimal(item.z_score)}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </TableRegion>
  );
}

export function QuickWinsTable({ quickWins, limit }: { quickWins: QuickWinsResponse; limit?: number }) {
  const items = quickWins.items.slice(0, limit);
  if (items.length === 0) {
    return (
      <EmptyState title="Nenhuma oportunidade acima do mínimo">
        Nenhuma combinação de centro e categoria gastou {formatCurrency(quickWins.minimum_total)} ou mais no período.
      </EmptyState>
    );
  }
  return (
    <TableRegion label="Tabela de oportunidades de corte">
      <table>
        <thead>
          <tr>
            <th scope="col">Centro</th>
            <th scope="col">Categoria</th>
            <th scope="col" className="num">
              Média por mês
            </th>
            <th scope="col" className="num">
              Último mês × média
            </th>
            <th scope="col" className="num">
              Economia
            </th>
            <th scope="col" className="num">
              Prioridade
            </th>
          </tr>
        </thead>
        <tbody>
          {items.map((item) => (
            <tr key={`${item.cost_center}-${item.category}`}>
              <td>{item.cost_center}</td>
              <td>{item.category}</td>
              <td className="num">{formatCurrency(item.monthly_average)}</td>
              <td className="num">{formatSignedPercent(item.trend_percent)}</td>
              <td className="num">
                <strong>{formatCurrency(item.estimated_savings)}</strong>
              </td>
              <td className="num">{formatDecimal(item.opportunity_score)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </TableRegion>
  );
}
