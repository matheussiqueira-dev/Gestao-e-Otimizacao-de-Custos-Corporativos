"use client";

import dynamic from "next/dynamic";
import Link from "next/link";

import { Loading, Notice, PageHeader } from "@/components/ui";
import { useDimensions } from "@/lib/reference-data";

import { DashboardFiltersForm } from "./components/dashboard-filters-form";
import { filtersKey } from "./filters";
import { useDashboardData } from "./use-dashboard-data";
import { INVALID_WINDOW_MESSAGE, useDashboardFilters } from "./use-dashboard-filters";

const LOADING_LABEL = "Carregando custos, orçamento e projeção";

// The page is useful before the data arrives, so the code that shows the data comes with it.
const DashboardSections = dynamic(() => import("./dashboard-sections").then((module) => module.DashboardSections), {
  loading: () => <Loading height={900}>{LOADING_LABEL}</Loading>
});

const SECTIONS = [
  { href: "#fechamento", label: "Fechamento do ano" },
  { href: "#desvio", label: "Causas do desvio" },
  { href: "#acao", label: "O que fazer" },
  { href: "#composicao", label: "Composição do custo" }
];

export function DashboardView() {
  const filters = useDashboardFilters();
  const { dimensions, loading: dimensionsLoading, error: dimensionsError } = useDimensions();
  const { data, error, loading, retry } = useDashboardData(filters.applied, filters.ready && filters.appliedWindowValid);

  const windowError = filters.ready && !filters.appliedWindowValid ? INVALID_WINDOW_MESSAGE : null;
  const visibleError = filters.formError ?? windowError ?? error ?? dimensionsError;
  const waiting = !filters.ready || loading;
  const appliedKey = filtersKey(filters.applied);

  return (
    <>
      <PageHeader
        title="Painel de custos"
        description="Projeção de fechamento, causas do desvio e oportunidades de corte. Os filtros ficam no endereço da página, então o link copiado abre a mesma visão."
        actions={
          <Link href={`/relatorio?${appliedKey}`} className="button">
            Ver relatório para impressão
          </Link>
        }
      />

      <DashboardFiltersForm
        draft={filters.draft}
        dimensions={dimensions}
        dimensionsLoading={dimensionsLoading}
        busy={waiting && !windowError}
        onEdit={filters.editDraft}
        onApply={filters.apply}
        onReset={filters.reset}
      />

      {visibleError && (
        <Notice
          kind="error"
          action={
            error && (
              <button type="button" className="button" onClick={retry}>
                Tentar novamente
              </button>
            )
          }
        >
          {visibleError}
        </Notice>
      )}

      <nav className="anchor-list no-print" aria-label="Seções do painel">
        {SECTIONS.map((item) => (
          <a key={item.href} href={item.href}>
            {item.label}
          </a>
        ))}
      </nav>

      {waiting && !windowError && <Loading height={900}>{LOADING_LABEL}</Loading>}
      {!waiting && data && <DashboardSections key={appliedKey} data={data} filters={filters.applied} />}
    </>
  );
}
