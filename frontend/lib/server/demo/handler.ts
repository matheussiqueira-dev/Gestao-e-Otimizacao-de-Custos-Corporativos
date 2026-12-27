/**
 * HTTP layer of the demo data source: validates requests with the same rules
 * as the FastAPI routes/Pydantic schemas and answers with the same JSON
 * contracts (including ErrorResponse status and code) from DemoEngine.
 */

import type { AggregationDimension } from "@/lib/types";

import { demoDataset } from "./dataset";
import { isIsoDate, lookbackStart, monthsBetween, todayIso } from "./dates";
import { type CostFilters, type Cut, DemoEngine, type DimensionScope, type ScenarioCuts } from "./engine";
import { closingForecast, goalSeek, varianceDrivers } from "./intelligence";
import { MAX_AMOUNT, MAX_DATE, MAX_ENTITY_ID, MAX_LIST_ITEMS, MAX_MATRIX_MONTHS, MIN_DATE } from "./limits";

const engine = new DemoEngine(demoDataset);

const VALID_GROUPS: readonly AggregationDimension[] = ["month", "cost_center", "project", "category"];
/** Issues reported per response, so that a hostile body cannot multiply its own size. */
export const MAX_ISSUES = 20;
/** Python int()/float() syntax: Number() would also take "0x10" and "". */
const LONE_SURROGATE = /\p{Surrogate}/u;
const INTEGER_TEXT = /^[+-]?\d+(\.0*)?$/;
const NUMBER_TEXT = /^[+-]?(\d+\.?\d*|\.\d+)(e[+-]?\d+)?$/i;
const TRUE_VALUES = new Set(["1", "on", "t", "true", "y", "yes"]);
const FALSE_VALUES = new Set(["0", "off", "f", "false", "n", "no"]);

type ValidationIssue = { loc: Array<string | number>; msg: string; type: string };

/** 422 with Pydantic-style details (code "validation_error"). */
class ValidationFailure extends Error {
  readonly issues: ValidationIssue[];

  constructor(issues: ValidationIssue[]) {
    super("validation_error");
    this.issues = issues.slice(0, MAX_ISSUES);
  }
}

/** HTTPException raised by the route dependencies (code "http_error"). */
class HttpFailure extends Error {
  constructor(
    readonly status: number,
    readonly detail: string
  ) {
    super(detail);
  }
}

function parseNumberText(raw: string, integer = false): number {
  const text = raw.trim();
  return (integer ? INTEGER_TEXT : NUMBER_TEXT).test(text) ? Number(text) : Number.NaN;
}

/** Bound violated by an ISO date, or null. */
function dateBoundIssue(value: string): Pick<ValidationIssue, "msg" | "type"> | null {
  if (value < MIN_DATE) {
    return { msg: `Input should be greater than or equal to ${MIN_DATE}`, type: "greater_than_equal" };
  }
  return value > MAX_DATE ? { msg: `Input should be less than or equal to ${MAX_DATE}`, type: "less_than_equal" } : null;
}

function errorBody(detail: unknown, code: string, requestId: string) {
  return { detail, request_id: requestId, code, details: null };
}

// --- Query parameter parsing (FastAPI semantics) ------------------------------

class QueryReader {
  readonly issues: ValidationIssue[] = [];

  constructor(private readonly params: URLSearchParams) {}

  private fail(name: string, msg: string, type: string) {
    this.issues.push({ loc: ["query", name], msg, type });
  }

  date(name: string, required: true): string;
  date(name: string, required: false): string | null;
  date(name: string, required: boolean): string | null {
    const raw = this.params.get(name);
    if (raw === null) {
      if (required) {
        this.fail(name, "Field required", "missing");
      }
      return null;
    }
    if (!isIsoDate(raw)) {
      this.fail(name, "Input should be a valid date", "date_from_datetime_parsing");
      return null;
    }
    const bound = dateBoundIssue(raw);
    if (bound) {
      this.fail(name, bound.msg, bound.type);
      return null;
    }
    return raw;
  }

