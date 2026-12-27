"use client";

import { useCallback, useEffect, useState } from "react";

import { isAbortError } from "@/lib/api";

import { type DashboardData, loadDashboardData } from "./data";
import { type DashboardFilters, filtersKey } from "./filters";

type LoadResult = { key: string; data: DashboardData | null; error: string | null };

/**
 * Loads every dashboard panel for the given filters. A new filter set aborts the
 * in-flight requests, so a slow, superseded response can never overwrite newer data.
 */
export function useDashboardData(filters: DashboardFilters, enabled: boolean) {
  const [attempt, setAttempt] = useState(0);
  const key = `${filtersKey(filters)}#${attempt}`;
  const [result, setResult] = useState<LoadResult | null>(null);

  useEffect(() => {
    if (!enabled) {
      return;
    }
    const controller = new AbortController();
    loadDashboardData(filters, { signal: controller.signal })
      .then((data) => setResult({ key, data, error: null }))
      .catch((error: unknown) => {
        if (controller.signal.aborted || isAbortError(error)) {
          return;
        }
        setResult({ key, data: null, error: error instanceof Error ? error.message : "Falha ao carregar o painel." });
      });
    return () => controller.abort();
  }, [enabled, filters, key]);

  const retry = useCallback(() => setAttempt((current) => current + 1), []);
  const current = result?.key === key ? result : null;

  return {
    data: current?.data ?? null,
    error: current?.error ?? null,
    loading: enabled && current === null,
    retry
  };
}
