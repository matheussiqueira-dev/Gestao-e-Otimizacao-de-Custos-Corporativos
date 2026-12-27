import { EmptyState, Notice, TableRegion } from "@/components/ui";
import { formatCompactPercent, formatCurrency, formatPeriod } from "@/lib/format";
import type { SavedScenario } from "@/lib/scenario-storage";
import type { SimulationComparisonResponse } from "@/lib/types";

type SavedScenariosProps = {
  scenarios: SavedScenario[];
  selectedIds: string[];
  onToggleSelection: (id: string) => void;
  onLoad: (scenario: SavedScenario) => void;
  onRemove: (id: string) => void;
};

export function SavedScenarios({ scenarios, selectedIds, onToggleSelection, onLoad, onRemove }: SavedScenariosProps) {
  if (scenarios.length === 0) {
    return <EmptyState title="Nenhum cenário salvo">Monte os cortes acima, dê um nome ao cenário e clique em Salvar cenário.</EmptyState>;
  }
  return (
    <TableRegion label="Cenários salvos">
      <table>
        <thead>
          <tr>
            <th scope="col">Comparar</th>
            <th scope="col">Cenário</th>
            <th scope="col">Período em que foi salvo</th>
            <th scope="col" className="num">
              Cortes
            </th>
            <th scope="col">
              <span className="sr-only">Ações</span>
            </th>
          </tr>
        </thead>
        <tbody>
          {scenarios.map((scenario) => (
            <tr key={scenario.id}>
              <td>
                <label className="check">
                  <input type="checkbox" checked={selectedIds.includes(scenario.id)} onChange={() => onToggleSelection(scenario.id)} />
                  <span className="sr-only">Comparar {scenario.name}</span>
                </label>
              </td>
              <th scope="row">{scenario.name}</th>
              <td>{formatPeriod(scenario.startDate, scenario.endDate)}</td>
              <td className="num">{scenario.centerCuts.length + scenario.categoryCuts.length}</td>
              <td className="action">
                <div className="actions" style={{ flexWrap: "nowrap", justifyContent: "flex-end" }}>
                  <button type="button" className="button-link" aria-label={`Carregar ${scenario.name}`} onClick={() => onLoad(scenario)}>
                    Carregar
                  </button>
                  <button type="button" className="button-link" aria-label={`Excluir cenário ${scenario.name}`} onClick={() => onRemove(scenario.id)}>
                    Excluir
                  </button>
                </div>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </TableRegion>
  );
}

type ComparisonProps = {
  includeCurrent: boolean;
  onIncludeCurrentChange: (value: boolean) => void;
  onCompare: () => void;
  loading: boolean;
  error: string | null;
  result: SimulationComparisonResponse | null;
  stale: boolean;
};

export function Comparison({ includeCurrent, onIncludeCurrentChange, onCompare, loading, error, result, stale }: ComparisonProps) {
  return (
    <>
      <div className="actions" style={{ marginBottom: 12 }}>
        <button type="button" className="button button-primary" onClick={onCompare} disabled={loading} aria-busy={loading}>
          {loading ? "Comparando" : "Comparar cenários"}
        </button>
        <label className="check">
          <input type="checkbox" checked={includeCurrent} onChange={(event) => onIncludeCurrentChange(event.target.checked)} />
          Incluir o cenário em edição
        </label>
      </div>
      {error && <Notice kind="error">{error}</Notice>}
      {stale && <Notice kind="warning">A seleção ou o período mudou depois desta comparação. Compare de novo para atualizar.</Notice>}
      {result && (
        <>
          <TableRegion label="Tabela comparativa de cenários">
            <table>
              <thead>
                <tr>
                  <th scope="col" className="num">
                    Posição
                  </th>
                  <th scope="col">Cenário</th>
                  <th scope="col" className="num">
                    Custo atual
                  </th>
                  <th scope="col" className="num">
                    Custo projetado
                  </th>
                  <th scope="col" className="num">
                    Economia
                  </th>
                  <th scope="col" className="num">
                    Economia %
                  </th>
                </tr>
              </thead>
              <tbody>
                {result.items.map((item) => (
                  <tr key={item.scenario_name}>
                    <td className="num">{item.rank}</td>
                    <th scope="row">{item.scenario_name === result.best_scenario ? <strong>{item.scenario_name}</strong> : item.scenario_name}</th>
                    <td className="num">{formatCurrency(item.baseline_total)}</td>
                    <td className="num">{formatCurrency(item.projected_total)}</td>
                    <td className="num">{formatCurrency(item.estimated_savings)}</td>
                    <td className="num">{formatCompactPercent(item.impact_percent)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </TableRegion>
          <p className="note">
            Todos os cenários foram aplicados ao custo de {formatPeriod(result.period_start, result.period_end)}, da maior para a menor economia.
          </p>
        </>
      )}
    </>
  );
}
