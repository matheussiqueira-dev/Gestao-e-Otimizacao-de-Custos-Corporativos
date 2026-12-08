import { EmptyState, Panel } from "@/components/ui";
import { buildAnomaliesCsv, buildBudgetVarianceCsv, downloadCsv } from "@/features/simulations/csv";
import { explainAnomaly } from "@/features/dashboard/metrics";
import { formatCompactPercent, formatCurrency, formatMonthLabel } from "@/lib/format";
import type { AnomalyDetectionResponse, BudgetVarianceResponse, QuickWinsResponse, WasteRankingResponse } from "@/lib/types";

export function WasteTable({ waste }: { waste: WasteRankingResponse }) {
  return (
    <Panel title="Top desperdícios recentes" subtitle="Itens com maior variação positiva contra período comparável.">
      {waste.items.length > 0 ? (
        <div className="table-shell" role="region" aria-label="Tabela de desperdícios recentes" tabIndex={0}>
          <table>
            <caption className="table-caption">Desperdícios com maior desvio percentual no período.</caption>
            <thead>
              <tr>
                <th scope="col">Centro</th>
                <th scope="col">Categoria</th>
                <th scope="col">Desperdício</th>
                <th scope="col">Variação</th>
              </tr>
            </thead>
            <tbody>
              {waste.items.map((item) => (
                <tr key={`${item.cost_center}-${item.category}`}>
                  <td>{item.cost_center}</td>
                  <td>{item.category}</td>
                  <td>{formatCurrency(item.estimated_waste)}</td>
                  <td>
                    <span className={`badge ${item.variation_percent >= 0 ? "badge-danger" : "badge-positive"}`}>
                      {formatCompactPercent(item.variation_percent)}
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <EmptyState title="Sem desperdícios detectados">Nenhuma combinação centro/categoria cresceu contra o período anterior.</EmptyState>
      )}
    </Panel>
  );
}

type BudgetVarianceTableProps = {
  budget: BudgetVarianceResponse;
  /** Budgets exist per cost center only; project/category filters do not narrow this table. */
  dimensionFiltered: boolean;
  explainingCenterId: number | null;
  onExplain: (costCenterId: number, costCenter: string) => void;
};

export function BudgetVarianceTable({ budget, dimensionFiltered, explainingCenterId, onExplain }: BudgetVarianceTableProps) {
  return (
    <Panel
      title="Orçado vs realizado"
      subtitle="Centros com maior desvio financeiro no período filtrado."
      actions={
        budget.items.length > 0 && (
          <button
            className="button"
            type="button"
            onClick={() => downloadCsv(`variacao-orcamentaria-${budget.period_start}-${budget.period_end}.csv`, buildBudgetVarianceCsv(budget))}
          >
            Exportar CSV
          </button>
        )
      }
    >
      {dimensionFiltered && (
        <p className="method-note">O orçamento é definido por centro de custo: filtros de projeto e categoria não se aplicam a esta tabela.</p>
      )}
      {budget.items.length > 0 ? (
        <div className="table-shell" role="region" aria-label="Tabela de variação orçamentária" tabIndex={0}>
          <table>
            <caption className="table-caption">Desvio entre custo realizado e orçamento planejado por centro.</caption>
            <thead>
              <tr>
                <th scope="col">Centro</th>
                <th scope="col">Orçado</th>
                <th scope="col">Realizado</th>
                <th scope="col">Variação</th>
                <th scope="col">Status</th>
                <th scope="col">
                  <span className="sr-only">Ações</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {budget.items.map((item) => (
                <tr key={item.cost_center_id}>
                  <td>{item.cost_center}</td>
                  <td>{formatCurrency(item.planned_amount)}</td>
                  <td>{formatCurrency(item.actual_amount)}</td>
                  <td>{formatCurrency(item.variance_amount)}</td>
                  <td>
                    <span className={`badge ${item.status === "under_budget" ? "badge-positive" : "badge-danger"}`}>
                      {item.status === "under_budget" ? "Abaixo" : "Acima"} ({formatCompactPercent(item.variance_percent)})
                    </span>
                  </td>
                  <td>
                    <button
                      type="button"
                      className="button"
                      aria-expanded={explainingCenterId === item.cost_center_id}
                      aria-controls="explicacao-desvio"
                      onClick={() => onExplain(item.cost_center_id, item.cost_center)}
                    >
                      Explicar desvio
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <EmptyState title="Sem desvios relevantes">Nenhum centro apresentou desvio relevante para os filtros aplicados.</EmptyState>
      )}
    </Panel>
  );
}

export function AnomaliesTable({ anomalies }: { anomalies: AnomalyDetectionResponse }) {
  return (
    <Panel
      title="Anomalias de custo"
      subtitle="Eventos com z-score acima do limiar estatístico monitorado."
      actions={
        anomalies.items.length > 0 && (
          <button
            className="button"
            type="button"
            onClick={() => downloadCsv(`anomalias-${anomalies.period_start}-${anomalies.period_end}.csv`, buildAnomaliesCsv(anomalies))}
          >
            Exportar CSV
          </button>
        )
      }
    >
      {anomalies.items.length > 0 ? (
        <div className="table-shell" role="region" aria-label="Tabela de anomalias de custo" tabIndex={0}>
          <table>
            <caption className="table-caption">
              Ocorrências com comportamento anômalo frente ao histórico. Esperado é a média dos meses anteriores; z-score é o excesso
              dividido pelo desvio padrão desse histórico.
            </caption>
            <thead>
              <tr>
                <th scope="col">Mês</th>
                <th scope="col">Centro</th>
                <th scope="col">Categoria</th>
                <th scope="col">Valor</th>
                <th scope="col">Esperado</th>
                <th scope="col">Excesso</th>
                <th scope="col">Z-score</th>
              </tr>
            </thead>
            <tbody>
              {anomalies.items.map((item) => {
                const explanation = explainAnomaly(item);
                return (
                  <tr key={`${item.month}-${item.cost_center}-${item.category}`}>
                    <td>{formatMonthLabel(item.month)}</td>
                    <td>{item.cost_center}</td>
                    <td>{item.category}</td>
                    <td>{formatCurrency(item.amount)}</td>
                    <td>{formatCurrency(explanation.expected)}</td>
                    <td>
                      {formatCurrency(explanation.excess)}
                      {explanation.excessPercent !== null ? ` (+${formatCompactPercent(explanation.excessPercent)})` : null}
                    </td>
                    <td>{item.z_score.toFixed(2)}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      ) : (
        <EmptyState title="Sem anomalias relevantes">Nenhuma anomalia relevante foi detectada para os filtros aplicados.</EmptyState>
      )}
    </Panel>
  );
}

export function QuickWinsList({ quickWins }: { quickWins: QuickWinsResponse }) {
  return (
    <Panel title="Quick wins recomendados" subtitle="Priorize combinações centro/categoria com maior score de oportunidade.">
      {quickWins.items.length > 0 ? (
        <ul className="grid plain-list">
          {quickWins.items.map((item) => (
            <li key={`${item.cost_center}-${item.category}`} className="cut-item">
              <div className="cut-item-head">
                <strong>
                  {item.cost_center} / {item.category}
                </strong>
                <span className="badge badge-positive">Score {item.opportunity_score.toFixed(1)}</span>
              </div>
              <div
                className="progress"
                role="progressbar"
                aria-label="Score de oportunidade"
                aria-valuemin={0}
                aria-valuemax={100}
                aria-valuenow={Math.round(Math.min(100, item.opportunity_score))}
              >
                <span style={{ width: `${Math.min(100, item.opportunity_score)}%` }} />
              </div>
              <p className="helper-text">
                Potencial estimado: <strong>{formatCurrency(item.estimated_savings)}</strong> com redução alvo de{" "}
                {quickWins.target_reduction_percent.toFixed(0)}%.
              </p>
            </li>
          ))}
        </ul>
      ) : (
        <EmptyState title="Sem quick wins acima do limiar">Não foram encontradas oportunidades acima do mínimo configurado.</EmptyState>
      )}
    </Panel>
  );
}
