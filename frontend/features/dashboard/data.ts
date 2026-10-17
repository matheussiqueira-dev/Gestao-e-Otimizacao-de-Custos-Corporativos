import {
  getAnomalies,
  getBudgetVariance,
  getClosingForecast,
  getCostOverview,
  getQuickWins,
  getWasteRanking,
  type RequestOptions
} from "@/lib/api";
import { getPreviousPeriodRange } from "@/lib/date";
import type {
  AnomalyDetectionResponse,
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
  anomalies: AnomalyDetectionResponse;
  quickWins: QuickWinsResponse;
  forecast: ClosingForecastResponse;
};

/** Analysis parameters of each dashboard panel. */
export const DASHBOARD_ANALYSIS = {
  waste: { lookbackMonths: 3, topN: 10 },
  budget: { includeOnTrack: false, topN: 8 },
  anomalies: { lookbackMonths: 12, thresholdZ: 2.0, topN: 8 },
  quickWins: { lookbackMonths: 6, topN: 8, minimumTotal: 7000, targetReductionPercent: 8 }
} as const;

export async function loadDashboardData(filters: DashboardFilters, options?: RequestOptions): Promise<DashboardData> {
  const previousWindow = getPreviousPeriodRange(filters);
  // Every panel honors the dimension filters; the forecast always projects the latest year with data.
  const { costCenterIds, projectIds, categoryIds } = toCostScope(filters);
  const dimensions = { costCenterIds, projectIds, categoryIds };
  const [overview, previousOverview, waste, budget, anomalies, quickWins, forecast] = await Promise.all([
    getCostOverview(toCostScope(filters), options),
    getCostOverview(toCostScope(filters, previousWindow), options),
    getWasteRanking({ endDate: filters.endDate, ...DASHBOARD_ANALYSIS.waste, ...dimensions }, options),
    getBudgetVariance(
      {
        startDate: filters.startDate,
        endDate: filters.endDate,
        costCenterIds: filters.centerId ? [filters.centerId] : undefined,
        ...DASHBOARD_ANALYSIS.budget
      },
      options
    ),
    getAnomalies({ endDate: filters.endDate, ...DASHBOARD_ANALYSIS.anomalies, ...dimensions }, options),
    getQuickWins({ endDate: filters.endDate, ...DASHBOARD_ANALYSIS.quickWins, ...dimensions }, options),
    getClosingForecast(dimensions, options)
  ]);
  return { overview, previousOverview, waste, budget, anomalies, quickWins, forecast };
}
