"use client";

import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useCallback, useMemo, useState, useTransition } from "react";

import { getDefaultDashboardDates, isDateWindowValid, resolveReferenceDate } from "@/lib/date";
import { useLatestDataDate } from "@/lib/reference-data";

import { type DashboardFilters, filtersFromSearchParams, filtersToSearchParams } from "./filters";

export const INVALID_WINDOW_MESSAGE = "A data inicial precisa ser menor ou igual à data final.";

/**
 * Applied filters are derived from the URL (shareable, back/forward aware); the
 * form only keeps the fields edited since the last apply.
 */
export function useDashboardFilters() {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const { latestDate, resolved } = useLatestDataDate();
  const [, startTransition] = useTransition();

  const defaults = useMemo(() => getDefaultDashboardDates(resolveReferenceDate(latestDate)), [latestDate]);
  const applied = useMemo(() => filtersFromSearchParams(searchParams, defaults), [searchParams, defaults]);

  const [pendingEdits, setPendingEdits] = useState<Partial<DashboardFilters>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const draft = useMemo<DashboardFilters>(() => ({ ...applied, ...pendingEdits }), [applied, pendingEdits]);

  const editDraft = useCallback((patch: Partial<DashboardFilters>) => {
    setPendingEdits((current) => ({ ...current, ...patch }));
    setFormError(null);
  }, []);

  const apply = useCallback(() => {
    if (!isDateWindowValid(draft)) {
      setFormError(INVALID_WINDOW_MESSAGE);
      return;
    }
    // Same transition as the navigation, so the form never flashes the old values.
    startTransition(() => {
      router.replace(`${pathname}?${filtersToSearchParams(draft).toString()}`, { scroll: false });
      setPendingEdits({});
    });
  }, [draft, pathname, router]);

  const reset = useCallback(() => {
    setFormError(null);
    startTransition(() => {
      router.replace(pathname, { scroll: false });
      setPendingEdits({});
    });
  }, [pathname, router]);

  return {
    applied,
    draft,
    /** False until the dataset's latest date is known, so defaults are not fetched twice. */
    ready: resolved,
    appliedWindowValid: isDateWindowValid(applied),
    formError,
    editDraft,
    apply,
    reset
  };
}
