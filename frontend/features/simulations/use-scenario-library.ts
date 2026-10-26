"use client";

import { useCallback, useEffect, useMemo, useState, useSyncExternalStore } from "react";

import {
  deleteScenario,
  getServerScenariosSnapshot,
  listSavedScenarios,
  saveScenario,
  SCENARIO_NAME_MIN_LENGTH,
  subscribeToScenarios
} from "@/lib/scenario-storage";

import { hasEffectiveCuts, type ScenarioCuts } from "./scenario-logic";

const FEEDBACK_TIMEOUT_MS = 2800;

/** Scenarios saved in this browser (synced across tabs) plus the comparison selection. */
export function useScenarioLibrary() {
  const scenarios = useSyncExternalStore(subscribeToScenarios, listSavedScenarios, getServerScenariosSnapshot);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [feedback, setFeedback] = useState<string | null>(null);

  // Drops ids of scenarios deleted here or in another tab.
  const activeSelectedIds = useMemo(
    () => selectedIds.filter((id) => scenarios.some((scenario) => scenario.id === id)),
    [scenarios, selectedIds]
  );

  useEffect(() => {
    if (!feedback) {
      return;
    }
    const timer = setTimeout(() => setFeedback(null), FEEDBACK_TIMEOUT_MS);
    return () => clearTimeout(timer);
  }, [feedback]);

  const save = useCallback((input: ScenarioCuts & { name: string; startDate: string; endDate: string }) => {
    const name = input.name.trim();
    if (name.length < SCENARIO_NAME_MIN_LENGTH) {
      setFeedback(`Defina um nome com pelo menos ${SCENARIO_NAME_MIN_LENGTH} caracteres para salvar o cenário.`);
      return;
    }
    if (!hasEffectiveCuts(input)) {
      setFeedback("Defina ao menos um corte maior que zero antes de salvar.");
      return;
    }
    try {
      saveScenario({ ...input, name });
      setFeedback(`Cenário "${name}" salvo.`);
    } catch {
      setFeedback("Não foi possível salvar: o armazenamento do navegador está indisponível ou cheio.");
    }
  }, []);

  const remove = useCallback((id: string) => {
    try {
      deleteScenario(id);
      setFeedback("Cenário removido.");
    } catch {
      setFeedback("Não foi possível remover: o armazenamento do navegador está indisponível.");
    }
  }, []);

  const toggleSelection = useCallback((id: string) => {
    setSelectedIds((current) => (current.includes(id) ? current.filter((item) => item !== id) : [...current, id]));
  }, []);

  return {
    scenarios,
    selectedIds: activeSelectedIds,
    feedback,
    notify: setFeedback,
    save,
    remove,
    toggleSelection
  };
}
