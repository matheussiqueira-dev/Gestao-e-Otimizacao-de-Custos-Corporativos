import type { DimensionItem, SimulationComparisonScenario, SimulationCutCategory, SimulationCutCenter } from "@/lib/types";
import { SCENARIO_NAME_MAX_LENGTH, SCENARIO_NAME_MIN_LENGTH, type SavedScenario } from "@/lib/scenario-storage";

export type CutFields = { percent_cut: number; absolute_cut: number };

export type ScenarioCuts = {
  centerCuts: SimulationCutCenter[];
  categoryCuts: SimulationCutCategory[];
};

export const MAX_PERCENT_CUT = 60;
/** API limit of POST /simulations/compare. */
export const MAX_COMPARED_SCENARIOS = 10;

/** A scenario only counts as configured when at least one cut actually reduces cost. */
export function hasEffectiveCuts({ centerCuts, categoryCuts }: ScenarioCuts): boolean {
  return [...centerCuts, ...categoryCuts].some((cut) => cut.percent_cut > 0 || cut.absolute_cut > 0);
}

/** Non-negative, finite amount from a free-form numeric input. */
export function sanitizeAmount(raw: string | number): number {
  const value = typeof raw === "number" ? raw : Number(raw);
  return Number.isFinite(value) && value > 0 ? value : 0;
}

export function clampPercent(raw: string | number): number {
  return Math.min(MAX_PERCENT_CUT, sanitizeAmount(raw));
}

/** Identity of the inputs that produced a result, used to flag stale results. */
export function simulationInputsKey(window: { startDate: string; endDate: string }, cuts: ScenarioCuts): string {
  return JSON.stringify([window.startDate, window.endDate, cuts.centerCuts, cuts.categoryCuts]);
}

export type TemplateMode = "conservative" | "aggressive";

const TEMPLATE_PERCENTS: Record<TemplateMode, { center: number; category: number }> = {
  conservative: { center: 6, category: 4 },
  aggressive: { center: 12, category: 10 }
};

export function buildTemplateCuts(mode: TemplateMode, centers: DimensionItem[], categories: DimensionItem[]): ScenarioCuts {
  const percents = TEMPLATE_PERCENTS[mode];
  return {
    centerCuts: centers.slice(0, 2).map((center) => ({ cost_center_id: center.id, percent_cut: percents.center, absolute_cut: 0 })),
    categoryCuts: categories
      .slice(0, 2)
      .map((category) => ({ category_id: category.id, percent_cut: percents.category, absolute_cut: 0 }))
  };
}

/**
 * Builds the comparison payload. The API rejects names shorter than the minimum,
 * longer than the maximum or repeated (case-insensitive), so every scenario gets
 * a valid, unique label; the current scenario, when included, comes first.
 */
export function buildComparisonScenarios(input: {
  saved: SavedScenario[];
  selectedIds: string[];
  current: (ScenarioCuts & { name: string }) | null;
}): SimulationComparisonScenario[] {
  const usedNames = new Set<string>();
  const reserveName = (rawName: string, fallback: string, firstCollisionLabel: string) => {
    const trimmed = rawName.trim();
    // Leaves room for the " (n)" suffix within the maximum length.
    const base = (trimmed.length >= SCENARIO_NAME_MIN_LENGTH ? trimmed : fallback).slice(0, SCENARIO_NAME_MAX_LENGTH - 10);
    let candidate = base;
    for (let attempt = 1; usedNames.has(candidate.toLowerCase()); attempt += 1) {
      candidate = `${base} (${attempt === 1 ? firstCollisionLabel : attempt + 1})`;
    }
    usedNames.add(candidate.toLowerCase());
    return candidate;
  };

  // Saved names are reserved first, so a colliding current name becomes "<name> (Atual)".
  const scenarios: SimulationComparisonScenario[] = input.saved
    .filter((scenario) => input.selectedIds.includes(scenario.id))
    .map((scenario, index) => ({
      scenario_name: reserveName(scenario.name, `Cenário salvo ${index + 1}`, "2"),
      center_cuts: scenario.centerCuts,
      category_cuts: scenario.categoryCuts
    }));
  if (input.current) {
    scenarios.unshift({
      scenario_name: reserveName(input.current.name, "Cenário atual", "Atual"),
      center_cuts: input.current.centerCuts,
      category_cuts: input.current.categoryCuts
    });
  }
  return scenarios;
}
