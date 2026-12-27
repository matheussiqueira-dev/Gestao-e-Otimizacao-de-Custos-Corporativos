"use client";

import Link from "next/link";
import { useMemo, useState } from "react";

import { BarTable } from "@/components/bar-table";
import { TimeChart } from "@/components/time-chart-lazy";
import { Block, EmptyState, Section, Stat, StatRow } from "@/components/ui";
import { buildAnomaliesCsv, buildBudgetVarianceCsv } from "@/features/simulations/csv";
import { downloadCsv } from "@/lib/csv";
import { isWholeMonths } from "@/lib/date";
import { formatCompactPercent, formatCurrency, formatPeriod, formatSignedPercent } from "@/lib/format";

import { BudgetMatrix } from "./components/budget-matrix";
import { BudgetTable } from "./components/budget-table";
import { ClosingForecast } from "./components/closing-forecast";
import { AnomaliesTable, GrowthTable, QuickWinsTable } from "./components/dashboard-tables";
import { VarianceExplanation } from "./components/variance-explanation";
import { type DashboardData, MAX_MATRIX_MONTHS } from "./data";
import { type DashboardFilters, toCostScope } from "./filters";
import { buildBreakdown, buildTrendChart, largestOverrun, percentChange } from "./metrics";
import { describeDeviation, describeQuickWins, planHref } from "./sentences";

type SectionsProps = { data: DashboardData; filters: DashboardFilters };

export function DashboardSections({ data, filters }: SectionsProps) {
  const { costCenterIds, projectIds, categoryIds } = toCostScope(filters);
  const overrun = useMemo(() => largestOverrun(data.budget), [data.budget]);
  // undefined = nobody chose yet: explain the largest overrun; null = closed.
  const [choice, setChoice] = useState<{ costCenterId: number; costCenter: string } | null | undefined>(undefined);
  const explaining = choice === undefined ? (overrun ? { costCenterId: overrun.cost_center_id, costCenter: overrun.cost_center } : null) : choice;
  const trend = useMemo(() => buildTrendChart(data.overview), [data.overview]);
  const totalChange = percentChange(data.overview.total_cost, data.previousOverview.total_cost);
  const dimensionFiltered = Boolean(filters.projectId || filters.categoryId);
  const hasCosts = data.overview.trend.length > 0;

  return (
    <>
      <Section id="fechamento" title="Onde vamos fechar o ano">
        <ClosingForecast initial={data.forecast} dimensions={{ costCenterIds, projectIds, categoryIds }} />
      </Section>

      <Section
        id="desvio"
        title="Por que desviamos"
        lead={describeDeviation(data)}
        actions={
          <button
            type="button"
            className="button"
            onClick={() => downloadCsv(`desvio-orcamentario-${data.budget.period_start}-${data.budget.period_end}.csv`, buildBudgetVarianceCsv(data.budget))}
          >
            Baixar desvios em CSV
          </button>
        }
      >
        {!isWholeMonths(filters) && (
          <p className="note">O orçamento é mensal. Nesta seção, o período foi ampliado para meses completos.</p>
        )}
        {dimensionFiltered && (
          <p className="note">O orçamento é definido por centro de custo: filtros de projeto e categoria não se aplicam a estas tabelas.</p>
        )}
        <Block title="Orçado e realizado por centro">
          <BudgetTable
            budget={data.budget}
            explainingCenterId={explaining?.costCenterId ?? null}
            onExplain={(costCenterId, costCenter) => setChoice({ costCenterId, costCenter })}
          />
        </Block>
        {explaining && (
          <VarianceExplanation
            target={{ ...explaining, startDate: data.budget.period_start, endDate: data.budget.period_end }}
            focusOnOpen={choice !== undefined}
            onClose={() => setChoice(null)}
          />
        )}
        <Block title="Desvio por centro e mês">
          {data.matrix ? (
            <BudgetMatrix matrix={data.matrix} />
          ) : (
            <EmptyState title="Período longo demais para a matriz">Escolha até {MAX_MATRIX_MONTHS} meses para ver centro por mês.</EmptyState>
          )}
        </Block>
        <Block
          title="Valores fora do padrão"
          note={`Meses de ${formatPeriod(data.anomalies.period_start, data.anomalies.period_end)} em que o gasto passou da média dos quatro meses anteriores em ${data.anomalies.threshold_z} desvios padrão ou mais.`}
          actions={
            data.anomalies.items.length > 0 && (
              <button
                type="button"
                className="button"
                onClick={() => downloadCsv(`fora-do-padrao-${data.anomalies.period_start}-${data.anomalies.period_end}.csv`, buildAnomaliesCsv(data.anomalies))}
              >
                Baixar em CSV
              </button>
            )
          }
        >
          <AnomaliesTable anomalies={data.anomalies} />
        </Block>
      </Section>

      <Section
        id="acao"
        title="O que fazer"
        lead={describeQuickWins(data)}
        actions={
          <Link href={planHref(data)} className="button button-primary">
            {data.budget.total_variance > 0 ? "Montar plano para cobrir o desvio" : "Montar plano de cortes"}
          </Link>
        }
      >
        <Block title="Oportunidades de corte">
          <QuickWinsTable quickWins={data.quickWins} />
          <p className="note">
            Economia: {formatCompactPercent(data.quickWins.target_reduction_percent)} do gasto do período. Prioridade de 0 a 100, pelo peso no
            custo total, pela alta recente e pela oscilação.
          </p>
        </Block>
        <Block
          title="Onde o gasto mais cresceu"
          note={`${formatPeriod(data.waste.period_start, data.waste.period_end)} contra o período anterior de mesma duração.`}
        >
          <GrowthTable waste={data.waste} />
        </Block>
      </Section>

      <Section id="composicao" title="Composição do custo" lead={`Realizado de ${formatPeriod(filters.startDate, filters.endDate)}, com os filtros escolhidos.`}>
        <StatRow label="Indicadores do período">
          <Stat
            label="Custo total"
            value={formatCurrency(data.overview.total_cost)}
            note={
              totalChange !== null
                ? `${formatSignedPercent(totalChange)} contra ${formatPeriod(data.previousOverview.period_start, data.previousOverview.period_end)}`
                : "Sem período anterior para comparar"
            }
          />
          <Stat label="Média mensal" value={formatCurrency(data.overview.monthly_average)} />
        </StatRow>
        {hasCosts ? (
          <>
            <Block title="Custo por mês">
              <TimeChart data={trend} ariaLabel="Evolução mensal do custo total" />
            </Block>
            <div className="split even">
              <Block title="Por categoria">
                <BarTable rows={buildBreakdown(data.overview.by_category, "category")} label="Custo por categoria" nameHeading="Categoria" valueHeading="Realizado" />
              </Block>
              <Block title="Por centro de custo">
                <BarTable rows={buildBreakdown(data.overview.by_cost_center, "cost_center")} label="Custo por centro" nameHeading="Centro" valueHeading="Realizado" />
              </Block>
            </div>
          </>
        ) : (
          <div className="block" style={{ marginTop: 20 }}>
            <EmptyState title="Sem lançamentos no período">Amplie as datas ou limpe os filtros para ver a composição do custo.</EmptyState>
          </div>
        )}
      </Section>
    </>
  );
}
