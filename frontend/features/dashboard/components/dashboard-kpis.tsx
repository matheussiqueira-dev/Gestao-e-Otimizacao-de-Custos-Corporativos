import { KpiCard, Pill } from "@/components/ui";
import { formatCompactPercent, formatCurrency } from "@/lib/format";

import type { DashboardData } from "../data";
import { budgetDeviationPercent, percentChange, topQuickWinSavings } from "../metrics";

function TrendPill({ value }: { value: number }) {
  const improving = value <= 0;
  return (
    <Pill tone={improving ? "positive" : "danger"}>
      <span aria-hidden="true">{improving ? "↓" : "↑"}</span>{" "}
      <span className="sr-only">{improving ? "queda de" : "alta de"}</span>
      {formatCompactPercent(Math.abs(value))}
    </Pill>
  );
}

export function DashboardKpis({ data }: { data: DashboardData }) {
  const totalChange = percentChange(data.overview.total_cost, data.previousOverview.total_cost);
  const budgetDeviation = budgetDeviationPercent(data.budget);

  return (
    <section id="indicadores-dashboard" className="grid metrics-grid" aria-label="Indicadores principais">
      <KpiCard
        label="Custo total"
        value={formatCurrency(data.overview.total_cost)}
        subtitle={
          <>
            Vs. período anterior {totalChange !== null ? <TrendPill value={totalChange} /> : "sem base de comparação"}
          </>
        }
      />
      <KpiCard label="Média mensal" value={formatCurrency(data.overview.monthly_average)} subtitle="Referência de baseline" />
      <KpiCard
        label="Quick wins (top 3)"
        value={formatCurrency(topQuickWinSavings(data.quickWins))}
        subtitle="Potencial de economia imediata"
        tone="positive"
      />
      <KpiCard
        label="Desvio orçamentário"
        value={formatCurrency(data.budget.total_variance)}
        subtitle={
          <>
            Realizado vs orçado <TrendPill value={budgetDeviation} />
          </>
        }
        tone={budgetDeviation <= 0 ? "positive" : "danger"}
      />
      <KpiCard
        label="Maior desperdício"
        value={formatCurrency(data.waste.items[0]?.estimated_waste ?? 0)}
        subtitle="Comparação com período anterior"
        tone="danger"
      />
    </section>
  );
}
