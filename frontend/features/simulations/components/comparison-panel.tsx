import { EmptyState, Notice, Panel, Pill } from "@/components/ui";
import { formatCompactPercent, formatCurrency } from "@/lib/format";
import type { SimulationComparisonResponse } from "@/lib/types";

type ComparisonPanelProps = {
  includeCurrent: boolean;
  onIncludeCurrentChange: (value: boolean) => void;
  onCompare: () => void;
  loading: boolean;
  error: string | null;
  result: SimulationComparisonResponse | null;
};

export function ComparisonPanel({ includeCurrent, onIncludeCurrentChange, onCompare, loading, error, result }: ComparisonPanelProps) {
  return (
    <Panel title="Comparação de cenários" subtitle="Compare estratégias para escolher o plano com maior retorno.">
      <div className="inline-actions">
        <label className="checkbox-line" htmlFor="include-current-scenario">
          <input
            id="include-current-scenario"
            type="checkbox"
            checked={includeCurrent}
            onChange={(event) => onIncludeCurrentChange(event.target.checked)}
          />
          Incluir cenário atual
        </label>
        <button className="button button-primary" type="button" onClick={onCompare} disabled={loading} aria-busy={loading}>
          {loading ? "Comparando..." : "Comparar cenários"}
        </button>
      </div>
      {error && <Notice kind="error">{error}</Notice>}
      {result ? (
        <div className="table-shell" role="region" aria-label="Tabela comparativa de cenários" tabIndex={0}>
          <table>
            <caption className="table-caption">Ranking de cenários por economia estimada.</caption>
            <thead>
              <tr>
                <th scope="col">Ranking</th>
                <th scope="col">Cenário</th>
                <th scope="col">Baseline</th>
                <th scope="col">Projetado</th>
                <th scope="col">Economia</th>
                <th scope="col">Impacto</th>
              </tr>
            </thead>
            <tbody>
              {result.items.map((item) => (
                <tr key={item.scenario_name}>
                  <td>{item.rank}</td>
                  <td>
                    {item.scenario_name}{" "}
                    {result.best_scenario === item.scenario_name ? <Pill tone="positive">Melhor cenário</Pill> : null}
                  </td>
                  <td>{formatCurrency(item.baseline_total)}</td>
                  <td>{formatCurrency(item.projected_total)}</td>
                  <td>{formatCurrency(item.estimated_savings)}</td>
                  <td>{formatCompactPercent(item.impact_percent)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <EmptyState title="Sem comparação executada">
          Selecione cenários salvos e execute a comparação para obter o ranking de impacto.
        </EmptyState>
      )}
    </Panel>
  );
}
