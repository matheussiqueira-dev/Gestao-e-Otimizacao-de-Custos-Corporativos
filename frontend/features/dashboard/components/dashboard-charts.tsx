"use client";

import { useMemo } from "react";

import { BarChart, DoughnutChart, LineChart } from "@/components/charts";
import { EmptyState, Panel } from "@/components/ui";
import type { CostOverviewResponse } from "@/lib/types";

import { buildCategoryChart, buildCenterChart, buildTrendChart } from "../metrics";

function NoDataInPeriod() {
  return <EmptyState title="Sem lançamentos no período">Ajuste as datas ou os filtros para ver este gráfico.</EmptyState>;
}

export function TrendAndCategoryCharts({ overview }: { overview: CostOverviewResponse }) {
  const trend = useMemo(() => buildTrendChart(overview), [overview]);
  const categories = useMemo(() => buildCategoryChart(overview), [overview]);

  return (
    <section id="insights-dashboard" className="grid panels-grid">
      <Panel title="Tendência temporal" subtitle="Evolução mensal consolidada de custos no período filtrado.">
        <div className="chart-shell">
          {overview.trend.length > 0 ? (
            <LineChart data={trend} ariaLabel="Gráfico de linha com a evolução mensal dos custos totais" />
          ) : (
            <NoDataInPeriod />
          )}
        </div>
      </Panel>

      <Panel title="Distribuição por categoria" subtitle="Participação relativa das categorias no custo total.">
        <div className="chart-shell">
          {overview.by_category.length > 0 ? (
            <DoughnutChart data={categories} ariaLabel="Gráfico de rosca com a participação de cada categoria no custo" />
          ) : (
            <NoDataInPeriod />
          )}
        </div>
      </Panel>
    </section>
  );
}

export function CostCenterChart({ overview }: { overview: CostOverviewResponse }) {
  const centers = useMemo(() => buildCenterChart(overview), [overview]);

  return (
    <Panel title="Ranking por centro de custo" subtitle="Centros com maior impacto financeiro absoluto.">
      <div className="chart-shell">
        {overview.by_cost_center.length > 0 ? (
          <BarChart data={centers} ariaLabel="Gráfico de barras com o custo total de cada centro de custo" />
        ) : (
          <NoDataInPeriod />
        )}
      </div>
    </Panel>
  );
}
