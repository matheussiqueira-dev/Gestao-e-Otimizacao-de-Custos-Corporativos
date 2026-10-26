"use client";

import { useMemo, useState } from "react";

import { FlowSteps, HeroSection, Notice, Panel, Pill, SectionTabs } from "@/components/ui";
import { compareSimulations, runSimulation } from "@/lib/api";
import { type DateWindow, getCurrentMonthWindow, isDateWindowValid, resolveReferenceDate } from "@/lib/date";
import { useDimensions, useLatestDataDate } from "@/lib/reference-data";
import { type SavedScenario, SCENARIO_NAME_MAX_LENGTH, SCENARIO_NAME_MIN_LENGTH } from "@/lib/scenario-storage";
import type { SimulationComparisonResponse, SimulationResponse } from "@/lib/types";

import { ComparisonPanel } from "./components/comparison-panel";
import { CutEditor } from "./components/cut-editor";
import { GoalSeekPanel } from "./components/goal-seek-panel";
import { ScenarioLibraryPanel } from "./components/scenario-library-panel";
import { SimulationResult } from "./components/simulation-result";
import { buildSimulationCsv, downloadCsv } from "./csv";
import {
  buildComparisonScenarios,
  buildTemplateCuts,
  hasEffectiveCuts,
  type ScenarioCuts,
  simulationInputsKey,
  type TemplateMode
} from "./scenario-logic";
import { useScenarioLibrary } from "./use-scenario-library";

const INVALID_WINDOW_MESSAGE = "A data inicial precisa ser menor ou igual à data final.";
const NO_CUTS_MESSAGE = "Defina pelo menos um corte maior que zero para executar a simulação.";
const EMPTY_CUTS: ScenarioCuts = { centerCuts: [], categoryCuts: [] };

const SECTION_LINKS = [
  { href: "#parametros-simulacao", label: "Parâmetros" },
  { href: "#meta-simulacao", label: "Meta" },
  { href: "#cortes-simulacao", label: "Cortes" },
  { href: "#biblioteca-simulacao", label: "Biblioteca" },
  { href: "#comparacao-simulacao", label: "Comparação" },
  { href: "#resultado-simulacao", label: "Resultado" }
];

type FlowStatus = "done" | "current" | "upcoming";

