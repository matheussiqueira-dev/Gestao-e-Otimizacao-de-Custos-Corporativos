"use client";

import { useEffect, useMemo, useState, useSyncExternalStore } from "react";
import { Bar } from "react-chartjs-2";

import { EmptyState, FlowSteps, HeroSection, KpiCard, Notice, Panel, Pill, SectionTabs } from "@/components/ui";
import { compareSimulations, getCostDateRange, listCategories, listCostCenters, runSimulation } from "@/lib/api";
import { ensureChartsRegistered } from "@/lib/chart";
import { getCurrentMonthWindow, isDateWindowValid, resolveReferenceDate } from "@/lib/date";
import { formatCompactPercent, formatCurrency } from "@/lib/format";
import {
  deleteScenario,
  getServerScenariosSnapshot,
  listSavedScenarios,
  SavedScenario,
  saveScenario,
  SCENARIO_NAME_MAX_LENGTH,
  SCENARIO_NAME_MIN_LENGTH,
  subscribeToScenarios
} from "@/lib/scenario-storage";
import {
  DimensionItem,
  SimulationComparisonResponse,
  SimulationCutCategory,
  SimulationCutCenter,
  SimulationResponse
} from "@/lib/types";

ensureChartsRegistered();

type CenterCutEditorProps = {
  centers: DimensionItem[];
  cuts: SimulationCutCenter[];
  onChange: (next: SimulationCutCenter[]) => void;
};

type CategoryCutEditorProps = {
  categories: DimensionItem[];
  cuts: SimulationCutCategory[];
  onChange: (next: SimulationCutCategory[]) => void;
};

function CenterCutEditor({ centers, cuts, onChange }: CenterCutEditorProps) {
  return cuts.length === 0 ? (
    <EmptyState title="Nenhum centro configurado">Adicione pelo menos um centro para simular impacto.</EmptyState>
  ) : (
    <div className="cut-list">
      {cuts.map((cut, index) => {
        const centerName = centers.find((center) => center.id === cut.cost_center_id)?.name ?? "Centro";

        return (
          <article className="cut-item" key={cut.cost_center_id}>
            <div className="cut-item-head">
              <strong>{centerName}</strong>
              <button
                className="button"
                type="button"
                onClick={() => onChange(cuts.filter((item) => item.cost_center_id !== cut.cost_center_id))}
              >
                Remover
              </button>
            </div>

            <div className="field">
              <label htmlFor={`center-percent-${cut.cost_center_id}`}>Corte percentual</label>
              <div className="range-shell">
                <input
                  id={`center-percent-${cut.cost_center_id}`}
                  type="range"
                  min={0}
                  max={60}
                  step={1}
                  value={cut.percent_cut}
                  onChange={(event) =>
                    onChange(cuts.map((item, itemIndex) => (itemIndex === index ? { ...item, percent_cut: Number(event.target.value) } : item)))
                  }
                />
                <output>{formatCompactPercent(cut.percent_cut)}</output>
              </div>
            </div>

            <div className="field">
              <label htmlFor={`center-absolute-${cut.cost_center_id}`}>Corte absoluto (R$)</label>
              <input
                id={`center-absolute-${cut.cost_center_id}`}
                type="number"
                min={0}
                step={500}
                value={cut.absolute_cut}
                onChange={(event) =>
                  onChange(cuts.map((item, itemIndex) => (itemIndex === index ? { ...item, absolute_cut: Number(event.target.value) } : item)))
                }
              />
            </div>
          </article>
        );
      })}
    </div>
  );
}

