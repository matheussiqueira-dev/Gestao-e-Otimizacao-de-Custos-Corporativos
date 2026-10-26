import type { DimensionItem } from "@/lib/types";

import raw from "./dataset.json";
import { isIsoDate } from "./dates";
import type { DemoDataset } from "./engine";

const isInteger = (value: unknown): value is number => Number.isInteger(value);

function parseDimensions(value: unknown, name: string): DimensionItem[] {
  if (!Array.isArray(value) || !value.every((item) => isInteger(item?.id) && typeof item?.code === "string" && typeof item?.name === "string")) {
    throw new Error(`Invalid demo dataset: ${name}`);
  }
  return value as DimensionItem[];
}

/** Validates the exported snapshot once at load, so a malformed export fails loudly. */
export function parseDataset(input: unknown): DemoDataset {
  const data = input as Record<string, unknown>;
  const costEntries = data?.cost_entries;
  const budgetEntries = data?.budget_entries;
  const validCost = (row: unknown) =>
    Array.isArray(row) && row.length === 5 && isInteger(row[0]) && isInteger(row[1]) && isInteger(row[2]) && typeof row[3] === "string" && isIsoDate(row[3]) && isInteger(row[4]);
  const validBudget = (row: unknown) =>
    Array.isArray(row) &&
    row.length === 4 &&
    (row[0] === null || isInteger(row[0])) &&
    (row[1] === null || isInteger(row[1])) &&
    typeof row[2] === "string" &&
    isIsoDate(row[2]) &&
    isInteger(row[3]);

  if (!Array.isArray(costEntries) || !costEntries.every(validCost)) {
    throw new Error("Invalid demo dataset: cost_entries");
  }
  if (!Array.isArray(budgetEntries) || !budgetEntries.every(validBudget)) {
    throw new Error("Invalid demo dataset: budget_entries");
  }
  return {
    cost_centers: parseDimensions(data.cost_centers, "cost_centers"),
    projects: parseDimensions(data.projects, "projects"),
    categories: parseDimensions(data.categories, "categories"),
    cost_entries: costEntries as DemoDataset["cost_entries"],
    budget_entries: budgetEntries as DemoDataset["budget_entries"]
  };
}

export const demoDataset = parseDataset(raw);
