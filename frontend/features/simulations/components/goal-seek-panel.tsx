"use client";

import { useState } from "react";

import { KpiCard, Notice, Panel } from "@/components/ui";
import { getBudgetVariance, runGoalSeek } from "@/lib/api";
import type { DateWindow } from "@/lib/date";
import { formatCompactPercent, formatCurrency } from "@/lib/format";
import type { DimensionItem, GoalSeekResponse, SimulationCutCenter } from "@/lib/types";

import { sanitizeAmount } from "../scenario-logic";

type GoalSeekPanelProps = {
  dateWindow: DateWindow;
  categories: DimensionItem[];
  /** Turns the plan into center-level absolute cuts in the scenario editor. */
  onApply: (centerCuts: SimulationCutCenter[]) => void;
};

/** "How much do we need to cut, and where?": finds the least disruptive plan for a savings target. */
export function GoalSeekPanel({ dateWindow, categories, onApply }: GoalSeekPanelProps) {
  const [target, setTarget] = useState(500_000);
  const [maxCutPercent, setMaxCutPercent] = useState(20);
  const [protectedIds, setProtectedIds] = useState<number[]>([]);
  const [result, setResult] = useState<GoalSeekResponse | null>(null);
  const [running, setRunning] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);

  const toggleProtected = (id: number) =>
    setProtectedIds((current) => (current.includes(id) ? current.filter((item) => item !== id) : [...current, id]));

  const fillWithBudgetGap = async () => {
    setError(null);
    try {
      const budget = await getBudgetVariance({ ...dateWindow, includeOnTrack: true });
      if (budget.total_variance <= 0) {
        setFeedback("O período já está dentro do orçamento: não há gap a fechar.");
        return;
      }
      setTarget(Math.ceil(budget.total_variance));
      setFeedback(`Meta preenchida com o gap do orçamento no período: ${formatCurrency(budget.total_variance)}.`);
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : "Falha ao consultar o orçamento.");
    }
  };

  const run = async () => {
    if (!(target > 0)) {
      setError("Defina uma meta de economia maior que zero.");
      return;
    }
    setRunning(true);
    setError(null);
    setFeedback(null);
    try {
      setResult(await runGoalSeek({ ...dateWindow, targetSavings: target, maxCutPercent, protectedCategoryIds: protectedIds }));
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : "Falha ao calcular o plano.");
    } finally {
      setRunning(false);
    }
  };

  const apply = () => {
    if (!result) {
      return;
    }
    onApply(result.by_center.map((center) => ({ cost_center_id: center.cost_center_id, percent_cut: 0, absolute_cut: center.cut_amount })));
    setFeedback("Plano aplicado como cortes absolutos por centro. Execute a simulação para ver o impacto completo.");
  };

  return (
    <Panel
      title="Meta de economia (goal seek)"
      subtitle="Informe quanto precisa economizar: o plano corta primeiro o crescimento acima do período anterior e distribui o restante de forma uniforme, respeitando o teto por item."
    >
      <form
        className="filters-grid"
        aria-label="Parâmetros da meta de economia"
        onSubmit={(event) => {
          event.preventDefault();
          void run();
        }}
      >
        <div className="field">
          <label htmlFor="goal-target">Meta de economia (R$)</label>
          <input
            id="goal-target"
            type="number"
            inputMode="decimal"
            min={1}
            step="any"
            value={target}
            onChange={(event) => setTarget(sanitizeAmount(event.target.value))}
          />
          <button type="button" className="button-link" onClick={fillWithBudgetGap}>
            Usar o gap do orçamento no período
          </button>
        </div>

        <div className="field">
          <label htmlFor="goal-cap">Corte máximo por centro × categoria</label>
          <div className="range-shell">
            <input
              id="goal-cap"
              type="range"
              min={1}
              max={60}
              step={1}
              value={maxCutPercent}
              aria-valuetext={formatCompactPercent(maxCutPercent)}
              onChange={(event) => setMaxCutPercent(Number(event.target.value))}
            />
            <output htmlFor="goal-cap">{formatCompactPercent(maxCutPercent)}</output>
          </div>
        </div>

        <fieldset className="checkbox-grid">
          <legend>Categorias protegidas (não serão cortadas)</legend>
          {categories.map((category) => (
            <label key={category.id} className="checkbox-line">
              <input type="checkbox" checked={protectedIds.includes(category.id)} onChange={() => toggleProtected(category.id)} />
              {category.name}
            </label>
          ))}
        </fieldset>

        <div className="filters-actions">
          <button type="submit" className="button button-primary" disabled={running} aria-busy={running}>
            {running ? "Calculando plano..." : "Encontrar plano"}
          </button>
          <p className="helper-text" role="status" aria-live="polite">
            {feedback}
          </p>
        </div>
      </form>

      {error && <Notice kind="error">{error}</Notice>}

      {result && (
        <div id="resultado-goal-seek" className="grid">
          {!result.achievable && (
            <Notice kind="error">
              Meta inviável com teto de {formatCompactPercent(result.max_cut_percent)}: o máximo possível é{" "}
              {formatCurrency(result.max_achievable_savings)}, faltam {formatCurrency(result.shortfall)}. Aumente o teto ou libere categorias.
            </Notice>
          )}
          <div className="grid metrics-grid" aria-label="Resumo do plano">
            <KpiCard label="Economia do plano" value={formatCurrency(result.achieved_savings)} tone={result.achievable ? "positive" : "danger"} />
            <KpiCard label="Do custo do período" value={formatCompactPercent(result.achieved_percent)} subtitle={`Base: ${formatCurrency(result.baseline_total)}`} />
            <KpiCard label="Máximo com o teto atual" value={formatCurrency(result.max_achievable_savings)} />
          </div>

          <div className="table-shell" role="region" aria-label="Plano de cortes por centro e categoria" tabIndex={0}>
            <table>
              <caption className="table-caption">Cortes sugeridos, do maior para o menor.</caption>
              <thead>
                <tr>
                  <th scope="col">Centro / categoria</th>
                  <th scope="col">Crescimento cortado</th>
                  <th scope="col">Corte uniforme</th>
                  <th scope="col">Total</th>
                  <th scope="col">% do item</th>
                </tr>
              </thead>
              <tbody>
                {result.items.map((item) => (
                  <tr key={`${item.cost_center_id}-${item.category_id}`}>
                    <td>
                      {item.cost_center} / {item.category}
                    </td>
                    <td>{formatCurrency(item.growth_cut)}</td>
                    <td>{formatCurrency(item.proportional_cut)}</td>
                    <td>
                      <strong>{formatCurrency(item.cut_amount)}</strong>
                    </td>
                    <td>{formatCompactPercent(item.cut_percent)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="inline-actions">
            <button type="button" className="button button-secondary" onClick={apply} disabled={result.by_center.length === 0}>
              Aplicar plano ao cenário
            </button>
          </div>
        </div>
      )}
    </Panel>
  );
}
