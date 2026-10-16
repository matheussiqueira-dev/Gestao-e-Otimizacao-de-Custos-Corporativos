"use client";

import { useEffect, useState } from "react";

import type { Dimensions } from "@/lib/reference-data";
import type { DimensionItem } from "@/lib/types";

import { type DashboardFilters, parseIdParam } from "../filters";

type DashboardFiltersFormProps = {
  draft: DashboardFilters;
  dimensions: Dimensions;
  dimensionsLoading: boolean;
  busy: boolean;
  onEdit: (patch: Partial<DashboardFilters>) => void;
  onApply: () => void;
  onReset: () => void;
};

type DimensionSelectProps = {
  id: string;
  label: string;
  allLabel: string;
  value: number | "";
  items: DimensionItem[];
  disabled: boolean;
  onChange: (value: number | "") => void;
};

function DimensionSelect({ id, label, allLabel, value, items, disabled, onChange }: DimensionSelectProps) {
  return (
    <div className="field">
      <label htmlFor={id}>{label}</label>
      <select id={id} value={value} disabled={disabled} onChange={(event) => onChange(parseIdParam(event.target.value))}>
        <option value="">{allLabel}</option>
        {items.map((item) => (
          <option key={item.id} value={item.id}>
            {item.name}
          </option>
        ))}
      </select>
    </div>
  );
}

function useShareLink() {
  const [feedback, setFeedback] = useState<string | null>(null);

  useEffect(() => {
    if (!feedback) {
      return;
    }
    const timer = setTimeout(() => setFeedback(null), 2500);
    return () => clearTimeout(timer);
  }, [feedback]);

  const share = async () => {
    try {
      await navigator.clipboard.writeText(window.location.href);
      setFeedback("Link copiado.");
    } catch {
      setFeedback("Não foi possível copiar o link.");
    }
  };

  return { feedback, share };
}

export function DashboardFiltersForm({
  draft,
  dimensions,
  dimensionsLoading,
  busy,
  onEdit,
  onApply,
  onReset
}: DashboardFiltersFormProps) {
  const { feedback, share } = useShareLink();

  return (
    <form
      id="filtros-dashboard"
      className="filters-grid"
      aria-label="Filtros do dashboard"
      onSubmit={(event) => {
        event.preventDefault();
        onApply();
      }}
    >
      <div className="field">
        <label htmlFor="dashboard-start-date">Data inicial</label>
        <input
          id="dashboard-start-date"
          type="date"
          value={draft.startDate}
          onChange={(event) => onEdit({ startDate: event.target.value })}
        />
      </div>

      <div className="field">
        <label htmlFor="dashboard-end-date">Data final</label>
        <input id="dashboard-end-date" type="date" value={draft.endDate} onChange={(event) => onEdit({ endDate: event.target.value })} />
      </div>

      <DimensionSelect
        id="dashboard-center"
        label="Centro de custo"
        allLabel="Todos"
        value={draft.centerId}
        items={dimensions.centers}
        disabled={dimensionsLoading}
        onChange={(centerId) => onEdit({ centerId })}
      />
      <DimensionSelect
        id="dashboard-project"
        label="Projeto"
        allLabel="Todos"
        value={draft.projectId}
        items={dimensions.projects}
        disabled={dimensionsLoading}
        onChange={(projectId) => onEdit({ projectId })}
      />
      <DimensionSelect
        id="dashboard-category"
        label="Categoria"
        allLabel="Todas"
        value={draft.categoryId}
        items={dimensions.categories}
        disabled={dimensionsLoading}
        onChange={(categoryId) => onEdit({ categoryId })}
      />

      <div className="filters-actions">
        <button type="submit" className="button button-primary" disabled={busy}>
          Aplicar filtros
        </button>
        <button type="button" className="button" onClick={onReset}>
          Limpar
        </button>
        <button type="button" className="button button-secondary" onClick={share}>
          Compartilhar visão
        </button>
        <p className="helper-text" role="status" aria-live="polite">
          {feedback}
        </p>
      </div>
    </form>
  );
}
