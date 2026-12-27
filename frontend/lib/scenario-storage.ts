import { isIsoDate } from "@/lib/server/demo/dates";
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
export const MAX_SAVED_SCENARIOS = 12;

/** The library is full; saving never deletes an older scenario. */
export class ScenarioLimitError extends Error {}

function isBrowser() {
  return typeof window !== "undefined";
}

function isCutList(value: unknown, idField: "cost_center_id" | "category_id"): boolean {
  return (
    Array.isArray(value) &&
    value.every((item: unknown) => {
      const cut = (item ?? {}) as Record<string, unknown>;
      return Number.isInteger(cut[idField]) && Number.isFinite(cut.percent_cut) && Number.isFinite(cut.absolute_cut);
    })
  );
}

function isSavedScenario(value: unknown): value is SavedScenario {
  if (!value || typeof value !== "object") {
    return false;
  }
  const item = value as Partial<SavedScenario>;
  return (
    typeof item.id === "string" &&
    typeof item.name === "string" &&
    item.name.length <= SCENARIO_NAME_MAX_LENGTH &&
    typeof item.createdAt === "string" &&
    typeof item.startDate === "string" &&
    isIsoDate(item.startDate) &&
    typeof item.endDate === "string" &&
    isIsoDate(item.endDate) &&
    isCutList(item.centerCuts, "cost_center_id") &&
    isCutList(item.categoryCuts, "category_id")
  );
}

function createScenarioId(): string {
  // crypto.randomUUID only exists in secure contexts (HTTPS or localhost).
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID();
  }
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

const EMPTY_SCENARIOS: SavedScenario[] = [];
const listeners = new Set<() => void>();
// Snapshot cache keyed by the raw payload: useSyncExternalStore requires a
// stable reference while the stored value is unchanged.
let cachedRaw: string | null | undefined;
let cachedScenarios: SavedScenario[] = EMPTY_SCENARIOS;

function readRaw(): string | null {
  try {
    return window.localStorage.getItem(STORAGE_KEY);
  } catch {
    // Storage blocked (privacy mode, disabled cookies).
    return null;
  }
}

function parseScenarios(raw: string | null): SavedScenario[] {
  if (!raw) {
    return EMPTY_SCENARIOS;
  }
  try {
    const parsed: unknown = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter(isSavedScenario) : EMPTY_SCENARIOS;
  } catch {
    // Corrupted payload.
    return EMPTY_SCENARIOS;
  }
}

function writeScenarios(scenarios: SavedScenario[]) {
  // Throws when storage is blocked or full; callers surface the failure.
  window.localStorage.setItem(STORAGE_KEY, JSON.stringify(scenarios));
  listeners.forEach((listener) => listener());
}

export function listSavedScenarios(): SavedScenario[] {
  if (!isBrowser()) {
    return EMPTY_SCENARIOS;
  }

  const raw = readRaw();
  if (raw !== cachedRaw) {
    cachedRaw = raw;
    cachedScenarios = parseScenarios(raw);
  }
  return cachedScenarios;
}

/** Server and hydration snapshot: storage is only read after hydration. */
export function getServerScenariosSnapshot(): SavedScenario[] {
  return EMPTY_SCENARIOS;
}

/** Notifies on writes from this tab and on `storage` events from other tabs. */
export function subscribeToScenarios(listener: () => void): () => void {
  listeners.add(listener);
  const onStorage = (event: StorageEvent) => {
    if (event.key === STORAGE_KEY || event.key === null) {
      listener();
    }
  };
  window.addEventListener("storage", onStorage);
  return () => {
    listeners.delete(listener);
    window.removeEventListener("storage", onStorage);
  };
}

export function saveScenario(scenario: Omit<SavedScenario, "id" | "createdAt">): SavedScenario[] {
  const current = listSavedScenarios();
  const nextItem: SavedScenario = {
    ...scenario,
    id: createScenarioId(),
    createdAt: new Date().toISOString()
  };

  if (current.length >= MAX_SAVED_SCENARIOS) {
    throw new ScenarioLimitError();
  }
  const next = [nextItem, ...current];
  writeScenarios(next);
  return next;
}

export function deleteScenario(id: string): SavedScenario[] {
  const next = listSavedScenarios().filter((item) => item.id !== id);
  writeScenarios(next);
  return next;
}
