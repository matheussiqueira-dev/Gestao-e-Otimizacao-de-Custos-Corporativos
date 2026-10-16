import type { CostScopeFilters } from "@/lib/api";
import type { DateWindow } from "@/lib/date";

/** Dashboard filters; the URL query string is their source of truth (shareable views). */
export type DashboardFilters = {
  startDate: string;
  endDate: string;
  centerId: number | "";
  projectId: number | "";
  categoryId: number | "";
};

type SearchParamsLike = { get(name: string): string | null };

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;

export function parseIdParam(value: string | null): number | "" {
  if (!value) {
    return "";
  }
  const parsed = Number(value);
  return Number.isInteger(parsed) && parsed > 0 ? parsed : "";
}

function parseDateParam(value: string | null, fallback: string): string {
  return value && ISO_DATE.test(value) ? value : fallback;
}

export function filtersFromSearchParams(params: SearchParamsLike, defaults: DateWindow): DashboardFilters {
  return {
    startDate: parseDateParam(params.get("start"), defaults.startDate),
    endDate: parseDateParam(params.get("end"), defaults.endDate),
    centerId: parseIdParam(params.get("center")),
    projectId: parseIdParam(params.get("project")),
    categoryId: parseIdParam(params.get("category"))
  };
}

export function filtersToSearchParams(filters: DashboardFilters): URLSearchParams {
  const params = new URLSearchParams({ start: filters.startDate, end: filters.endDate });
  if (filters.centerId) {
    params.set("center", String(filters.centerId));
  }
  if (filters.projectId) {
    params.set("project", String(filters.projectId));
  }
  if (filters.categoryId) {
    params.set("category", String(filters.categoryId));
  }
  return params;
}

export function countActiveFilters(filters: DashboardFilters): number {
  return [filters.centerId, filters.projectId, filters.categoryId].filter(Boolean).length;
}

export function toCostScope(filters: DashboardFilters, window: DateWindow = filters): CostScopeFilters {
  return {
    startDate: window.startDate,
    endDate: window.endDate,
    costCenterIds: filters.centerId ? [filters.centerId] : undefined,
    projectIds: filters.projectId ? [filters.projectId] : undefined,
    categoryIds: filters.categoryId ? [filters.categoryId] : undefined
  };
}

/** Stable identity for a filter set, used to discard responses of superseded requests. */
export function filtersKey(filters: DashboardFilters): string {
  return filtersToSearchParams(filters).toString();
}
