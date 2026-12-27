import {
  AggregationDimension,
  AnomalyDetectionResponse,
  BudgetMatrixResponse,
  BudgetVarianceDriversResponse,
  BudgetVarianceResponse,
  ClosingForecastResponse,
  CostAggregateResponse,
  CostDateRange,
  CostOverviewResponse,
  DimensionItem,
  GoalSeekResponse,
  QuickWinsResponse,
  SimulationComparisonResponse,
  SimulationComparisonScenario,
  SimulationCutCategory,
  SimulationCutCenter,
  SimulationResponse,
  WasteRankingResponse
} from "@/lib/types";

// Requests go to the same-origin BFF (app/api/v1/[...path]/route.ts).
const API_PREFIX = "/api/v1";
const API_TIMEOUT_MS = 20000;

type QueryValue = string | number | boolean | undefined | null;
type QueryParams = Record<string, QueryValue | QueryValue[]>;

/** Per-call options; `signal` lets callers cancel requests superseded by newer ones. */
export type RequestOptions = {
  signal?: AbortSignal;
};

export function buildApiPath(path: string, query: QueryParams = {}): string {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(query)) {
    const values = Array.isArray(value) ? value : [value];
    for (const item of values) {
      if (item !== undefined && item !== null && item !== "") {
        params.append(key, String(item));
      }
    }
  }
  const search = params.toString();
  return `${API_PREFIX}${path}${search ? `?${search}` : ""}`;
}

type ApiErrorBody = {
  detail?: unknown;
  request_id?: string;
};

function extractErrorDetail(detail: unknown): string | null {
  if (typeof detail === "string") {
    return detail;
  }
  if (Array.isArray(detail)) {
    const messages = detail
      .map((item) => (item && typeof item === "object" && "msg" in item ? String((item as { msg: unknown }).msg) : null))
      .filter((message): message is string => Boolean(message));
    return messages.length > 0 ? messages.join("; ") : null;
  }
  return null;
}

/** Turns the backend ErrorResponse into a message fit for the UI instead of raw JSON. */
export function describeApiError(status: number, rawBody: string): string {
  let body: ApiErrorBody | null = null;
  try {
    body = JSON.parse(rawBody) as ApiErrorBody;
  } catch {
    body = null;
  }

  const reference = body?.request_id ? ` (ref. ${body.request_id})` : "";
  if (status >= 500) {
    return `A API encontrou um erro interno. Tente novamente em instantes${reference}.`;
  }

  const detail = extractErrorDetail(body?.detail);
  return detail ? `Erro da API (${status}): ${detail}` : `Erro da API (${status}).`;
}

export function isAbortError(error: unknown): boolean {
  return error instanceof DOMException && error.name === "AbortError";
}

async function fetchJSON<T>(path: string, init: RequestInit = {}, options: RequestOptions = {}): Promise<T> {
  // One controller merges the caller's cancellation with the request timeout.
  const controller = new AbortController();
  let timedOut = false;
  const timeout = setTimeout(() => {
    timedOut = true;
    controller.abort();
  }, API_TIMEOUT_MS);
  const forwardAbort = () => controller.abort();
  if (options.signal?.aborted) {
    controller.abort();
  }
  options.signal?.addEventListener("abort", forwardAbort, { once: true });

  try {
    const response = await fetch(path, {
      ...init,
      headers: {
        ...(init.headers ?? {}),
        ...(init.method && init.method !== "GET" ? { "Content-Type": "application/json" } : {})
      },
      cache: "no-store",
      signal: controller.signal
    });

    if (response.status === 429) {
      const retryAfter = Number(response.headers.get("Retry-After"));
      const wait = Number.isFinite(retryAfter) && retryAfter > 0 ? ` em ${retryAfter}s` : " em instantes";
      throw new Error(`Muitas requisições em pouco tempo. Tente novamente${wait}.`);
    }

    if (!response.ok) {
      throw new Error(describeApiError(response.status, await response.text()));
    }

    return (await response.json()) as T;
  } catch (error) {
    if (timedOut) {
      throw new Error("A API demorou para responder. Tente novamente.");
    }
    throw error;
  } finally {
    clearTimeout(timeout);
    options.signal?.removeEventListener("abort", forwardAbort);
  }
}

export type CostScopeFilters = {
  startDate: string;
  endDate: string;
  costCenterIds?: number[];
  projectIds?: number[];
  categoryIds?: number[];
};

export async function getCostOverview(params: CostScopeFilters, options?: RequestOptions) {
  const path = buildApiPath("/costs/overview", {
    start_date: params.startDate,
    end_date: params.endDate,
    cost_center_ids: params.costCenterIds,
    project_ids: params.projectIds,
    category_ids: params.categoryIds
  });
  return fetchJSON<CostOverviewResponse>(path, {}, options);
}

export async function getCostAggregate(params: { startDate: string; endDate: string; groupBy: AggregationDimension[] }, options?: RequestOptions) {
  const path = buildApiPath("/costs/aggregate", { start_date: params.startDate, end_date: params.endDate, group_by: params.groupBy });
  return fetchJSON<CostAggregateResponse>(path, {}, options);
}

/** Dimension filters shared by the analytics panels and the closing forecast. */
export type DimensionFilters = {
  costCenterIds?: number[];
  projectIds?: number[];
  categoryIds?: number[];
};

function dimensionQuery(filters: DimensionFilters = {}) {
  return { cost_center_ids: filters.costCenterIds, project_ids: filters.projectIds, category_ids: filters.categoryIds };
}

