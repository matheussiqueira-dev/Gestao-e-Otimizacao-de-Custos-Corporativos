"use client";

import dynamic from "next/dynamic";
import { useMemo, useState } from "react";

import { Block, Notice, PageHeader, Section } from "@/components/ui";
import { compareSimulations, runSimulation } from "@/lib/api";
import { type DateWindow, getCurrentMonthWindow, isDateWindowValid, resolveReferenceDate } from "@/lib/date";
import { formatPeriod } from "@/lib/format";
import { useDimensions, useLatestDataDate } from "@/lib/reference-data";
import { type SavedScenario, SCENARIO_NAME_MAX_LENGTH, SCENARIO_NAME_MIN_LENGTH } from "@/lib/scenario-storage";
import type { SimulationComparisonResponse, SimulationResponse } from "@/lib/types";

import { Comparison, SavedScenarios } from "./components/comparison-panel";
import { CutEditor } from "./components/cut-editor";
import { GoalSeekPanel } from "./components/goal-seek-panel";
import {
  buildComparisonScenarios,
  buildTemplateCuts,
  hasEffectiveCuts,
  MAX_COMPARED_SCENARIOS,
  type ScenarioCuts,
  simulationInputsKey,
  type TemplateMode
} from "./scenario-logic";
import { useScenarioLibrary } from "./use-scenario-library";

const SimulationResult = dynamic(() => import("./components/simulation-result").then((module) => module.SimulationResult));

const INVALID_WINDOW_MESSAGE = "A data inicial precisa ser menor ou igual à data final.";
const NO_CUTS_MESSAGE = "Defina pelo menos um corte maior que zero para executar a simulação.";
const EMPTY_CUTS: ScenarioCuts = { centerCuts: [], categoryCuts: [] };

type SimulationsViewProps = {
  /** Period and savings target brought from the dashboard link. */
  initialWindow: DateWindow | null;
  initialTarget: number | null;
  initialCenterId: number | "";
};