export function SimulationsView() {
  const { dimensions, loading: dimensionsLoading, error: dimensionsError } = useDimensions();
  const { latestDate } = useLatestDataDate();
  const library = useScenarioLibrary();

  // Until the user edits the dates, the window follows the latest month with data.
  const [windowOverride, setWindowOverride] = useState<DateWindow | null>(null);
  const dateWindow = useMemo(
    () => windowOverride ?? getCurrentMonthWindow(resolveReferenceDate(latestDate)),
    [latestDate, windowOverride]
  );

  const [cuts, setCuts] = useState<ScenarioCuts>(EMPTY_CUTS);
  const [pickedCenterId, setPickedCenterId] = useState<number | "">("");
  const [pickedCategoryId, setPickedCategoryId] = useState<number | "">("");
  const [scenarioName, setScenarioName] = useState("");

  const [result, setResult] = useState<{ key: string; response: SimulationResponse } | null>(null);
  const [running, setRunning] = useState(false);
  const [runError, setRunError] = useState<string | null>(null);

  const [includeCurrent, setIncludeCurrent] = useState(true);
  const [comparison, setComparison] = useState<SimulationComparisonResponse | null>(null);
  const [comparing, setComparing] = useState(false);
  const [comparisonError, setComparisonError] = useState<string | null>(null);

  const centerToAdd = pickedCenterId || dimensions.centers[0]?.id || "";
  const categoryToAdd = pickedCategoryId || dimensions.categories[0]?.id || "";
  const hasCuts = hasEffectiveCuts(cuts);
  const inputsKey = simulationInputsKey(dateWindow, cuts);
  const resultIsStale = result !== null && result.key !== inputsKey;

  const nameOf = (items: { id: number; name: string }[], fallback: string) => (id: number) =>
    items.find((item) => item.id === id)?.name ?? fallback;

  const addCenterCut = () => {
    if (!centerToAdd || cuts.centerCuts.some((cut) => cut.cost_center_id === centerToAdd)) {
      return;
    }
    setCuts((current) => ({
      ...current,
      centerCuts: [...current.centerCuts, { cost_center_id: centerToAdd, percent_cut: 0, absolute_cut: 0 }]
    }));
  };

  const addCategoryCut = () => {
    if (!categoryToAdd || cuts.categoryCuts.some((cut) => cut.category_id === categoryToAdd)) {
      return;
    }
    setCuts((current) => ({
      ...current,
      categoryCuts: [...current.categoryCuts, { category_id: categoryToAdd, percent_cut: 0, absolute_cut: 0 }]
    }));
  };

  const applyTemplate = (mode: TemplateMode) => {
    if (dimensions.centers.length > 0 && dimensions.categories.length > 0) {
      setCuts(buildTemplateCuts(mode, dimensions.centers, dimensions.categories));
    }
  };

  const clearScenario = () => {
    setCuts(EMPTY_CUTS);
    setResult(null);
  };

  const loadSavedScenario = (scenario: SavedScenario) => {
    setScenarioName(scenario.name);
    setWindowOverride({ startDate: scenario.startDate, endDate: scenario.endDate });
    setCuts({ centerCuts: scenario.centerCuts, categoryCuts: scenario.categoryCuts });
    library.notify(`Cenário "${scenario.name}" carregado.`);
  };

  const executeSimulation = async () => {
    if (!isDateWindowValid(dateWindow)) {
      setRunError(INVALID_WINDOW_MESSAGE);
      return;
    }
    if (!hasCuts) {
      setRunError(NO_CUTS_MESSAGE);
      return;
    }
    setRunning(true);
    setRunError(null);
    const key = inputsKey;
    try {
      const response = await runSimulation({ ...dateWindow, ...cuts });
      setResult({ key, response });
    } catch (error) {
      setRunError(error instanceof Error ? error.message : "Falha ao executar simulação.");
    } finally {
      setRunning(false);
    }
  };

  const executeComparison = async () => {
    const scenarios = buildComparisonScenarios({
      saved: library.scenarios,
      selectedIds: library.selectedIds,
      current: includeCurrent && hasCuts ? { name: scenarioName, ...cuts } : null
    });
    if (scenarios.length < 2) {
      setComparisonError("Selecione pelo menos dois cenários para comparar.");
      return;
    }
    if (!isDateWindowValid(dateWindow)) {
      setComparisonError(INVALID_WINDOW_MESSAGE);
      return;
    }
    setComparing(true);
    setComparisonError(null);
    try {
      setComparison(await compareSimulations({ ...dateWindow, scenarios }));
    } catch (error) {
      setComparisonError(error instanceof Error ? error.message : "Falha ao comparar cenários.");
    } finally {
      setComparing(false);
    }
  };

  const flowSteps: Array<{ title: string; description: string; status: FlowStatus }> = [
    { title: "Configurar cortes", description: "Defina escopo, datas e alavancas de redução.", status: hasCuts ? "done" : "current" },
    {
      title: "Executar simulação",
      description: "Calcule impacto e baseline do cenário.",
      status: result && !resultIsStale ? "done" : hasCuts ? "current" : "upcoming"
    },
    {
      title: "Comparar cenários",
      description: "Selecione opções e ranqueie estratégias.",
      status: comparison ? "done" : library.selectedIds.length > 0 ? "current" : "upcoming"
    },
    { title: "Publicar plano", description: "Exporte evidências e priorize execução.", status: result ? "current" : "upcoming" }
  ];

  return (
    <>
      <HeroSection
        eyebrow="Simulação estratégica"
        title="Planeje, simule e salve estratégias de redução de custos"
        description="Defina cortes percentuais e absolutos por centro/categoria, rode o cenário e transforme resultados em plano executável."
        actions={
          <>
            <button type="button" className="button" onClick={() => applyTemplate("conservative")} disabled={dimensionsLoading}>
              Aplicar template conservador
            </button>
            <button type="button" className="button button-secondary" onClick={() => applyTemplate("aggressive")} disabled={dimensionsLoading}>
              Aplicar template agressivo
            </button>
            <button type="button" className="button button-danger" onClick={clearScenario}>
              Limpar cenário
            </button>
          </>
        }
        aside={
          <div className="hero-score">
            <p className="hero-score-label">Status do cenário</p>
            <div className="hero-score-grid">
              <div>
                <strong>{cuts.centerCuts.length}</strong>
                <span>centros configurados</span>
              </div>
              <div>
                <strong>{cuts.categoryCuts.length}</strong>
                <span>categorias configuradas</span>
              </div>
              <div>
                <strong>{library.scenarios.length}</strong>
                <span>cenários salvos</span>
              </div>
            </div>
          </div>
        }
      />

      <FlowSteps steps={flowSteps} ariaLabel="Fluxo de construção e análise de cenários" />
      <SectionTabs ariaLabel="Atalhos de seções de simulação" items={SECTION_LINKS} />

      {dimensionsError && <Notice kind="error">{dimensionsError}</Notice>}

      <section id="parametros-simulacao" className="filters-grid" aria-label="Parâmetros de simulação">
        <div className="field">
          <label htmlFor="simulation-start-date">Data inicial</label>
          <input
            id="simulation-start-date"
            type="date"
            value={dateWindow.startDate}
            onChange={(event) => setWindowOverride({ ...dateWindow, startDate: event.target.value })}
          />
        </div>

        <div className="field">
          <label htmlFor="simulation-end-date">Data final</label>
          <input
            id="simulation-end-date"
            type="date"
            value={dateWindow.endDate}
            onChange={(event) => setWindowOverride({ ...dateWindow, endDate: event.target.value })}
          />
        </div>

        <div className="field">
          <label htmlFor="simulation-center">Adicionar corte por centro</label>
          <div className="inline-actions">
            <select
              id="simulation-center"
              value={centerToAdd}
              onChange={(event) => setPickedCenterId(event.target.value ? Number(event.target.value) : "")}
              disabled={dimensionsLoading}
            >
              {dimensions.centers.map((center) => (
                <option key={center.id} value={center.id}>
                  {center.name}
                </option>
              ))}
            </select>
            <button className="button" onClick={addCenterCut} type="button" disabled={dimensionsLoading}>
              + Centro
            </button>
          </div>
        </div>

        <div className="field">
          <label htmlFor="simulation-category">Adicionar corte por categoria</label>
          <div className="inline-actions">
            <select
              id="simulation-category"
              value={categoryToAdd}
              onChange={(event) => setPickedCategoryId(event.target.value ? Number(event.target.value) : "")}
              disabled={dimensionsLoading}
            >
              {dimensions.categories.map((category) => (
                <option key={category.id} value={category.id}>
                  {category.name}
                </option>
              ))}
            </select>
            <button className="button" onClick={addCategoryCut} type="button" disabled={dimensionsLoading}>
              + Categoria
            </button>
          </div>
        </div>

        <div className="field">
          <label htmlFor="scenario-name">Nome do cenário</label>
          <input
            id="scenario-name"
            type="text"
            placeholder="Ex.: Redução operacional Q2"
            minLength={SCENARIO_NAME_MIN_LENGTH}
            maxLength={SCENARIO_NAME_MAX_LENGTH}
            value={scenarioName}
            onChange={(event) => setScenarioName(event.target.value)}
          />
        </div>

        <div className="filters-actions">
          <button
            type="button"
            className="button button-secondary"
            onClick={() => library.save({ name: scenarioName, ...dateWindow, ...cuts })}
          >
            Salvar cenário
          </button>
          <p className="helper-text" role="status" aria-live="polite">
            {library.feedback}
          </p>
        </div>
      </section>

      <section id="meta-simulacao" className="grid">
        <GoalSeekPanel
          dateWindow={dateWindow}
          categories={dimensions.categories}
          onApply={(centerCuts) => {
            setCuts({ centerCuts, categoryCuts: [] });
            setScenarioName((current) => current || "Plano da meta de economia");
          }}
        />
      </section>

      <section id="cortes-simulacao" className="grid panels-grid">
        <Panel title="Cortes por centro de custo" subtitle="Ajustes direcionados para estruturas organizacionais específicas.">
          <CutEditor
            cuts={cuts.centerCuts}
            getId={(cut) => cut.cost_center_id}
            getName={nameOf(dimensions.centers, "Centro")}
            onChange={(centerCuts) => setCuts((current) => ({ ...current, centerCuts }))}
            idPrefix="center"
            labels={{ percent: "Corte percentual", absolute: "Corte absoluto (R$)" }}
            empty={{ title: "Nenhum centro configurado", description: "Adicione pelo menos um centro para simular impacto." }}
          />
        </Panel>

        <Panel title="Cortes por categoria" subtitle="Ajustes para atacar grupos de despesa com maior potencial de redução.">
          <CutEditor
            cuts={cuts.categoryCuts}
            getId={(cut) => cut.category_id}
            getName={nameOf(dimensions.categories, "Categoria")}
            onChange={(categoryCuts) => setCuts((current) => ({ ...current, categoryCuts }))}
            idPrefix="category"
            labels={{ percent: "Redução percentual", absolute: "Redução absoluta (R$)" }}
            empty={{ title: "Nenhuma categoria configurada", description: "Adicione categorias para avaliar frentes de economia." }}
          />
        </Panel>
      </section>

      <section id="biblioteca-simulacao" className="grid panels-grid">
        <ScenarioLibraryPanel
          scenarios={library.scenarios}
          selectedIds={library.selectedIds}
          onToggleSelection={library.toggleSelection}
          onLoad={loadSavedScenario}
          onRemove={library.remove}
        />
      </section>

      <section id="comparacao-simulacao" className="grid panels-grid">
        <ComparisonPanel
          includeCurrent={includeCurrent}
          onIncludeCurrentChange={setIncludeCurrent}
          onCompare={executeComparison}
          loading={comparing}
          error={comparisonError}
          result={comparison}
        />
      </section>

      <div className="inline-actions simulation-actions">
        <button className="button button-primary" type="button" onClick={executeSimulation} disabled={running} aria-busy={running}>
          {running ? "Calculando cenário..." : "Executar simulação"}
        </button>
        {!hasCuts && <p className="helper-text">Defina pelo menos um corte maior que zero para executar.</p>}
        {result && (
          <button className="button" type="button" onClick={() => downloadCsv("simulacao-custos.csv", buildSimulationCsv(result.response))}>
            Exportar resultado (CSV)
          </button>
        )}
        {resultIsStale && <Pill tone="danger">Parâmetros alterados: execute novamente para atualizar o resultado</Pill>}
      </div>

      {runError && <Notice kind="error">{runError}</Notice>}

      {result && <SimulationResult result={result.response} />}
    </>
  );
}
