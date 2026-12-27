import {
  getAnomalies,
  getBudgetMatrix,
  getBudgetVariance,
  getClosingForecast,
  getCostOverview,
  getQuickWins,
  getWasteRanking,
  type RequestOptions
} from "@/lib/api";
import { countMonths, getPreviousPeriodRange } from "@/lib/date";
import type {
  AnomalyDetectionResponse,
  BudgetMatrixResponse,
  BudgetVarianceResponse,
  ClosingForecastResponse,
  CostOverviewResponse,
  QuickWinsResponse,
  WasteRankingResponse
} from "@/lib/types";

import { type DashboardFilters, toCostScope } from "./filters";

export type DashboardData = {
  overview: CostOverviewResponse;
  previousOverview: CostOverviewResponse;
  waste: WasteRankingResponse;
  budget: BudgetVarianceResponse;
  /** null when the period is longer than the matrix supports. */
  matrix: BudgetMatrixResponse | null;
  anomalies: AnomalyDetectionResponse;
  quickWins: QuickWinsResponse;
  forecast: ClosingForecastResponse;
};

/** API limit of the center x month matrix. */
export const MAX_MATRIX_MONTHS = 36;

/** Analysis parameters of each dashboard panel. */
export const DASHBOARD_ANALYSIS = {
  waste: { lookbackMonths: 3, topN: 10 },
  budget: { includeOnTrack: true },
  anomalies: { lookbackMonths: 12, thresholdZ: 2.0, topN: 8 },
  quickWins: { lookbackMonths: 6, topN: 8, minimumTotal: 7000, targetReductionPercent: 8 }
} as const;

export async function loadDashboardData(filters: DashboardFilters, options?: RequestOptions): Promise<DashboardData> {
  const previousWindow = getPreviousPeriodRange(filters);
  // Every panel honors the dimension filters; the forecast always projects the latest year with data.
  const { costCenterIds, projectIds, categoryIds } = toCostScope(filters);
  const dimensions = { costCenterIds, projectIds, categoryIds };
  const costCenters = filters.centerId ? [filters.centerId] : undefined;
  const period = { startDate: filters.startDate, endDate: filters.endDate };
  const [overview, previousOverview, waste, budget, matrix, anomalies, quickWins, forecast] = await Promise.all([
    getCostOverview(toCostScope(filters), options),
    getCostOverview(toCostScope(filters, previousWindow), options),
    getWasteRanking({ endDate: filters.endDate, ...DASHBOARD_ANALYSIS.waste, ...dimensions }, options),
    getBudgetVariance(
      { ...period, costCenterIds: costCenters, ...DASHBOARD_ANALYSIS.budget },
      options
    ),
    countMonths(period) <= MAX_MATRIX_MONTHS ? getBudgetMatrix({ ...period, costCenterIds: costCenters }, options) : null,
    getAnomalies({ endDate: filters.endDate, ...DASHBOARD_ANALYSIS.anomalies, ...dimensions }, options),
    getQuickWins({ endDate: filters.endDate, ...DASHBOARD_ANALYSIS.quickWins, ...dimensions }, options),
    getClosingForecast(dimensions, options)
  ]);
  return { overview, previousOverview, waste, budget, matrix, anomalies, quickWins, forecast };
}