  number(name: string, fallback: number, options: { min?: number; max?: number; integer?: boolean }): number {
    const raw = this.params.get(name);
    if (raw === null) {
      return fallback;
    }
    const value = parseNumberText(raw, options.integer);
    if (!Number.isFinite(value)) {
      this.fail(name, options.integer ? "Input should be a valid integer" : "Input should be a valid number", options.integer ? "int_parsing" : "float_parsing");
      return fallback;
    }
    if (options.min !== undefined && value < options.min) {
      this.fail(name, `Input should be greater than or equal to ${options.min}`, "greater_than_equal");
    }
    if (options.max !== undefined && value > options.max) {
      this.fail(name, `Input should be less than or equal to ${options.max}`, "less_than_equal");
    }
    return value;
  }

  optionalInteger(name: string, options: { min: number; max: number }): number | null {
    return this.params.has(name) ? this.number(name, 0, { ...options, integer: true }) : null;
  }

  boolean(name: string, fallback: boolean): boolean {
    const raw = this.params.get(name);
    if (raw === null) {
      return fallback;
    }
    const normalized = raw.trim().toLowerCase();
    if (TRUE_VALUES.has(normalized)) {
      return true;
    }
    if (FALSE_VALUES.has(normalized)) {
      return false;
    }
    this.fail(name, "Input should be a valid boolean", "bool_parsing");
    return fallback;
  }

  integerList(name: string): number[] {
    return this.params.getAll(name).flatMap((raw, index) => {
      const value = parseNumberText(raw, true);
      if (Number.isNaN(value)) {
        this.issues.push({ loc: ["query", name, index], msg: "Input should be a valid integer", type: "int_parsing" });
        return [];
      }
      if (value < 1 || value > MAX_ENTITY_ID) {
        this.issues.push({ loc: ["query", name, index], msg: `Input should be between 1 and ${MAX_ENTITY_ID}`, type: value < 1 ? "greater_than_equal" : "less_than_equal" });
        return [];
      }
      return [value];
    });
  }

  strings(name: string): string[] {
    return this.params.getAll(name);
  }

  assertValid() {
    if (this.issues.length > 0) {
      throw new ValidationFailure(this.issues);
    }
  }
}

function normalizeIds(values: number[]): number[] {
  const unique = [...new Set(values)].sort((a, b) => a - b);
  if (unique.length > MAX_LIST_ITEMS) {
    throw new HttpFailure(422, `Maximum number of ids per filter is ${MAX_LIST_ITEMS}`);
  }
  return unique;
}

function costFilters(start: string, end: string, centers: number[], projects: number[], categories: number[]): CostFilters {
  if (start > end) {
    throw new HttpFailure(400, "start_date must be <= end_date");
  }
  return {
    startDate: start,
    endDate: end,
    costCenterIds: normalizeIds(centers),
    projectIds: normalizeIds(projects),
    categoryIds: normalizeIds(categories)
  };
}

function dimensionScope(query: QueryReader): DimensionScope {
  return {
    costCenterIds: query.integerList("cost_center_ids"),
    projectIds: query.integerList("project_ids"),
    categoryIds: query.integerList("category_ids")
  };
}

/** build_dimension_scope: dedupe, sort and cap each id list. */
function normalizeScope(scope: DimensionScope): DimensionScope {
  return {
    costCenterIds: normalizeIds(scope.costCenterIds),
    projectIds: normalizeIds(scope.projectIds),
    categoryIds: normalizeIds(scope.categoryIds)
  };
}

function validateGroupBy(groupBy: string[]): AggregationDimension[] {
  if (groupBy.length === 0) {
    throw new HttpFailure(400, "group_by must include at least one dimension");
  }
  if (groupBy.length > VALID_GROUPS.length) {
    throw new HttpFailure(400, "group_by contains too many dimensions");
  }
  const invalid = groupBy.filter((item) => !VALID_GROUPS.includes(item as AggregationDimension));
  if (invalid.length > 0) {
    throw new HttpFailure(400, `Invalid group_by values: ${JSON.stringify(invalid)}`);
  }
  return [...new Set(groupBy)] as AggregationDimension[];
}

// --- Body parsing (Pydantic semantics) -------------------------------------

type BodyIssues = ValidationIssue[];