export async function getWasteRanking(
  params: { endDate?: string; lookbackMonths?: number; topN?: number } & DimensionFilters,
  options?: RequestOptions
) {
  const path = buildApiPath("/waste/ranking", {
    ...dimensionQuery(params),
    end_date: params.endDate,
    lookback_months: params.lookbackMonths ?? 3,
    top_n: params.topN ?? 10
  });
  return fetchJSON<WasteRankingResponse>(path, {}, options);
}

export async function getAnomalies(
  params: { endDate?: string; lookbackMonths?: number; thresholdZ?: number; topN?: number } & DimensionFilters,
  options?: RequestOptions
) {
  const path = buildApiPath("/anomalies/detect", {
    ...dimensionQuery(params),
    end_date: params.endDate,
    lookback_months: params.lookbackMonths ?? 12,
    threshold_z: params.thresholdZ ?? 2,
    top_n: params.topN ?? 20
  });
  return fetchJSON<AnomalyDetectionResponse>(path, {}, options);
}

export async function getQuickWins(
  params: {
    endDate?: string;
    lookbackMonths?: number;
    targetReductionPercent?: number;
    minimumTotal?: number;
    topN?: number;
  } & DimensionFilters,
  options?: RequestOptions
) {
  const path = buildApiPath("/opportunities/quick-wins", {
    ...dimensionQuery(params),
    end_date: params.endDate,
    lookback_months: params.lookbackMonths ?? 6,
    target_reduction_percent: params.targetReductionPercent ?? 8,
    minimum_total: params.minimumTotal ?? 10000,
    top_n: params.topN ?? 10
  });
  return fetchJSON<QuickWinsResponse>(path, {}, options);
}

export async function getBudgetVariance(
  params: {
    startDate: string;
    endDate: string;
    costCenterIds?: number[];
    tolerancePercent?: number;
    includeOnTrack?: boolean;
    topN?: number;
  },
  options?: RequestOptions
) {
  const path = buildApiPath("/budgets/variance", {
    start_date: params.startDate,
    end_date: params.endDate,
    cost_center_ids: params.costCenterIds,
    tolerance_percent: params.tolerancePercent ?? 3,
    include_on_track: params.includeOnTrack ?? true,
    top_n: params.topN
  });
  return fetchJSON<BudgetVarianceResponse>(path, {}, options);
}

export async function getBudgetMatrix(params: { startDate: string; endDate: string; costCenterIds?: number[] }, options?: RequestOptions) {
  const path = buildApiPath("/budgets/matrix", {
    start_date: params.startDate,
    end_date: params.endDate,
    cost_center_ids: params.costCenterIds
  });
  return fetchJSON<BudgetMatrixResponse>(path, {}, options);
}

export async function getCostDateRange(options?: RequestOptions) {
  return fetchJSON<CostDateRange>(buildApiPath("/costs/date-range"), {}, options);
}

export async function listCostCenters(options?: RequestOptions) {
  return fetchJSON<DimensionItem[]>(buildApiPath("/dimensions/cost-centers"), {}, options);
}

export async function listProjects(options?: RequestOptions) {
  return fetchJSON<DimensionItem[]>(buildApiPath("/dimensions/projects"), {}, options);
}

export async function listCategories(options?: RequestOptions) {
  return fetchJSON<DimensionItem[]>(buildApiPath("/dimensions/categories"), {}, options);
}

export async function runSimulation(
  payload: {
    startDate: string;
    endDate: string;
    centerCuts: SimulationCutCenter[];
    categoryCuts: SimulationCutCategory[];
  },
  options?: RequestOptions
) {
  return fetchJSON<SimulationResponse>(
    buildApiPath("/simulations/run"),
    {
      method: "POST",
      body: JSON.stringify({
        start_date: payload.startDate,
        end_date: payload.endDate,
        center_cuts: payload.centerCuts,
        category_cuts: payload.categoryCuts
      })
    },
    options
  );
}

export async function compareSimulations(
  payload: {
    startDate: string;
    endDate: string;
    scenarios: SimulationComparisonScenario[];
  },
  options?: RequestOptions
) {
  return fetchJSON<SimulationComparisonResponse>(
    buildApiPath("/simulations/compare"),
    {
      method: "POST",
      body: JSON.stringify({
        start_date: payload.startDate,
        end_date: payload.endDate,
        scenarios: payload.scenarios
      })
    },
    options
  );
}

export async function getClosingForecast(params: { asOf?: string } & DimensionFilters, options?: RequestOptions) {
  const path = buildApiPath("/forecast/closing", { ...dimensionQuery(params), as_of: params.asOf });
  return fetchJSON<ClosingForecastResponse>(path, {}, options);
}

export async function getBudgetVarianceDrivers(
  params: { startDate: string; endDate: string; costCenterIds?: number[] },
  options?: RequestOptions
) {
  const path = buildApiPath("/budgets/variance/drivers", {
    start_date: params.startDate,
    end_date: params.endDate,
    cost_center_ids: params.costCenterIds
  });
  return fetchJSON<BudgetVarianceDriversResponse>(path, {}, options);
}

export async function runGoalSeek(
  payload: {
    startDate: string;
    endDate: string;
    targetSavings: number;
    maxCutPercent: number;
    costCenterIds?: number[];
    protectedCategoryIds?: number[];
  },
  options?: RequestOptions
) {
  return fetchJSON<GoalSeekResponse>(
    buildApiPath("/simulations/goal-seek"),
    {
      method: "POST",
      body: JSON.stringify({
        start_date: payload.startDate,
        end_date: payload.endDate,
        target_savings: payload.targetSavings,
        max_cut_percent: payload.maxCutPercent,
        cost_center_ids: payload.costCenterIds ?? [],
        protected_category_ids: payload.protectedCategoryIds ?? []
      })
    },
    options
  );
}
