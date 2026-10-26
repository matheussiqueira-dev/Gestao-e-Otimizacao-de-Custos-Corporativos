"use client";

import { useState } from "react";

import { HeroSection, LoadingCards, Notice, SectionTabs } from "@/components/ui";
import { useDimensions } from "@/lib/reference-data";

import { ClosingForecastPanel } from "./components/closing-forecast";
import { CostCenterChart, TrendAndCategoryCharts } from "./components/dashboard-charts";
import { DashboardFiltersForm } from "./components/dashboard-filters-form";
import { DashboardKpis } from "./components/dashboard-kpis";
import { AnomaliesTable, BudgetVarianceTable, QuickWinsList, WasteTable } from "./components/dashboard-tables";
import { VarianceExplanation } from "./components/variance-explanation";
import { countActiveFilters, toCostScope } from "./filters";
import { useDashboardData } from "./use-dashboard-data";
import { INVALID_WINDOW_MESSAGE, useDashboardFilters } from "./use-dashboard-filters";

const SECTION_LINKS = [
  { href: "#filtros-dashboard", label: "Filtros" },
  { href: "#indicadores-dashboard", label: "Indicadores" },
  { href: "#projecao-dashboard", label: "Projeção" },
  { href: "#insights-dashboard", label: "Insights" },
  { href: "#orcamento-dashboard", label: "Orçamento" },
  { href: "#anomalias-dashboard", label: "Anomalias" }
];

export function DashboardView() {
  const filters = useDashboardFilters();
  const { dimensions, loading: dimensionsLoading, error: dimensionsError } = useDimensions();
  const { data, error, loading, retry } = useDashboardData(filters.applied, filters.ready && filters.appliedWindowValid);

  const windowError = filters.ready && !filters.appliedWindowValid ? INVALID_WINDOW_MESSAGE : null;
  const visibleError = filters.formError ?? windowError ?? error ?? dimensionsError;
  const showSkeleton = !filters.ready || loading;
  const [explaining, setExplaining] = useState<{ costCenterId: number; costCenter: string } | null>(null);
  const { costCenterIds, projectIds, categoryIds } = toCostScope(filters.applied);
  const dimensionFilters = { costCenterIds, projectIds, categoryIds };

  return (
    <>
      <HeroSection
        eyebrow="Visão executiva"
        title="Dashboard de custos com foco em ação, não apenas visualização"
        description="Monitore tendência, distribuição, desperdícios, anomalias e quick wins com filtros compartilháveis e comparação automática com o período anterior."
        aside={
          <div className="hero-score">
            <p className="hero-score-label">Contexto da análise</p>
            <div className="hero-score-grid">
              <div>
                <strong>{countActiveFilters(filters.applied)}</strong>
                <span>filtros ativos</span>
              </div>
              <div>
                <strong>{data ? data.overview.trend.length : "-"}</strong>
                <span>meses analisados</span>
              </div>
              <div>
                <strong>{data ? data.quickWins.items.length : "-"}</strong>
                <span>quick wins mapeados</span>
              </div>
            </div>
          </div>
        }
      />

      <SectionTabs ariaLabel="Atalhos de seções do dashboard" items={SECTION_LINKS} />

      <DashboardFiltersForm
        draft={filters.draft}
        dimensions={dimensions}
        dimensionsLoading={dimensionsLoading}
        busy={showSkeleton}
        onEdit={filters.editDraft}
        onApply={filters.apply}
        onReset={filters.reset}
      />

      {visibleError && (
        <Notice kind="error">
          {visibleError}{" "}
          {error && (
            <button type="button" className="button" onClick={retry}>
              Tentar novamente
            </button>
          )}
        </Notice>
      )}

      {showSkeleton && !windowError && (
        <>
          <Notice>Carregando indicadores financeiros...</Notice>
          <LoadingCards count={4} />
        </>
      )}

      {!showSkeleton && data && (
        <>
          <DashboardKpis data={data} />
          <ClosingForecastPanel initial={data.forecast} dimensions={dimensionFilters} />
          <TrendAndCategoryCharts overview={data.overview} />
          <section className="grid panels-grid">
            <CostCenterChart overview={data.overview} />
            <WasteTable waste={data.waste} />
          </section>
          <section id="orcamento-dashboard" className="grid panels-grid">
            <BudgetVarianceTable
              budget={data.budget}
              dimensionFiltered={Boolean(filters.applied.projectId || filters.applied.categoryId)}
              explainingCenterId={explaining?.costCenterId ?? null}
              onExplain={(costCenterId, costCenter) => setExplaining({ costCenterId, costCenter })}
            />
            {explaining && (
              <VarianceExplanation
                target={{ ...explaining, startDate: filters.applied.startDate, endDate: filters.applied.endDate }}
                onClose={() => setExplaining(null)}
              />
            )}
          </section>
          <section id="anomalias-dashboard" className="grid panels-grid">
            <AnomaliesTable anomalies={data.anomalies} />
            <QuickWinsList quickWins={data.quickWins} />
          </section>
        </>
      )}
    </>
  );
}