function CategoryCutEditor({ categories, cuts, onChange }: CategoryCutEditorProps) {
  return cuts.length === 0 ? (
    <EmptyState title="Nenhuma categoria configurada">Adicione categorias para avaliar frentes de economia.</EmptyState>
  ) : (
    <div className="cut-list">
      {cuts.map((cut, index) => {
        const categoryName = categories.find((category) => category.id === cut.category_id)?.name ?? "Categoria";

        return (
          <article className="cut-item" key={cut.category_id}>
            <div className="cut-item-head">
              <strong>{categoryName}</strong>
              <button
                className="button"
                type="button"
                onClick={() => onChange(cuts.filter((item) => item.category_id !== cut.category_id))}
              >
                Remover
              </button>
            </div>

            <div className="field">
              <label htmlFor={`category-percent-${cut.category_id}`}>Redução percentual</label>
              <div className="range-shell">
                <input
                  id={`category-percent-${cut.category_id}`}
                  type="range"
                  min={0}
                  max={60}
                  step={1}
                  value={cut.percent_cut}
                  onChange={(event) =>
                    onChange(cuts.map((item, itemIndex) => (itemIndex === index ? { ...item, percent_cut: Number(event.target.value) } : item)))
                  }
                />
                <output>{formatCompactPercent(cut.percent_cut)}</output>
              </div>
            </div>

            <div className="field">
              <label htmlFor={`category-absolute-${cut.category_id}`}>Redução absoluta (R$)</label>
              <input
                id={`category-absolute-${cut.category_id}`}
                type="number"
                min={0}
                step={500}
                value={cut.absolute_cut}
                onChange={(event) =>
                  onChange(cuts.map((item, itemIndex) => (itemIndex === index ? { ...item, absolute_cut: Number(event.target.value) } : item)))
                }
              />
            </div>
          </article>
        );
      })}
    </div>
  );
}

