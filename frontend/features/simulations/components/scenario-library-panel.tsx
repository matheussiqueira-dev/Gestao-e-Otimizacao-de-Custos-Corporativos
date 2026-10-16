import { EmptyState, Panel, Pill } from "@/components/ui";
import type { SavedScenario } from "@/lib/scenario-storage";

type ScenarioLibraryPanelProps = {
  scenarios: SavedScenario[];
  selectedIds: string[];
  onToggleSelection: (id: string) => void;
  onLoad: (scenario: SavedScenario) => void;
  onRemove: (id: string) => void;
};

export function ScenarioLibraryPanel({ scenarios, selectedIds, onToggleSelection, onLoad, onRemove }: ScenarioLibraryPanelProps) {
  return (
    <Panel title="Biblioteca de cenários salvos" subtitle="Reaproveite estratégias anteriores e acelere ciclos de decisão.">
      {scenarios.length === 0 ? (
        <EmptyState title="Nenhum cenário salvo">Salve um cenário para reutilizar rapidamente em próximas simulações.</EmptyState>
      ) : (
        <ul className="saved-scenario-list plain-list">
          {scenarios.map((scenario) => {
            const selected = selectedIds.includes(scenario.id);
            return (
              <li className="saved-scenario-item" key={scenario.id}>
                <div>
                  <h3>{scenario.name}</h3>
                  <p>
                    {scenario.startDate} a {scenario.endDate}
                  </p>
                  <div className="inline-tags">
                    <Pill>{scenario.centerCuts.length} centros</Pill>
                    <Pill>{scenario.categoryCuts.length} categorias</Pill>
                  </div>
                </div>
                <div className="inline-actions">
                  <button className="button" type="button" aria-pressed={selected} onClick={() => onToggleSelection(scenario.id)}>
                    {selected ? "Remover da comparação" : "Selecionar p/ comparação"}
                  </button>
                  <button className="button" type="button" onClick={() => onLoad(scenario)}>
                    Carregar
                  </button>
                  <button
                    className="button button-danger"
                    type="button"
                    aria-label={`Excluir cenário ${scenario.name}`}
                    onClick={() => onRemove(scenario.id)}
                  >
                    Excluir
                  </button>
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </Panel>
  );
}
