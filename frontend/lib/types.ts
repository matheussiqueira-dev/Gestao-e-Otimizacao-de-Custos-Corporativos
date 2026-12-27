export type CostDateRange = {
  min_date: string | null;
  max_date: string | null;
};

export type DimensionItem = {
  id: number;
  code: string;
  name: string;
};

/** Dimensions not in the grouping come back as null. */
export type CostAggregateItem = {
  month: string | null;
  cost_center: string | null;
  project: string | null;
  category: string | null;
  total_amount: number;
};

export type AggregationDimension = "month" | "cost_center" | "project" | "category";

export type CostAggregateResponse = {
  group_by: AggregationDimension[];
  total_amount: number;
  items: CostAggregateItem[];
};

export type CostOverviewResponse = {
  total_cost: number;
  monthly_average: number;
  period_start: string;
  period_end: string;
  trend: CostAggregateItem[];
  by_cost_center: CostAggregateItem[];
  by_category: CostAggregateItem[];
};

export type WasteRankingItem = {
  cost_center: string;
  category: string;
  previous_period_total: number;
  current_period_total: number;
  estimated_waste: number;
  variation_percent: number;
};

export type WasteRankingResponse = {
  period_start: string;
  period_end: string;
  items: WasteRankingItem[];
};

export type AnomalyItem = {
  month: string;
  cost_center: string;
  category: string;
  amount: number;
  baseline_mean: number;
  baseline_std: number;
  z_score: number;
};

export type AnomalyDetectionResponse = {
  period_start: string;
  period_end: string;
  threshold_z: number;
  items: AnomalyItem[];
};

export type QuickWinOpportunity = {
  cost_center: string;
  category: string;
  period_total: number;
  monthly_average: number;
  trend_percent: number;
  volatility: number;
  opportunity_score: number;
  estimated_savings: number;
};

export type QuickWinsResponse = {
  period_start: string;
  period_end: string;
  target_reduction_percent: number;
  minimum_total: number;
  items: QuickWinOpportunity[];
};

export type ImpactRankingItem = {
  entity_id: number;
  entity_name: string;
  baseline_amount: number;
  projected_amount: number;
  estimated_savings: number;
  impact_percent: number;
};

export type SimulationResponse = {
  baseline_total: number;
  projected_total: number;
  estimated_savings: number;
  impact_percent: number;
  center_impact_ranking: ImpactRankingItem[];
  category_impact_ranking: ImpactRankingItem[];
};

export type SimulationComparisonScenario = {
  scenario_name: string;
  center_cuts: SimulationCutCenter[];
  category_cuts: SimulationCutCategory[];
};

export type SimulationComparisonItem = {
  scenario_name: string;
  baseline_total: number;
  projected_total: number;
  estimated_savings: number;
  impact_percent: number;
  rank: number;
};

export type SimulationComparisonResponse = {
  period_start: string;
  period_end: string;
  best_scenario: string | null;
  items: SimulationComparisonItem[];
};

export type BudgetMatrixCell = {
  /** null in totals over the period */
  month: string | null;
  planned_amount: number;
  actual_amount: number;
  variance_amount: number;
  variance_percent: number;
  status: BudgetVarianceItem["status"];
};

export type BudgetMatrixResponse = {
  period_start: string;
  period_end: string;
  tolerance_percent: number;
  months: string[];
  rows: Array<{ cost_center_id: number; cost_center: string; cells: BudgetMatrixCell[]; total: BudgetMatrixCell }>;
  month_totals: BudgetMatrixCell[];
  total: BudgetMatrixCell;
};

export type SimulationCutCenter = {
  cost_center_id: number;
  percent_cut: number;
  absolute_cut: number;
};

export type SimulationCutCategory = {
  category_id: number;
  percent_cut: number;
  absolute_cut: number;
};

export type BudgetVarianceStatus = "over_budget" | "on_track" | "under_budget";

export type BudgetVarianceItem = {
  cost_center_id: number;
  cost_center: string;
  planned_amount: number;
  actual_amount: number;
  variance_amount: number;
  variance_percent: number;
  status: BudgetVarianceStatus;
};

export type BudgetVarianceResponse = {
  period_start: string;
  period_end: string;
  tolerance_percent: number;
  total_planned: number;
  total_actual: number;
  total_variance: number;
  items: BudgetVarianceItem[];
};

export type ForecastModelInfo = {
  method: "damped_holt" | "mean" | "empty";
  alpha: number | null;
  beta: number | null;
  phi: number;
  sigma: number;
  history_months: number;
};

export type ForecastMonth = {
  month: string;
  actual: number | null;
  forecast: number | null;
  lower: number | null;
  upper: number | null;
  budget: number | null;
};

export type ProjectionStatus = "over_budget" | "on_track" | "under_budget" | "no_budget";

export type CenterProjection = {
  cost_center_id: number;
  cost_center: string;
  model: ForecastModelInfo;
  actual_to_date: number;
  projected_total: number;
  budget_total: number | null;
  projected_variance: number | null;
  projected_variance_percent: number | null;
  status: ProjectionStatus;
};

export type ClosingForecastResponse = {
  year: number;
  as_of_month: string | null;
  budget_comparable: boolean;
  method: "damped_holt_by_cost_center";
  months: ForecastMonth[];
  actual_to_date: number;
  forecast_remaining: number;
  projected_total: number;
  projected_lower: number;
  projected_upper: number;
  budget_total: number | null;
  budget_to_date: number | null;
  projected_variance: number | null;
  projected_variance_percent: number | null;
  by_cost_center: CenterProjection[];
};

export type CategoryVarianceDriver = {
  category_id: number;
  category: string;
  allocated_budget: number;
  actual_amount: number;
  variance_amount: number;
  share_of_variance: number;
};

export type MonthlyVariance = {
  month: string;
  planned_amount: number;
  actual_amount: number;
  variance_amount: number;
};

export type BudgetVarianceDriversResponse = {
  period_start: string;
  period_end: string;
  cost_center_ids: number[];
  cost_centers: string[];
  planned_amount: number;
  actual_amount: number;
  variance_amount: number;
  variance_percent: number | null;
  allocation_basis: "previous_period" | "current_mix";
  basis_period_start: string | null;
  basis_period_end: string | null;
  by_category: CategoryVarianceDriver[];
  by_month: MonthlyVariance[];
};

export type GoalSeekItem = {
  cost_center_id: number;
  cost_center: string;
  category_id: number;
  category: string;
  baseline_amount: number;
  growth_vs_previous: number;
  growth_cut: number;
  proportional_cut: number;
  cut_amount: number;
  cut_percent: number;
};

export type GoalSeekCenter = {
  cost_center_id: number;
  cost_center: string;
  baseline_amount: number;
  cut_amount: number;
  cut_percent: number;
};

export type GoalSeekResponse = {
  period_start: string;
  period_end: string;
  target_savings: number;
  max_cut_percent: number;
  achievable: boolean;
  achieved_savings: number;
  shortfall: number;
  max_achievable_savings: number;
  baseline_total: number;
  achieved_percent: number;
  items: GoalSeekItem[];
  by_center: GoalSeekCenter[];
};
