import { beforeEach, describe, expect, it, vi } from "vitest";

import { deleteScenario, listSavedScenarios, MAX_SAVED_SCENARIOS, saveScenario, ScenarioLimitError } from "@/lib/scenario-storage";

const scenario = (name: string) => ({ name, startDate: "2025-01-01", endDate: "2025-01-31", centerCuts: [], categoryCuts: [] });

describe("saved scenarios", () => {
  beforeEach(() => {
    const store = new Map<string, string>();
    vi.stubGlobal("window", {
      localStorage: { getItem: (key: string) => store.get(key) ?? null, setItem: (key: string, value: string) => store.set(key, value) }
    });
    return () => vi.unstubAllGlobals();
  });

  it("refuses to save past the limit instead of deleting the oldest scenario", () => {
    for (let index = 1; index <= MAX_SAVED_SCENARIOS; index += 1) {
      saveScenario(scenario(`Plano ${index}`));
    }

    expect(() => saveScenario(scenario("Mais um"))).toThrow(ScenarioLimitError);
    expect(listSavedScenarios()).toHaveLength(MAX_SAVED_SCENARIOS);
    expect(listSavedScenarios().at(-1)?.name).toBe("Plano 1");

    deleteScenario(listSavedScenarios()[0].id);
    expect(saveScenario(scenario("Mais um"))[0].name).toBe("Mais um");
  });

  it("ignores corrupted entries", () => {
    window.localStorage.setItem("costintel.saved-scenarios", JSON.stringify([{ id: "x" }, null]));
    expect(listSavedScenarios()).toEqual([]);
    window.localStorage.setItem("costintel.saved-scenarios", "{");
    expect(listSavedScenarios()).toEqual([]);
  });
});
