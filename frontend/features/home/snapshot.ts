import { getDefaultDashboardDates, resolveReferenceDate } from "@/lib/date";
import { resolveDataSource } from "@/lib/server/data-source";
import { readApi } from "@/lib/server/server-data";
import type { BudgetMatrixResponse, ClosingForecastResponse, CostDateRange } from "@/lib/types";

export type HomeSnapshot = { forecast: ClosingForecastResponse; matrix: BudgetMatrixResponse };

const CACHE_MS = 5 * 60 * 1000;
let cached: { expires: number; value: Promise<HomeSnapshot | null> } | null = null;

async function loadSnapshot(): Promise<HomeSnapshot | null> {
  const range = await readApi<CostDateRange>("costs/date-range");
  if (!range?.max_date) {
    return null;
  }
  const { startDate, endDate } = getDefaultDashboardDates(resolveReferenceDate(range.max_date));
  const [forecast, matrix] = await Promise.all([
    readApi<ClosingForecastResponse>("forecast/closing"),
    readApi<BudgetMatrixResponse>("budgets/matrix", { start_date: startDate, end_date: endDate })
  ]);
  return forecast?.as_of_month && matrix ? { forecast, matrix } : null;
}

/** Figures of the home page, shared for five minutes so visits do not reach the API each time. */
export async function readHomeSnapshot(): Promise<HomeSnapshot | null> {
  if (!cached || cached.expires < Date.now() || resolveDataSource() === "demo") {
    cached = { expires: Date.now() + CACHE_MS, value: loadSnapshot() };
  }
  const current = cached;
  const snapshot = await current.value;
  if (!snapshot && cached === current) {
    cached = null; // a failure is not worth remembering
  }
  return snapshot;
}
