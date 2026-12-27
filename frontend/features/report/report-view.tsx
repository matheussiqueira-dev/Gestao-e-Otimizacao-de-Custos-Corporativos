"use client";

import dynamic from "next/dynamic";
import Link from "next/link";

import { Loading, Notice, PageHeader } from "@/components/ui";
import { type DashboardFilters, filtersKey } from "@/features/dashboard/filters";
import { useDashboardData } from "@/features/dashboard/use-dashboard-data";
import { INVALID_WINDOW_MESSAGE, useDashboardFilters } from "@/features/dashboard/use-dashboard-filters";
import { toInputDate } from "@/lib/date";
import { formatDate, formatPeriod } from "@/lib/format";
import { type Dimensions, useDimensions } from "@/lib/reference-data";

const ReportSections = dynamic(() => import("./report-sections").then((module) => module.ReportSections), {
  loading: () => <Loading height={900}>Montando o relatório</Loading>
});

/** "Operações, Energia": the filters in words, because the form is not printed. */
export function describeScope(filters: DashboardFilters, dimensions: Dimensions): string {
  // An id is shown when its name is unknown: a filtered report never claims to cover everything.
  const nameOf = (kind: string, items: Dimensions["centers"], id: number | "") =>
    id ? (items.find((item) => item.id === id)?.name ?? `${kind} ${id}`) : undefined;
  const names = [
    nameOf("centro", dimensions.centers, filters.centerId),
    nameOf("projeto", dimensions.projects, filters.projectId),
    nameOf("categoria", dimensions.categories, filters.categoryId)
  ];
  return names.filter(Boolean).join(", ") || "Todos os centros, projetos e categorias";
}

/** Executive report: the same figures of the dashboard, laid out for paper or PDF. */
export function ReportView() {
  const filters = useDashboardFilters();
  const { dimensions } = useDimensions();
  const { data, error, loading, retry } = useDashboardData(filters.applied, filters.ready && filters.appliedWindowValid);
  const invalid = filters.ready && !filters.appliedWindowValid;
  const waiting = !filters.ready || loading;

  return (
    <>
      <PageHeader
        title="Relatório executivo de custos"
        description={
          filters.ready
            ? `${formatPeriod(filters.applied.startDate, filters.applied.endDate)}. ${describeScope(filters.applied, dimensions)}. Emitido em ${formatDate(toInputDate(new Date()))}.`
            : "Carregando o período"
        }
        actions={
          <>
            <button type="button" className="button button-primary" disabled={!data} onClick={() => window.print()}>
              Imprimir ou salvar em PDF
            </button>
            <Link className="button" href={`/dashboard?${filtersKey(filters.applied)}#filtros`}>
              Mudar período e filtros
            </Link>
          </>
        }
      />
      {invalid && <Notice kind="error">{INVALID_WINDOW_MESSAGE}</Notice>}
      {error && (
        <Notice
          kind="error"
          action={
            <button type="button" className="button" onClick={retry}>
              Tentar novamente
            </button>
          }
        >
          {error}
        </Notice>
      )}
      {waiting && !invalid && <Loading height={900}>Montando o relatório</Loading>}
      {!waiting && data && <ReportSections key={filtersKey(filters.applied)} data={data} filters={filters.applied} />}
    </>
  );
}