const ENTITY_ID = { integer: true, min: 1, max: MAX_ENTITY_ID };

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function readNumber(value: unknown, loc: BodyIssues[number]["loc"], issues: BodyIssues, options: { integer?: boolean; min?: number; max?: number }) {
  const parsed = typeof value === "number" ? value : typeof value === "string" ? parseNumberText(value, options.integer) : Number.NaN;
  if (!Number.isFinite(parsed) || (options.integer && !Number.isInteger(parsed))) {
    issues.push({ loc, msg: options.integer ? "Input should be a valid integer" : "Input should be a valid number", type: options.integer ? "int_type" : "float_type" });
    return 0;
  }
  if (options.min !== undefined && parsed < options.min) {
    issues.push({ loc, msg: `Input should be greater than or equal to ${options.min}`, type: "greater_than_equal" });
  }
  if (options.max !== undefined && parsed > options.max) {
    issues.push({ loc, msg: `Input should be less than or equal to ${options.max}`, type: "less_than_equal" });
  }
  return parsed;
}

function readDate(body: Record<string, unknown>, field: string, issues: BodyIssues): string {
  const value = body[field];
  if (value === undefined) {
    issues.push({ loc: ["body", field], msg: "Field required", type: "missing" });
    return "";
  }
  if (typeof value !== "string" || !isIsoDate(value)) {
    issues.push({ loc: ["body", field], msg: "Input should be a valid date", type: "date_from_datetime_parsing" });
    return "";
  }
  const bound = dateBoundIssue(value);
  if (bound) {
    issues.push({ loc: ["body", field], ...bound });
    return "";
  }
  return value;
}

/** The list when it is one and fits the item limit; otherwise reports the issue. */
function readList(value: unknown, loc: Array<string | number>, issues: BodyIssues): unknown[] {
  if (value === undefined) {
    return [];
  }
  if (!Array.isArray(value)) {
    issues.push({ loc, msg: "Input should be a valid list", type: "list_type" });
    return [];
  }
  if (value.length > MAX_LIST_ITEMS) {
    issues.push({ loc, msg: `List should have at most ${MAX_LIST_ITEMS} items after validation`, type: "too_long" });
    return [];
  }
  return value;
}

function readCuts(value: unknown, idField: "cost_center_id" | "category_id", loc: Array<string | number>, issues: BodyIssues): Cut[] {
  return readList(value, loc, issues).map((item, index) => {
    const itemLoc = [...loc, index];
    if (!isRecord(item)) {
      issues.push({ loc: itemLoc, msg: "Input should be a valid dictionary", type: "model_type" });
      return { id: 0, percentCut: 0, absoluteCut: 0 };
    }
    if (item[idField] === undefined) {
      issues.push({ loc: [...itemLoc, idField], msg: "Field required", type: "missing" });
    }
    return {
      id: item[idField] === undefined ? 0 : readNumber(item[idField], [...itemLoc, idField], issues, ENTITY_ID),
      percentCut: item.percent_cut === undefined ? 0 : readNumber(item.percent_cut, [...itemLoc, "percent_cut"], issues, { min: 0, max: 100 }),
      absoluteCut: item.absolute_cut === undefined ? 0 : readNumber(item.absolute_cut, [...itemLoc, "absolute_cut"], issues, { min: 0, max: MAX_AMOUNT })
    };
  });
}

/** Model validators shared by SimulationRequest and SimulationScenarioInput. */
function validateCuts(cuts: ScenarioCuts, loc: Array<string | number>, issues: BodyIssues) {
  const effective = (list: Cut[]) => list.some((cut) => cut.percentCut > 0 || cut.absoluteCut > 0);
  const duplicated = (list: Cut[]) => new Set(list.map((cut) => cut.id)).size !== list.length;
  const fail = (msg: string) => issues.push({ loc, msg: `Value error, ${msg}`, type: "value_error" });
  if (!(effective(cuts.centerCuts) || effective(cuts.categoryCuts))) {
    fail("At least one cut (center or category) must be provided.");
  } else if (duplicated(cuts.centerCuts)) {
    fail("center_cuts must not contain duplicate cost_center_id values.");
  } else if (duplicated(cuts.categoryCuts)) {
    fail("category_cuts must not contain duplicate category_id values.");
  }
}