export default function SimulacoesPage() {
  const defaults = useMemo(() => getCurrentMonthWindow(), []);
  const [startDate, setStartDate] = useState(defaults.startDate);
  const [endDate, setEndDate] = useState(defaults.endDate);

  const [centers, setCenters] = useState<DimensionItem[]>([]);
  const [categories, setCategories] = useState<DimensionItem[]>([]);
  const [centerCuts, setCenterCuts] = useState<SimulationCutCenter[]>([]);
  const [categoryCuts, setCategoryCuts] = useState<SimulationCutCategory[]>([]);
  const [draftCenterId, setDraftCenterId] = useState<number | "">("");
  const [draftCategoryId, setDraftCategoryId] = useState<number | "">("");
  const [scenarioName, setScenarioName] = useState("");
  const savedScenarios = useSyncExternalStore(subscribeToScenarios, listSavedScenarios, getServerScenariosSnapshot);
  const [scenarioFeedback, setScenarioFeedback] = useState<string | null>(null);
  const [selectedScenarioIds, setSelectedScenarioIds] = useState<string[]>([]);
  // Drops ids of scenarios deleted here or in another tab.
  const activeSelectedIds = useMemo(
    () => selectedScenarioIds.filter((id) => savedScenarios.some((scenario) => scenario.id === id)),
    [savedScenarios, selectedScenarioIds]
  );
  const [includeCurrentScenario, setIncludeCurrentScenario] = useState(true);

  const [result, setResult] = useState<SimulationResponse | null>(null);
  const [comparisonResult, setComparisonResult] = useState<SimulationComparisonResponse | null>(null);
  const [dimensionsLoading, setDimensionsLoading] = useState(true);
  const [loading, setLoading] = useState(false);
  const [comparisonLoading, setComparisonLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [comparisonError, setComparisonError] = useState<string | null>(null);

  const hasCuts = [...centerCuts, ...categoryCuts].some((cut) => cut.percent_cut > 0 || cut.absolute_cut > 0);

  useEffect(() => {
    const loadDimensions = async () => {
      const [loadedCenters, loadedCategories] = await Promise.all([listCostCenters(), listCategories()]);
      setCenters(loadedCenters);
      setCategories(loadedCategories);
      if (loadedCenters.length > 0) {
        setDraftCenterId(loadedCenters[0].id);
      }
      if (loadedCategories.length > 0) {
        setDraftCategoryId(loadedCategories[0].id);
      }
      setDimensionsLoading(false);
    };

    loadDimensions().catch(() => {
      setDimensionsLoading(false);
      setError("Falha ao carregar dimensões para simulação.");
    });
  }, []);

  useEffect(() => {
    getCostDateRange()
      .then((dateRange) => {
        const dataWindow = getCurrentMonthWindow(resolveReferenceDate(dateRange.max_date));
        // Only replace dates the user has not edited while the range was loading.
        setStartDate((current) => (current === defaults.startDate ? dataWindow.startDate : current));
        setEndDate((current) => (current === defaults.endDate ? dataWindow.endDate : current));
      })
      .catch(() => {
        // Keep the current-month window when the data range is unavailable.
      });
  }, [defaults]);

  useEffect(() => {
    if (!scenarioFeedback) {
      return;
    }
    const timer = setTimeout(() => setScenarioFeedback(null), 2800);
    return () => clearTimeout(timer);
  }, [scenarioFeedback]);

  const addCenterCut = () => {
    if (!draftCenterId || centerCuts.some((item) => item.cost_center_id === draftCenterId)) {
      return;
    }
    setCenterCuts((current) => [...current, { cost_center_id: draftCenterId, percent_cut: 0, absolute_cut: 0 }]);
  };

  const addCategoryCut = () => {
    if (!draftCategoryId || categoryCuts.some((item) => item.category_id === draftCategoryId)) {
      return;
    }
    setCategoryCuts((current) => [...current, { category_id: draftCategoryId, percent_cut: 0, absolute_cut: 0 }]);
  };

  const clearScenario = () => {
    setCenterCuts([]);
    setCategoryCuts([]);
    setResult(null);
  };

  const applyTemplate = (mode: "conservative" | "aggressive") => {
    if (centers.length === 0 || categories.length === 0) {
      return;
    }

    const centerPercent = mode === "conservative" ? 6 : 12;
    const categoryPercent = mode === "conservative" ? 4 : 10;

    setCenterCuts(
      centers.slice(0, 2).map((center) => ({
        cost_center_id: center.id,
        percent_cut: centerPercent,
        absolute_cut: 0
      }))
    );

    setCategoryCuts(
      categories.slice(0, 2).map((category) => ({
        category_id: category.id,
        percent_cut: categoryPercent,
        absolute_cut: 0
      }))
    );
  };

  const applySavedScenario = (scenario: SavedScenario) => {
    setScenarioName(scenario.name);
    setStartDate(scenario.startDate);
    setEndDate(scenario.endDate);
    setCenterCuts(scenario.centerCuts);
    setCategoryCuts(scenario.categoryCuts);
    setScenarioFeedback(`Cenário "${scenario.name}" carregado.`);
  };

  const persistScenario = () => {
    const normalizedName = scenarioName.trim();
    if (normalizedName.length < SCENARIO_NAME_MIN_LENGTH) {
      setScenarioFeedback(`Defina um nome com pelo menos ${SCENARIO_NAME_MIN_LENGTH} caracteres para salvar o cenário.`);
      return;
    }
    if (!hasCuts) {
      setScenarioFeedback("Defina ao menos um corte maior que zero antes de salvar.");
      return;
    }

    try {
      saveScenario({
        name: normalizedName,
        startDate,
        endDate,
        centerCuts,
        categoryCuts
      });
      setScenarioFeedback(`Cenário "${normalizedName}" salvo.`);
    } catch {
      setScenarioFeedback("Não foi possível salvar: o armazenamento do navegador está indisponível ou cheio.");
    }
  };

  const removeScenario = (id: string) => {
    try {
      deleteScenario(id);
      setScenarioFeedback("Cenário removido.");
    } catch {
      setScenarioFeedback("Não foi possível remover: o armazenamento do navegador está indisponível.");
    }
  };

  const toggleScenarioSelection = (id: string) => {
    setSelectedScenarioIds((current) => (current.includes(id) ? current.filter((item) => item !== id) : [...current, id]));
  };

  const executeSimulation = async () => {
    if (!isDateWindowValid({ startDate, endDate })) {
      setError("A data inicial precisa ser menor ou igual à data final.");
      return;
    }

    if (!hasCuts) {
      setError("Defina pelo menos um corte maior que zero para executar a simulação.");
      return;
    }

    setLoading(true);
    setError(null);
    try {
      const response = await runSimulation({
        startDate,
        endDate,
        centerCuts,
        categoryCuts
      });
      setResult(response);
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : "Falha ao executar simulação.");
    } finally {
      setLoading(false);
    }
  };

  const executeComparison = async () => {
    // The API rejects names shorter than the minimum, longer than the maximum or
    // repeated (case-insensitive), so every scenario gets a valid, unique label.
    const usedNames = new Set<string>();
    const reserveScenarioName = (rawName: string, fallback: string, firstCollisionLabel: string) => {
      const trimmed = rawName.trim();
      const base = (trimmed.length >= SCENARIO_NAME_MIN_LENGTH ? trimmed : fallback).slice(0, SCENARIO_NAME_MAX_LENGTH - 10);
      let candidate = base;
      for (let attempt = 1; usedNames.has(candidate.toLowerCase()); attempt += 1) {
        candidate = `${base} (${attempt === 1 ? firstCollisionLabel : attempt + 1})`;
      }
      usedNames.add(candidate.toLowerCase());
      return candidate;
    };

    const selectedSavedScenarios = savedScenarios.filter((scenario) => activeSelectedIds.includes(scenario.id));
    const scenarios: Array<{ scenario_name: string; center_cuts: SimulationCutCenter[]; category_cuts: SimulationCutCategory[] }> =
      selectedSavedScenarios.map((scenario, index) => ({
        scenario_name: reserveScenarioName(scenario.name, `Cenário salvo ${index + 1}`, "2"),
        center_cuts: scenario.centerCuts,
        category_cuts: scenario.categoryCuts
      }));

    if (includeCurrentScenario && hasCuts) {
      scenarios.unshift({
        scenario_name: reserveScenarioName(scenarioName, "Cenário atual", "Atual"),
        center_cuts: centerCuts,
        category_cuts: categoryCuts
      });
    }

    if (scenarios.length < 2) {
      setComparisonError("Selecione pelo menos dois cenários para comparar.");
      return;
    }

    if (!isDateWindowValid({ startDate, endDate })) {
      setComparisonError("A data inicial precisa ser menor ou igual à data final.");
      return;
    }

    setComparisonLoading(true);
    setComparisonError(null);
    try {
      const response = await compareSimulations({
        startDate,
        endDate,
        scenarios
      });
      setComparisonResult(response);
    } catch (requestError) {
      setComparisonError(requestError instanceof Error ? requestError.message : "Falha ao comparar cenários.");
    } finally {
      setComparisonLoading(false);
    }
  };

  const exportCsv = () => {
    if (!result) {
      return;
    }

    const header = ["Tipo", "Entidade", "Baseline", "Projetado", "Economia", "Impacto%"];
    const centerRows = result.center_impact_ranking.map((item) => [
      "Centro",
      item.entity_name,
      item.baseline_amount,
      item.projected_amount,
      item.estimated_savings,
      item.impact_percent
    ]);
    const categoryRows = result.category_impact_ranking.map((item) => [
      "Categoria",
      item.entity_name,
      item.baseline_amount,
      item.projected_amount,
      item.estimated_savings,
      item.impact_percent
    ]);

    const rows = [header, ...centerRows, ...categoryRows];
    const csv = rows.map((row) => row.map((value) => `"${String(value).replaceAll('"', '""')}"`).join(";")).join("\n");
    const blob = new Blob(["\uFEFF", csv], { type: "text/csv;charset=utf-8;" });
    const url = window.URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = "simulacao-custos.csv";
    link.click();
    // Revoking synchronously can cancel the download in some browsers.
    setTimeout(() => window.URL.revokeObjectURL(url), 0);
  };

  const centerImpactChart = useMemo(() => {
    if (!result) {
      return null;
    }

    return {
      labels: result.center_impact_ranking.map((item) => item.entity_name),
      datasets: [
        {
          label: "Economia estimada por centro",
          data: result.center_impact_ranking.map((item) => item.estimated_savings),
          backgroundColor: "#0f4c81"
        }
      ]
    };
  }, [result]);

  const flowSteps = useMemo<Array<{ title: string; description: string; status: "done" | "current" | "upcoming" }>>(
    () => [
      {
        title: "Configurar cortes",
        description: "Defina escopo, datas e alavancas de redução.",
        status: hasCuts ? "done" : "current"
      },
      {
        title: "Executar simulação",
        description: "Calcule impacto e baseline do cenário.",
        status: result ? "done" : hasCuts ? "current" : "upcoming"
      },
      {
        title: "Comparar cenários",
        description: "Selecione opções e ranqueie estratégias.",
        status: comparisonResult ? "done" : activeSelectedIds.length > 0 ? "current" : "upcoming"
      },
      {
        title: "Publicar plano",
        description: "Exporte evidências e priorize execução.",
        status: result ? "current" : "upcoming"
      }
    ],
    [comparisonResult, hasCuts, result, activeSelectedIds.length]
  );

  return (
    <>
      <HeroSection
        eyebrow="Simulação estratégica"
        title="Planeje, simule e salve estratégias de redução de custos"
        description="Defina cortes percentuais e absolutos por centro/categoria, rode o cenário e transforme resultados em plano executável."
        actions={
          <>
            <button type="button" className="button" onClick={() => applyTemplate("conservative")}>
              Aplicar template conservador
            </button>
            <button type="button" className="button button-secondary" onClick={() => applyTemplate("aggressive")}>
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
                <strong>{centerCuts.length}</strong>
                <span>centros configurados</span>
              </div>
              <div>
                <strong>{categoryCuts.length}</strong>
                <span>categorias configuradas</span>
              </div>
              <div>
                <strong>{savedScenarios.length}</strong>
                <span>cenários salvos</span>
              </div>
            </div>
          </div>
        }
      />

      <FlowSteps steps={flowSteps} ariaLabel="Fluxo de construção e análise de cenários" />

      <SectionTabs
        ariaLabel="Atalhos de seções de simulação"
        items={[
          { href: "#parametros-simulacao", label: "Parâmetros" },
          { href: "#cortes-simulacao", label: "Cortes" },
          { href: "#biblioteca-simulacao", label: "Biblioteca" },
          { href: "#comparacao-simulacao", label: "Comparação" },
          { href: "#resultado-simulacao", label: "Resultado" }
        ]}
      />

      <section id="parametros-simulacao" className="filters-grid" aria-label="Parâmetros de simulação">
        <div className="field">
          <label htmlFor="simulation-start-date">Data inicial</label>
          <input id="simulation-start-date" type="date" value={startDate} onChange={(event) => setStartDate(event.target.value)} />
        </div>

        <div className="field">
          <label htmlFor="simulation-end-date">Data final</label>
          <input id="simulation-end-date" type="date" value={endDate} onChange={(event) => setEndDate(event.target.value)} />
        </div>

        <div className="field">
          <label htmlFor="simulation-center">Adicionar corte por centro</label>
          <div className="inline-actions">
            <select
              id="simulation-center"
              value={draftCenterId}
              onChange={(event) => setDraftCenterId(event.target.value ? Number(event.target.value) : "")}
              disabled={dimensionsLoading}
            >
              {centers.map((center) => (
                <option key={center.id} value={center.id}>
                  {center.name}
                </option>
              ))}
            </select>
            <button className="button" onClick={addCenterCut} type="button">
              + Centro
            </button>
          </div>
        </div>

        <div className="field">
          <label htmlFor="simulation-category">Adicionar corte por categoria</label>
          <div className="inline-actions">
            <select
              id="simulation-category"
              value={draftCategoryId}
              onChange={(event) => setDraftCategoryId(event.target.value ? Number(event.target.value) : "")}
              disabled={dimensionsLoading}
            >
              {categories.map((category) => (
                <option key={category.id} value={category.id}>
                  {category.name}
                </option>
              ))}
            </select>
            <button className="button" onClick={addCategoryCut} type="button">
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
          <button type="button" className="button button-secondary" onClick={persistScenario}>
            Salvar cenário
          </button>
          {scenarioFeedback && <p className="helper-text">{scenarioFeedback}</p>}
        </div>
      </section>

      <section id="cortes-simulacao" className="grid panels-grid">
        <Panel title="Cortes por centro de custo" subtitle="Ajustes direcionados para estruturas organizacionais específicas.">
          <CenterCutEditor centers={centers} cuts={centerCuts} onChange={setCenterCuts} />
        </Panel>

        <Panel title="Cortes por categoria" subtitle="Ajustes para atacar grupos de despesa com maior potencial de redução.">
          <CategoryCutEditor categories={categories} cuts={categoryCuts} onChange={setCategoryCuts} />
        </Panel>
      </section>

      <section id="biblioteca-simulacao" className="grid panels-grid">
        <Panel title="Biblioteca de cenários salvos" subtitle="Reaproveite estratégias anteriores e acelere ciclos de decisão.">
          {savedScenarios.length === 0 ? (
            <EmptyState title="Nenhum cenário salvo">
              Salve um cenário para reutilizar rapidamente em próximas simulações.
            </EmptyState>
          ) : (
            <div className="saved-scenario-list">
              {savedScenarios.map((scenario) => (
                <article className="saved-scenario-item" key={scenario.id}>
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
                    <button className="button" type="button" onClick={() => toggleScenarioSelection(scenario.id)}>
                      {activeSelectedIds.includes(scenario.id) ? "Remover da comparação" : "Selecionar p/ comparação"}
                    </button>
                    <button className="button" type="button" onClick={() => applySavedScenario(scenario)}>
                      Carregar
                    </button>
                    <button className="button button-danger" type="button" onClick={() => removeScenario(scenario.id)}>
                      Excluir
                    </button>
                  </div>
                </article>
              ))}
            </div>
          )}
        </Panel>
      </section>

      <section id="comparacao-simulacao" className="grid panels-grid">
        <Panel title="Comparação de cenários" subtitle="Compare estratégias para escolher o plano com maior retorno.">
          <div className="inline-actions">
            <label className="checkbox-line" htmlFor="include-current-scenario">
              <input
                id="include-current-scenario"
                type="checkbox"
                checked={includeCurrentScenario}
                onChange={(event) => setIncludeCurrentScenario(event.target.checked)}
              />
              Incluir cenário atual
            </label>
            <button className="button button-primary" type="button" onClick={executeComparison} disabled={comparisonLoading}>
              {comparisonLoading ? "Comparando..." : "Comparar cenários"}
            </button>
          </div>
          {comparisonError && <Notice kind="error">{comparisonError}</Notice>}
          {comparisonResult ? (
            <div className="table-shell" role="region" aria-label="Tabela comparativa de cenários">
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
                  {comparisonResult.items.map((item) => (
                    <tr key={item.scenario_name}>
                      <td>{item.rank}</td>
                      <td>
                        {item.scenario_name}{" "}
                        {comparisonResult.best_scenario === item.scenario_name ? <Pill tone="positive">Melhor cenário</Pill> : null}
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
      </section>

      <div className="inline-actions simulation-actions">
        <button className="button button-primary" type="button" onClick={executeSimulation} disabled={loading}>
          {loading ? "Calculando cenário..." : "Executar simulação"}
        </button>
        {!hasCuts && <p className="helper-text">Defina pelo menos um corte maior que zero para executar.</p>}
        {result && (
          <button className="button" type="button" onClick={exportCsv}>
            Exportar resultado (CSV)
          </button>
        )}
      </div>

      {error && <Notice kind="error">{error}</Notice>}

      {result && (
        <>
          <section id="resultado-simulacao" className="grid metrics-grid">
            <KpiCard label="Baseline" value={formatCurrency(result.baseline_total)} subtitle="Custo total de referência" />
            <KpiCard label="Projetado" value={formatCurrency(result.projected_total)} subtitle="Após aplicação dos cortes" />
            <KpiCard label="Economia estimada" value={formatCurrency(result.estimated_savings)} tone="positive" />
            <KpiCard label="Impacto percentual" value={formatCompactPercent(result.impact_percent)} tone="positive" />
          </section>

          <section className="grid panels-grid">
            <Panel title="Ranking de impacto por centro" subtitle="Centros com maior economia absoluta no cenário projetado.">
              <div className="chart-shell">{centerImpactChart && <Bar data={centerImpactChart} />}</div>
            </Panel>

            <Panel title="Ranking de impacto por categoria" subtitle="Categorias priorizadas para execução do plano de redução.">
              <div className="table-shell" role="region" aria-label="Tabela de impacto por categoria">
                <table>
                  <caption className="table-caption">Resumo consolidado das categorias no cenário simulado.</caption>
                  <thead>
                    <tr>
                      <th scope="col">Categoria</th>
                      <th scope="col">Baseline</th>
                      <th scope="col">Projetado</th>
                      <th scope="col">Economia</th>
                      <th scope="col">Impacto</th>
                    </tr>
                  </thead>
                  <tbody>
                    {result.category_impact_ranking.map((item) => (
                      <tr key={item.entity_id}>
                        <td>{item.entity_name}</td>
                        <td>{formatCurrency(item.baseline_amount)}</td>
                        <td>{formatCurrency(item.projected_amount)}</td>
                        <td>
                          <span className="badge badge-positive">{formatCurrency(item.estimated_savings)}</span>
                        </td>
                        <td>{formatCompactPercent(item.impact_percent)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </Panel>
          </section>
        </>
      )}
    </>
  );
}
