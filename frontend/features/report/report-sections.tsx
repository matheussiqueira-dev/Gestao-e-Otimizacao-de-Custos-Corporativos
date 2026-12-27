"use client";

import { TimeChart } from "@/components/time-chart-lazy";
import { Block, Section } from "@/components/ui";
import { BudgetScopeNotes } from "@/features/dashboard/components/budget-scope-notes";
import { BudgetTable } from "@/features/dashboard/components/budget-table";
import { AnomaliesTable, QuickWinsTable } from "@/features/dashboard/components/dashboard-tables";
import { CenterProjectionTable, ForecastStats } from "@/features/dashboard/components/forecast-summary";
import { MatrixTable } from "@/features/dashboard/components/matrix-table";
import { VarianceExplanation } from "@/features/dashboard/components/variance-explanation";
import type { DashboardData } from "@/features/dashboard/data";
import type { DashboardFilters } from "@/features/dashboard/filters";
import { buildForecastChart, describeClosing, describeForecastBasis } from "@/features/dashboard/forecast";
import { largestOverrun } from "@/features/dashboard/metrics";
import { describeDeviation, describeQuickWins } from "@/features/dashboard/sentences";

export function ReportSections({ data, filters }: { data: DashboardData; filters: DashboardFilters }) {
  const { forecast, budget, matrix, anomalies, quickWins } = data;
  const overrun = largestOverrun(budget);
  return (
    <>
      <Section title="Fechamento do ano" lead={`${describeClosing(forecast)}. ${describeForecastBasis(forecast)}.`}>
        <ForecastStats forecast={forecast} />
        {forecast.as_of_month && (
          <Block title="Realizado, projeção e orçado por mês">
            <TimeChart data={buildForecastChart(forecast)} ariaLabel="Realizado mensal, projeção até dezembro com faixa de 80% e orçado mensal" />
          </Block>
        )}
        <Block title="Fechamento por centro">
          <CenterProjectionTable centers={forecast.by_cost_center} />
        </Block>
      </Section>

      <Section title="Causas do desvio" lead={describeDeviation(data)}>
        <BudgetScopeNotes filters={filters} />
        <BudgetTable budget={budget} />
        {matrix && matrix.months.length <= 12 && (
          <Block title="Desvio por centro e mês">
            <MatrixTable matrix={matrix} />
          </Block>
        )}
        {overrun && (
          <VarianceExplanation
            target={{ costCenterId: overrun.cost_center_id, costCenter: overrun.cost_center, startDate: budget.period_start, endDate: budget.period_end }}
            showMonths={false}
          />
        )}
        <Block title="Valores fora do padrão">
          <AnomaliesTable anomalies={{ ...anomalies, items: anomalies.items.slice(0, 5) }} />
        </Block>
      </Section>

      <Section title="O que fazer" lead={describeQuickWins(data)}>
        <QuickWinsTable quickWins={quickWins} limit={5} />
      </Section>
    </>
  );
}