function parseSimulationRequest(body: unknown) {
  const issues: BodyIssues = [];
  if (!isRecord(body)) {
    throw new ValidationFailure([{ loc: ["body"], msg: "Input should be a valid dictionary", type: "model_attributes_type" }]);
  }
  const startDate = readDate(body, "start_date", issues);
  const endDate = readDate(body, "end_date", issues);
  const cuts: ScenarioCuts = {
    centerCuts: readCuts(body.center_cuts, "cost_center_id", ["body", "center_cuts"], issues),
    categoryCuts: readCuts(body.category_cuts, "category_id", ["body", "category_cuts"], issues)
  };
  if (issues.length === 0) {
    if (startDate > endDate) {
      issues.push({ loc: ["body"], msg: "Value error, start_date must be <= end_date", type: "value_error" });
    } else {
      validateCuts(cuts, ["body"], issues);
    }
  }
  if (issues.length > 0) {
    throw new ValidationFailure(issues);
  }
  return { startDate, endDate, cuts };
}

function parseComparisonRequest(body: unknown) {
  const issues: BodyIssues = [];
  if (!isRecord(body)) {
    throw new ValidationFailure([{ loc: ["body"], msg: "Input should be a valid dictionary", type: "model_attributes_type" }]);
  }
  const startDate = readDate(body, "start_date", issues);
  const endDate = readDate(body, "end_date", issues);
  const rawScenarios = body.scenarios;
  const scenarios: Array<ScenarioCuts & { name: string }> = [];

  if (!Array.isArray(rawScenarios)) {
    issues.push({ loc: ["body", "scenarios"], msg: rawScenarios === undefined ? "Field required" : "Input should be a valid list", type: rawScenarios === undefined ? "missing" : "list_type" });
  } else if (rawScenarios.length < 2 || rawScenarios.length > 10) {
    issues.push({
      loc: ["body", "scenarios"],
      msg: rawScenarios.length < 2 ? "List should have at least 2 items after validation" : "List should have at most 10 items after validation",
      type: rawScenarios.length < 2 ? "too_short" : "too_long"
    });
  } else {
    rawScenarios.forEach((raw, index) => {
      const loc = ["body", "scenarios", index];
      if (!isRecord(raw)) {
        issues.push({ loc, msg: "Input should be a valid dictionary", type: "model_type" });
        return;
      }
      const name = raw.scenario_name;
      const before = issues.length;
      if (typeof name !== "string") {
        issues.push({ loc: [...loc, "scenario_name"], msg: name === undefined ? "Field required" : "Input should be a valid string", type: name === undefined ? "missing" : "string_type" });
      } else if (LONE_SURROGATE.test(name)) {
        issues.push({ loc: [...loc, "scenario_name"], msg: "Value error, scenario_name must be valid Unicode text", type: "value_error" });
      } else if ([...name].length < 3 || [...name].length > 80) {
        issues.push({ loc: [...loc, "scenario_name"], msg: "String should have between 3 and 80 characters", type: [...name].length < 3 ? "string_too_short" : "string_too_long" });
      }
      const cuts: ScenarioCuts = {
        centerCuts: readCuts(raw.center_cuts, "cost_center_id", [...loc, "center_cuts"], issues),
        categoryCuts: readCuts(raw.category_cuts, "category_id", [...loc, "category_cuts"], issues)
      };
      if (issues.length === before) {
        validateCuts(cuts, loc, issues);
      }
      scenarios.push({ name: typeof name === "string" ? name : "", ...cuts });
    });
  }

  if (issues.length === 0) {
    const names = scenarios.map((scenario) => scenario.name.trim().toLowerCase());
    if (startDate > endDate) {
      issues.push({ loc: ["body"], msg: "Value error, start_date must be <= end_date", type: "value_error" });
    } else if (new Set(names).size !== names.length) {
      issues.push({ loc: ["body"], msg: "Value error, scenarios must not contain duplicate scenario_name values.", type: "value_error" });
    }
  }
  if (issues.length > 0) {
    throw new ValidationFailure(issues);
  }
  return { startDate, endDate, scenarios };
}