export function SimulationsView({ initialWindow, initialTarget, initialCenterId }: SimulationsViewProps) {
  const { dimensions, loading: dimensionsLoading, error: dimensionsError } = useDimensions();
  const { latestDate } = useLatestDataDate();
  const library = useScenarioLibrary();

  // Until the user edits the dates, the window follows the latest month with data.
  const [windowOverride, setWindowOverride] = useState<DateWindow | null>(initialWindow);
  const dateWindow = useMemo(() => windowOverride ?? getCurrentMonthWindow(resolveReferenceDate(latestDate)), [latestDate, windowOverride]);
  const windowValid = isDateWindowValid(dateWindow);

  const [cuts, setCuts] = useState<ScenarioCuts>(EMPTY_CUTS);
  const [scenarioName, setScenarioName] = useState("");

  const [result, setResult] = useState<{ key: string; period: string; response: SimulationResponse } | null>(null);
  const [running, setRunning] = useState(false);
  const [runError, setRunError] = useState<string | null>(null);

  const [includeCurrent, setIncludeCurrent] = useState(true);
  const [comparison, setComparison] = useState<{ key: string; response: SimulationComparisonResponse } | null>(null);
  const [comparing, setComparing] = useState(false);
  const [comparisonError, setComparisonError] = useState<string | null>(null);

  const hasCuts = hasEffectiveCuts(cuts);
  const inputsKey = simulationInputsKey(dateWindow, cuts);
  const compared = buildComparisonScenarios({
    saved: library.scenarios,
    selectedIds: library.selectedIds,
    current: includeCurrent && hasCuts ? { name: scenarioName, ...cuts } : null
  });
  const comparisonKey = JSON.stringify([dateWindow, compared]);

  const applyTemplate = (mode: TemplateMode) => setCuts(buildTemplateCuts(mode, dimensions.centers, dimensions.categories));

  const clearScenario = () => {
    setCuts(EMPTY_CUTS);
    setResult(null);
    setRunError(null);
  };

  const loadSavedScenario = (scenario: SavedScenario) => {
    setScenarioName(scenario.name);
    setWindowOverride({ startDate: scenario.startDate, endDate: scenario.endDate });
    setCuts({ centerCuts: scenario.centerCuts, categoryCuts: scenario.categoryCuts });
    library.notify(`Cenário "${scenario.name}" carregado, com o período em que foi salvo.`);
  };

  const executeSimulation = async () => {
    if (!windowValid || !hasCuts) {
      setRunError(windowValid ? NO_CUTS_MESSAGE : INVALID_WINDOW_MESSAGE);
      return;
    }
    setRunning(true);
    setRunError(null);
    const context = { key: inputsKey, period: formatPeriod(dateWindow.startDate, dateWindow.endDate) };
    try {
      const response = await runSimulation({ ...dateWindow, ...cuts });
      setResult({ ...context, response });
    } catch (error) {
      setRunError(error instanceof Error ? error.message : "Falha ao executar a simulação.");
    } finally {
      setRunning(false);
    }
  };

  const executeComparison = async () => {
    if (!windowValid) {
      setComparisonError(INVALID_WINDOW_MESSAGE);
      return;
    }
    if (compared.length < 2) {
      setComparisonError("Marque pelo menos dois cenários, contando o que está em edição.");
      return;
    }
    if (compared.length > MAX_COMPARED_SCENARIOS) {
      setComparisonError(`Compare até ${MAX_COMPARED_SCENARIOS} cenários por vez. Há ${compared.length} marcados.`);
      return;
    }
    setComparing(true);
    setComparisonError(null);
    const key = comparisonKey;
    try {
      setComparison({ key, response: await compareSimulations({ ...dateWindow, scenarios: compared }) });
    } catch (error) {
      setComparisonError(error instanceof Error ? error.message : "Falha ao comparar os cenários.");
    } finally {
      setComparing(false);
    }
  };

  return (
    <>
      <PageHeader
        title="Simulações de corte"
        description="Parta de uma meta de economia ou monte os cortes à mão. Tudo é calculado sobre o custo realizado no período abaixo."
      />

      <div className="filter-bar form-row" role="group" aria-label="Período da simulação">
        <div className="field narrow">
          <label htmlFor="simulation-start-date">Data inicial</label>
          <input
            id="simulation-start-date"
            type="date"
            value={dateWindow.startDate}
            onChange={(event) => setWindowOverride({ ...dateWindow, startDate: event.target.value })}
          />
        </div>
        <div className="field narrow">
          <label htmlFor="simulation-end-date">Data final</label>
          <input
            id="simulation-end-date"
            type="date"
            value={dateWindow.endDate}
            onChange={(event) => setWindowOverride({ ...dateWindow, endDate: event.target.value })}
          />
        </div>
      </div>
      {!windowValid && <Notice kind="error">{INVALID_WINDOW_MESSAGE}</Notice>}
      {dimensionsError && <Notice kind="error">{dimensionsError}</Notice>}

      <Section id="meta-simulacao" title="Quanto é preciso economizar" lead="Informe a meta e o limite por item. O plano diz de onde cortar.">
        <GoalSeekPanel
          dateWindow={dateWindow}
          windowValid={windowValid}
          centers={dimensions.centers}
          categories={dimensions.categories}
          initialCenterId={initialCenterId}
          initialTarget={initialTarget}
          onApply={(centerCuts) => {
            setCuts({ centerCuts, categoryCuts: [] });
            setScenarioName((current) => current || "Plano da meta de economia");
          }}
        />
      </Section>

      <Section
        id="cortes-simulacao"
        title="Cortes do cenário"
        lead="Corte um percentual, um valor fixo ou os dois. Um modelo pronto serve de ponto de partida."
        actions={
          <>
            <button type="button" className="button" onClick={() => applyTemplate("conservative")} disabled={dimensionsLoading}>
              Modelo conservador
            </button>
            <button type="button" className="button" onClick={() => applyTemplate("aggressive")} disabled={dimensionsLoading}>
              Modelo agressivo
            </button>
            <button type="button" className="button" onClick={clearScenario}>
              Limpar cortes
            </button>
          </>
        }
      >
        <div className="split even">
          <Block title="Por centro de custo">
            <CutEditor
              cuts={cuts.centerCuts}
              items={dimensions.centers}
              getId={(cut) => cut.cost_center_id}
              create={(id) => ({ cost_center_id: id, percent_cut: 0, absolute_cut: 0 })}
              onChange={(centerCuts) => setCuts((current) => ({ ...current, centerCuts }))}
              idPrefix="center"
              addLabel="Centro a cortar"
              addButton="Adicionar centro"
              empty="Nenhum corte por centro."
            />
          </Block>
          <Block title="Por categoria">
            <CutEditor
              cuts={cuts.categoryCuts}
              items={dimensions.categories}
              getId={(cut) => cut.category_id}
              create={(id) => ({ category_id: id, percent_cut: 0, absolute_cut: 0 })}
              onChange={(categoryCuts) => setCuts((current) => ({ ...current, categoryCuts }))}
              idPrefix="category"
              addLabel="Categoria a cortar"
              addButton="Adicionar categoria"
              empty="Nenhum corte por categoria."
            />
          </Block>
        </div>

        <div className="filter-bar form-row">
          <button type="button" className="button button-primary" onClick={executeSimulation} disabled={running} aria-busy={running}>
            {running ? "Calculando" : "Executar simulação"}
          </button>
          <div className="field">
            <label htmlFor="scenario-name">Nome do cenário</label>
            <input
              id="scenario-name"
              type="text"
              placeholder="Ex.: Corte em Operações"
              minLength={SCENARIO_NAME_MIN_LENGTH}
              maxLength={SCENARIO_NAME_MAX_LENGTH}
              value={scenarioName}
              onChange={(event) => setScenarioName(event.target.value)}
            />
          </div>
          <button type="button" className="button" onClick={() => library.save({ name: scenarioName, ...dateWindow, ...cuts })}>
            Salvar cenário
          </button>
          <p role="status" style={{ flexBasis: "100%" }}>
            {library.feedback}
          </p>
        </div>
        {runError && <Notice kind="error">{runError}</Notice>}
        {result && <SimulationResult result={result.response} period={result.period} stale={result.key !== inputsKey} />}
      </Section>

      <Section id="comparacao-simulacao" title="Comparar cenários" lead="Os cenários ficam salvos só neste navegador. Marque os que quer comparar no mesmo período.">
        <Block title="Cenários salvos">
          <SavedScenarios
            scenarios={library.scenarios}
            selectedIds={library.selectedIds}
            onToggleSelection={library.toggleSelection}
            onLoad={loadSavedScenario}
            onRemove={library.remove}
          />
        </Block>
        <Block title="Comparação">
          <Comparison
            includeCurrent={includeCurrent}
            onIncludeCurrentChange={setIncludeCurrent}
            onCompare={executeComparison}
            loading={comparing}
            error={comparisonError}
            result={comparison?.response ?? null}
            stale={comparison !== null && comparison.key !== comparisonKey}
          />
        </Block>
      </Section>
    </>
  );
}
