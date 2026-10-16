import { SimulationCutCategory, SimulationCutCenter } from "@/lib/types";

const STORAGE_KEY = "costintel.saved-scenarios";

export type SavedScenario = {
  id: string;
  name: string;
  createdAt: string;
  startDate: string;
  endDate: string;
  centerCuts: SimulationCutCenter[];
  categoryCuts: SimulationCutCategory[];
};

export const SCENARIO_NAME_MIN_LENGTH = 3;
export const SCENARIO_NAME_MAX_LENGTH = 80;

function isBrowser() {
  return typeof window !== "undefined";
}

function isSavedScenario(value: unknown): value is SavedScenario {
  if (!value || typeof value !== "object") {
    return false;
  }
  const item = value as Partial<SavedScenario>;
  return (
    typeof item.id === "string" &&
    typeof item.name === "string" &&
    typeof item.startDate === "string" &&
    typeof item.endDate === "string" &&
    Array.isArray(item.centerCuts) &&
    Array.isArray(item.categoryCuts)
  );
}

function createScenarioId(): string {
  // crypto.randomUUID only exists in secure contexts (HTTPS or localhost).
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID();
  }
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

function writeScenarios(scenarios: SavedScenario[]) {
  // Throws when storage is blocked or full; callers surface the failure.
  window.localStorage.setItem(STORAGE_KEY, JSON.stringify(scenarios));
}

export function listSavedScenarios(): SavedScenario[] {
  if (!isBrowser()) {
    return [];
  }

  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) {
      return [];
    }
    const parsed: unknown = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter(isSavedScenario) : [];
  } catch {
    // Storage blocked (privacy mode, disabled cookies) or corrupted payload.
    return [];
  }
}

export function saveScenario(scenario: Omit<SavedScenario, "id" | "createdAt">): SavedScenario[] {
  const current = listSavedScenarios();
  const nextItem: SavedScenario = {
    ...scenario,
    id: createScenarioId(),
    createdAt: new Date().toISOString()
  };

  const next = [nextItem, ...current].slice(0, 12);
  writeScenarios(next);
  return next;
}

export function deleteScenario(id: string): SavedScenario[] {
  const next = listSavedScenarios().filter((item) => item.id !== id);
  writeScenarios(next);
  return next;
}