function readIdList(value: unknown, loc: Array<string | number>, issues: BodyIssues): number[] {
  return readList(value, loc, issues).map((item, index) => readNumber(item, [...loc, index], issues, ENTITY_ID));
}

/** GoalSeekRequest: field constraints, then the start <= end model validator. */
function parseGoalSeekRequest(body: unknown) {
  const issues: BodyIssues = [];
  if (!isRecord(body)) {
    throw new ValidationFailure([{ loc: ["body"], msg: "Input should be a valid dictionary", type: "model_attributes_type" }]);
  }
  const startDate = readDate(body, "start_date", issues);
  const endDate = readDate(body, "end_date", issues);
  let targetSavings = 0;
  if (body.target_savings === undefined) {
    issues.push({ loc: ["body", "target_savings"], msg: "Field required", type: "missing" });
  } else {
    targetSavings = readNumber(body.target_savings, ["body", "target_savings"], issues, { max: MAX_AMOUNT });
    if (!(targetSavings > 0)) {
      issues.push({ loc: ["body", "target_savings"], msg: "Input should be greater than 0", type: "greater_than" });
    }
  }
  const maxCutPercent =
    body.max_cut_percent === undefined ? 20 : readNumber(body.max_cut_percent, ["body", "max_cut_percent"], issues, { min: 1, max: 60 });
  const costCenterIds = readIdList(body.cost_center_ids, ["body", "cost_center_ids"], issues);
  const protectedCategoryIds = readIdList(body.protected_category_ids, ["body", "protected_category_ids"], issues);
  if (issues.length === 0 && startDate > endDate) {
    issues.push({ loc: ["body"], msg: "Value error, start_date must be <= end_date", type: "value_error" });
  }
  if (issues.length > 0) {
    throw new ValidationFailure(issues);
  }
  return { startDate, endDate, targetSavings, maxCutPercent, costCenterIds, protectedCategoryIds };
}

// --- Routing -------------------------------------------------------------------

