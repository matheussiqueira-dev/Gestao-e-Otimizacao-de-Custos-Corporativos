"use client";

import { useState } from "react";

import { Notice, Stat, StatRow, TableRegion } from "@/components/ui";
import { getBudgetVariance, runGoalSeek } from "@/lib/api";
import type { DateWindow } from "@/lib/date";
import { formatCompactPercent, formatCurrency, formatPeriod } from "@/lib/format";
import type { DimensionItem, GoalSeekResponse, SimulationCutCenter } from "@/lib/types";

import { sanitizeAmount } from "../scenario-logic";

const DEFAULT_TARGET = 100_000;

type GoalSeekPanelProps = {
  dateWindow: DateWindow;
  windowValid: boolean;
  centers: DimensionItem[];
  categories: DimensionItem[];
  initialCenterId: number | "";
  initialTarget: number | null;
  /** Turns the plan into center-level absolute cuts in the scenario editor. */
  onApply: (centerCuts: SimulationCutCenter[]) => void;
};

/** "How much do we need to cut, and where?": finds the least disruptive plan for a savings target. */
export function GoalSeekPanel({ dateWindow, windowValid, centers, categories, initialCenterId, initialTarget, onApply }: GoalSeekPanelProps) {
  const [target, setTarget] = useState(initialTarget ?? DEFAULT_TARGET);
  const [centerId, setCenterId] = useState(initialCenterId);
  const [maxCutPercent, setMaxCutPercent] = useState(20);
  const [protectedIds, setProtectedIds] = useState<number[]>([]);
  const [result, setResult] = useState<{ key: string; plan: GoalSeekResponse } | null>(null);
  const [running, setRunning] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [applied, setApplied] = useState(false);

  const inputsKey = JSON.stringify([dateWindow, target, centerId, maxCutPercent, protectedIds]);
  const plan = result?.plan;
  const stale = result !== null && result.key !== inputsKey;

  const costCenterIds = centerId ? [centerId] : undefined;

  const toggleProtected = (id: number) =>
    setProtectedIds((current) => (current.includes(id) ? current.filter((item) => item !== id) : [...current, id].sort((a, b) => a - b)));

  const fillWithOverrun = async () => {
    setError(null);
    try {
      const budget = await getBudgetVariance({ ...dateWindow, costCenterIds, includeOnTrack: true });
      if (budget.total_variance <= 0) {
        setFeedback("O realizado do período já está dentro do orçado. Não há estouro a cobrir.");
        return;
      }
      setTarget(Math.ceil(budget.total_variance));
      setFeedback(`Meta igual ao estouro de ${formatPeriod(budget.period_start, budget.period_end)}: ${formatCurrency(budget.total_variance)}.`);
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : "Falha ao consultar o orçamento.");
    }
  };

  const run = async () => {
    if (!(target > 0)) {
      setError("Informe uma meta de economia maior que zero.");
      return;
    }
    setRunning(true);
    setError(null);
    setFeedback(null);
    setApplied(false);
    const key = inputsKey;
    try {
      const response = await runGoalSeek({ ...dateWindow, costCenterIds, targetSavings: target, maxCutPercent, protectedCategoryIds: protectedIds });
      setResult({ key, plan: response });
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : "Falha ao calcular o plano.");
    } finally {
      setRunning(false);
    }
  };

  const apply = () => {
    if (!plan) {
      return;
    }
    onApply(plan.by_center.map((center) => ({ cost_center_id: center.cost_center_id, percent_cut: 0, absolute_cut: center.cut_amount })));
    setApplied(true);
  };

  return (
    <>
      <form
        className="filter-bar"
        aria-label="Parâmetros da meta de economia"
        onSubmit={(event) => {
          event.preventDefault();
          void run();
        }}
      >
        <div className="form-row">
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
          </div>
          <div className="field">
            <label htmlFor="goal-center">Cortar em</label>
            <select id="goal-center" value={centerId} onChange={(event) => setCenterId(event.target.value ? Number(event.target.value) : "")}>
              <option value="">Todos os centros</option>
              {centers.map((center) => (
                <option key={center.id} value={center.id}>
                  {center.name}
                </option>
              ))}
            </select>
          </div>
          <div className="field">
            <label htmlFor="goal-cap">Corte máximo em cada item</label>
            <div className="range">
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
          <div className="actions">
            <button type="submit" className="button button-primary" disabled={running || !windowValid} aria-busy={running}>
              {running ? "Calculando plano" : "Encontrar plano"}
            </button>
            <button type="button" className="button" onClick={fillWithOverrun} disabled={!windowValid}>
              Usar o estouro do período
            </button>
          </div>
        </div>
        <fieldset style={{ marginTop: 12 }}>
          <legend>Categorias que não podem ser cortadas</legend>
          <div className="checks">
            {categories.map((category) => (
              <label key={category.id} className="check">
                <input type="checkbox" checked={protectedIds.includes(category.id)} onChange={() => toggleProtected(category.id)} />
                {category.name}
              </label>
            ))}
          </div>
        </fieldset>
        <p role="status">{feedback}</p>
      </form>

      {error && <Notice kind="error">{error}</Notice>}

      {plan && (
        <div id="resultado-goal-seek" style={{ marginTop: 20 }}>
          {stale && <Notice kind="warning">Os parâmetros mudaram depois deste plano. Clique em Encontrar plano para atualizar.</Notice>}
          {!plan.achievable && (
            <Notice kind="error">
              A meta não cabe no limite de {formatCompactPercent(plan.max_cut_percent)} por item. O máximo é{" "}
              {formatCurrency(plan.max_achievable_savings)} e faltam {formatCurrency(plan.shortfall)}. Aumente o limite, libere categorias ou
              escolha um período maior.
            </Notice>
          )}
          <StatRow label="Resumo do plano">
            <Stat
              label="Economia do plano"
              value={formatCurrency(plan.achieved_savings)}
              note={`${formatCompactPercent(plan.achieved_percent)} do custo de ${formatPeriod(plan.period_start, plan.period_end)}`}
            />
            <Stat label="Custo do período" value={formatCurrency(plan.baseline_total)} note="Antes dos cortes" />
            <Stat label="Economia máxima" value={formatCurrency(plan.max_achievable_savings)} note="Com o limite e as proteções escolhidas" />
          </StatRow>

          <div className="block" style={{ marginTop: 20 }}>
            <TableRegion label="Plano de cortes por centro e categoria">
              <table>
                <thead>
                  <tr>
                    <th scope="col">Centro</th>
                    <th scope="col">Categoria</th>
                    <th scope="col" className="num">
                      Corte do aumento
                    </th>
                    <th scope="col" className="num">
                      Corte proporcional
                    </th>
                    <th scope="col" className="num">
                      Corte total
                    </th>
                    <th scope="col" className="num">
                      % do item
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {plan.items.map((item) => (
                    <tr key={`${item.cost_center_id}-${item.category_id}`}>
                      <td>{item.cost_center}</td>
                      <td>{item.category}</td>
                      <td className="num">{formatCurrency(item.growth_cut)}</td>
                      <td className="num">{formatCurrency(item.proportional_cut)}</td>
                      <td className="num">
                        <strong>{formatCurrency(item.cut_amount)}</strong>
                      </td>
                      <td className="num">{formatCompactPercent(item.cut_percent)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </TableRegion>
            <p className="note">
              O plano corta primeiro o que aumentou em relação ao período anterior. O que falta para a meta é dividido na mesma proporção entre
              os itens.
            </p>
          </div>

          <div className="actions" style={{ marginTop: 16 }}>
            <button type="button" className="button button-primary" onClick={apply} disabled={plan.by_center.length === 0}>
              Aplicar plano ao cenário
            </button>
            <p role="status">
              {applied && (
                <>
                  Plano levado para os <a href="#cortes-simulacao">cortes do cenário</a>. Execute a simulação para ver o efeito.
                </>
              )}
            </p>
          </div>
          {protectedIds.length > 0 && (
            <p className="note" style={{ marginTop: 8 }}>
              Atenção: no cenário, o corte vale para o centro inteiro. A simulação o reparte por todas as categorias do centro, inclusive as que
              você protegeu aqui.
            </p>
          )}
        </div>
      )}
    </>
  );
}
