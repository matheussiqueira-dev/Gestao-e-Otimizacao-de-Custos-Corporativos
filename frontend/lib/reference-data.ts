"use client";

import { useEffect, useState } from "react";

import { getCostDateRange, listCategories, listCostCenters, listProjects } from "@/lib/api";
import { DimensionItem } from "@/lib/types";

/**
 * Reference data shared by every screen. Each loader runs at most once per page
 * session (a failed load is retried on the next mount), so moving between the
 * dashboard and simulations does not refetch dimensions or the data range.
 */

export type Dimensions = {
  centers: DimensionItem[];
  projects: DimensionItem[];
  categories: DimensionItem[];
};

const EMPTY_DIMENSIONS: Dimensions = { centers: [], projects: [], categories: [] };

function memoizeOnce<T>(loader: () => Promise<T>): () => Promise<T> {
  let pending: Promise<T> | null = null;
  return () => {
    pending ??= loader().catch((error: unknown) => {
      pending = null;
      throw error;
    });
    return pending;
  };
}

const loadDimensions = memoizeOnce(async (): Promise<Dimensions> => {
  const [centers, projects, categories] = await Promise.all([listCostCenters(), listProjects(), listCategories()]);
  return { centers, projects, categories };
});

const loadLatestDataDate = memoizeOnce(async (): Promise<string | null> => (await getCostDateRange()).max_date);

type AsyncState<T> = { status: "loading" } | { status: "ready"; value: T } | { status: "error"; error: string };

function useOnceLoader<T>(loader: () => Promise<T>, errorMessage: string): AsyncState<T> {
  const [state, setState] = useState<AsyncState<T>>({ status: "loading" });

  useEffect(() => {
    let active = true;
    loader()
      .then((value) => active && setState({ status: "ready", value }))
      .catch(() => active && setState({ status: "error", error: errorMessage }));
    return () => {
      active = false;
    };
  }, [loader, errorMessage]);

  return state;
}

export function useDimensions(): { dimensions: Dimensions; loading: boolean; error: string | null } {
  const state = useOnceLoader(loadDimensions, "Não foi possível carregar as listas de centros, projetos e categorias. Recarregue a página para tentar de novo.");
  return {
    dimensions: state.status === "ready" ? state.value : EMPTY_DIMENSIONS,
    loading: state.status === "loading",
    error: state.status === "error" ? state.error : null
  };
}

/**
 * Latest `reference_date` in the dataset, used to anchor default windows on
 * periods that have data. `resolved` turns true on success or failure.
 */
export function useLatestDataDate(): { latestDate: string | null; resolved: boolean } {
  const state = useOnceLoader(loadLatestDataDate, "Falha ao carregar o período com dados.");
  return {
    latestDate: state.status === "ready" ? state.value : null,
    resolved: state.status !== "loading"
  };
}