function handleGet(route: string, params: URLSearchParams): unknown {
  const query = new QueryReader(params);

  switch (route) {
    case "dimensions/cost-centers":
      return engine.listDimension("cost_centers");
    case "dimensions/projects":
      return engine.listDimension("projects");
    case "dimensions/categories":
      return engine.listDimension("categories");
    case "costs/date-range":
      return engine.dateRange();
    case "costs/overview":
    case "costs/aggregate": {
      const start = query.date("start_date", true);
      const end = query.date("end_date", true);
      const groupBy = params.has("group_by") ? query.strings("group_by") : ["month"];
      const centers = query.integerList("cost_center_ids");
      const projects = query.integerList("project_ids");
      const categories = query.integerList("category_ids");
      query.assertValid();
      if (route === "costs/overview") {
        return engine.overview(costFilters(start, end, centers, projects, categories));
      }
      const dimensions = validateGroupBy(groupBy);
      return engine.aggregate(costFilters(start, end, centers, projects, categories), dimensions);
    }
    case "waste/ranking": {
      const end = query.date("end_date", false) ?? todayIso();
      const lookback = query.number("lookback_months", 3, { min: 1, max: 12, integer: true });
      const topN = query.number("top_n", 10, { min: 1, max: 50, integer: true });
      const scope = dimensionScope(query);
      query.assertValid();
      return engine.wasteRanking(lookbackStart(end, lookback), end, topN, normalizeScope(scope));
    }
    case "anomalies/detect": {
      const end = query.date("end_date", false) ?? todayIso();
      const lookback = query.number("lookback_months", 12, { min: 3, max: 36, integer: true });
      const thresholdZ = query.number("threshold_z", 2, { min: 1, max: 6 });
      const topN = query.number("top_n", 20, { min: 1, max: 100, integer: true });
      const scope = dimensionScope(query);
      query.assertValid();
      return engine.detectAnomalies(lookbackStart(end, lookback), end, thresholdZ, topN, normalizeScope(scope));
    }
    case "opportunities/quick-wins": {
      const end = query.date("end_date", false) ?? todayIso();
      const lookback = query.number("lookback_months", 6, { min: 2, max: 24, integer: true });
      const target = query.number("target_reduction_percent", 8, { min: 1, max: 30 });
      const minimum = query.number("minimum_total", 10000, { min: 1000, max: MAX_AMOUNT });
      const topN = query.number("top_n", 10, { min: 1, max: 50, integer: true });
      const scope = dimensionScope(query);
      query.assertValid();
      return engine.quickWins(lookbackStart(end, lookback), end, target, minimum, topN, normalizeScope(scope));
    }
    case "forecast/closing": {
      const asOf = query.date("as_of", false);
      const scope = dimensionScope(query);
      query.assertValid();
      return closingForecast(engine, asOf, normalizeScope(scope));
    }
    case "budgets/variance/drivers": {
      const start = query.date("start_date", true);
      const end = query.date("end_date", true);
      const centers = query.integerList("cost_center_ids");
      query.assertValid();
      const filters = costFilters(start, end, centers, [], []);
      return varianceDrivers(engine, start, end, filters.costCenterIds);
    }
    case "budgets/matrix": {
      const start = query.date("start_date", true);
      const end = query.date("end_date", true);
      const centers = query.integerList("cost_center_ids");
      const tolerance = query.number("tolerance_percent", 3, { min: 0, max: 30 });
      query.assertValid();
      const filters = costFilters(start, end, centers, [], []);
      if (monthsBetween(start, end) > MAX_MATRIX_MONTHS) {
        throw new HttpFailure(422, `The period must have at most ${MAX_MATRIX_MONTHS} months`);
      }
      return engine.budgetMatrix(start, end, filters.costCenterIds, tolerance);
    }
    case "budgets/variance": {
      const start = query.date("start_date", true);
      const end = query.date("end_date", true);
      const centers = query.integerList("cost_center_ids");
      const tolerance = query.number("tolerance_percent", 3, { min: 0, max: 30 });
      const includeOnTrack = query.boolean("include_on_track", true);
      const topN = query.optionalInteger("top_n", { min: 1, max: 100 });
      query.assertValid();
      const filters = costFilters(start, end, centers, [], []);
      return engine.budgetVariance(start, end, filters.costCenterIds, tolerance, includeOnTrack, topN);
    }
    default:
      throw new HttpFailure(404, "Not Found");
  }
}

function handlePost(route: string, body: unknown): unknown {
  switch (route) {
    case "simulations/run": {
      const { startDate, endDate, cuts } = parseSimulationRequest(body);
      return engine.simulate(startDate, endDate, cuts);
    }
    case "simulations/compare": {
      const { startDate, endDate, scenarios } = parseComparisonRequest(body);
      return engine.compare(startDate, endDate, scenarios);
    }
    case "simulations/goal-seek":
      return goalSeek(engine, parseGoalSeekRequest(body));
    default:
      throw new HttpFailure(404, "Not Found");
  }
}

/** Answers an allowlisted /api/v1 route from the demo dataset. `body` is the raw POST text. */
export function handleDemoRequest(method: "GET" | "POST", route: string, params: URLSearchParams, body?: string): Response {
  const requestId = crypto.randomUUID();
  const headers = { "Cache-Control": "no-store", "X-Request-ID": requestId, "X-Data-Source": "demo" };
  try {
    let payload: unknown;
    if (method === "GET") {
      payload = handleGet(route, params);
    } else {
      let parsed: unknown;
      try {
        parsed = JSON.parse(body ?? "");
      } catch {
        throw new ValidationFailure([{ loc: ["body"], msg: "JSON decode error", type: "json_invalid" }]);
      }
      payload = handlePost(route, parsed);
    }
    return Response.json(payload, { headers });
  } catch (error) {
    if (error instanceof ValidationFailure) {
      return Response.json(errorBody(error.issues, "validation_error", requestId), { status: 422, headers });
    }
    if (error instanceof HttpFailure) {
      return Response.json(errorBody(error.detail, "http_error", requestId), { status: error.status, headers });
    }
    console.error("Demo engine failure", error);
    return Response.json(errorBody("Internal server error", "internal_error", requestId), { status: 500, headers });
  }
}
