import {
  getAnomalies,
  getBudgetVariance,
  getCostOverview,
  getQuickWins,
  getWasteRanking,
  type RequestOptions
} from "@/lib/api";
import { getPreviousPeriodRange } from "@/lib/date";
import type {
  AnomalyDetectionResponse,
  BudgetVarianceResponse,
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
  const [overview, previousOverview, waste, budget, anomalies, quickWins] = await Promise.all([
    getCostOverview(toCostScope(filters), options),
    getCostOverview(toCostScope(filters, previousWindow), options),
    getWasteRanking({ endDate: filters.endDate, ...DASHBOARD_ANALYSIS.waste }, options),
    getBudgetVariance(
      {
        startDate: filters.startDate,
        endDate: filters.endDate,
        costCenterIds: filters.centerId ? [filters.centerId] : undefined,
        ...DASHBOARD_ANALYSIS.budget
      },
      options
    ),
    getAnomalies({ endDate: filters.endDate, ...DASHBOARD_ANALYSIS.anomalies }, options),
    getQuickWins({ endDate: filters.endDate, ...DASHBOARD_ANALYSIS.quickWins }, options)
  ]);
  return { overview, previousOverview, waste, budget, anomalies, quickWins };
}
