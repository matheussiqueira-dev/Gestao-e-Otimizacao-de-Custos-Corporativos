/**
 * Deterministic, auditable narrative for a budget variance: every sentence is
 * derived from the drivers payload by fixed rules (no model, no cost), so the
 * same data always yields the same text and each claim can be traced back.
 */

import { formatCompactPercent, formatCurrency, formatMonthLabel } from "@/lib/format";
import type { BudgetVarianceItem, BudgetVarianceDriversResponse, MonthlyVariance } from "@/lib/types";

export const ON_TRACK_TOLERANCE_PERCENT = 3;
const DIFFUSE_SHARE_PERCENT = 30;
const STEP_CHANGE_MIN_POINTS = 10;

function joinNames(names: string[]): string {
  if (names.length <= 1) {
    return names.join("");
  }
  return `${names.slice(0, -1).join(", ")} e ${names.at(-1)}`;
}

function monthlyPercent(month: MonthlyVariance): number {
  return month.planned_amount > 0 ? (month.variance_amount / month.planned_amount) * 100 : 0;
}

const average = (values: number[]) => values.reduce((sum, value) => sum + value, 0) / values.length;

export type StepChange = { month: string; before: number; after: number };

/**
 * Month after which the average monthly variance (% of plan) jumps the most,
 * when the jump is at least 10 percentage points; null otherwise.
 */
export function findStepChange(months: MonthlyVariance[]): StepChange | null {
  const percents = months.map(monthlyPercent);
  let best: StepChange | null = null;
  for (let index = 1; index < percents.length; index += 1) {
    const before = average(percents.slice(0, index));
    const after = average(percents.slice(index));
    if (after - before >= STEP_CHANGE_MIN_POINTS && (best === null || after - before > best.after - best.before)) {
      best = { month: months[index].month, before, after };
    }
  }
  return best;
}

export function buildVarianceNarrative(drivers: BudgetVarianceDriversResponse): string[] {
  const subject = drivers.cost_centers.length === 1 ? drivers.cost_centers[0] : `O conjunto ${joinNames(drivers.cost_centers)}`;
  const period = `entre ${formatMonthLabel(drivers.period_start)} e ${formatMonthLabel(drivers.period_end)}`;

  if (drivers.planned_amount <= 0 || drivers.variance_percent === null) {
    return [`${subject} não tem orçamento cadastrado ${period}; o realizado foi ${formatCurrency(drivers.actual_amount)}.`];
  }

  const over = drivers.variance_amount > 0;
  const sentences: string[] = [];
  if (Math.abs(drivers.variance_percent) <= ON_TRACK_TOLERANCE_PERCENT) {
    sentences.push(`${subject} ficou dentro do orçado ${period}, com desvio de ${formatCompactPercent(drivers.variance_percent)}.`);
  } else {
    sentences.push(
      `${subject} ficou ${formatCurrency(Math.abs(drivers.variance_amount))} (${formatCompactPercent(Math.abs(drivers.variance_percent))}) ${
        over ? "acima" : "abaixo"
      } do orçado ${period}.`
    );
  }

  // Categories pushing in the same direction as the total variance.
  const contributors = drivers.by_category.filter((item) => item.share_of_variance > 0).slice(0, 3);
  if (contributors.length > 0 && Math.abs(drivers.variance_percent) > ON_TRACK_TOLERANCE_PERCENT) {
    const [first, ...rest] = contributors;
    const tail = rest.map((item) => `${item.category} (${formatCompactPercent(item.share_of_variance)})`);
    sentences.push(
      `${first.category} explica ${formatCompactPercent(first.share_of_variance)} do desvio (${formatCurrency(Math.abs(first.variance_amount))})${
        tail.length > 0 ? `, seguida de ${joinNames(tail)}` : ""
      }.`
    );
    if (first.share_of_variance < DIFFUSE_SHARE_PERCENT) {
      sentences.push(`O desvio é difuso: nenhuma categoria responde sozinha por ${DIFFUSE_SHARE_PERCENT}% ou mais.`);
    }
  }

  const step = findStepChange(drivers.by_month);
  if (step) {
    sentences.push(
      `Há uma mudança de patamar a partir de ${formatMonthLabel(step.month)}: o desvio médio mensal passa de ${formatCompactPercent(
        step.before
      )} para ${formatCompactPercent(step.after)} do orçado.`
    );
  } else if (drivers.by_month.length > 1) {
    const peak = [...drivers.by_month].sort((a, b) => (over ? b.variance_amount - a.variance_amount : a.variance_amount - b.variance_amount))[0];
    sentences.push(`O mês de maior desvio foi ${formatMonthLabel(peak.month)} (${formatCurrency(peak.variance_amount)}).`);
  }

  return sentences;
}

export function describeAllocationBasis(drivers: BudgetVarianceDriversResponse): string {
  if (drivers.allocation_basis === "previous_period" && drivers.basis_period_start && drivers.basis_period_end) {
    return `O orçamento é definido por centro de custo; para comparar por categoria, ele foi distribuído pelo mix realizado de ${formatMonthLabel(
      drivers.basis_period_start
    )} a ${formatMonthLabel(drivers.basis_period_end)}.`;
  }
  return "Sem histórico anterior: o orçamento foi distribuído entre categorias pelo mix do próprio período.";
}

export const BUDGET_STATUS_LABEL: Record<BudgetVarianceItem["status"], string> = {
  over_budget: "Acima",
  on_track: "Dentro",
  under_budget: "Abaixo"
};
