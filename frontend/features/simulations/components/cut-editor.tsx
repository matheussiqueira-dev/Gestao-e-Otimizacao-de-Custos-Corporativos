"use client";

import { type ReactNode, useState } from "react";

import { formatCompactPercent } from "@/lib/format";
import type { DimensionItem } from "@/lib/types";

import { clampPercent, type CutFields, MAX_PERCENT_CUT, sanitizeAmount } from "../scenario-logic";

type CutEditorProps<T extends CutFields> = {
  cuts: T[];
  items: DimensionItem[];
  getId: (cut: T) => number;
  create: (id: number) => T;
  onChange: (next: T[]) => void;
  /** Prefix for input ids, unique per editor on the page. */
  idPrefix: string;
  addLabel: string;
  addButton: string;
  empty: ReactNode;
};

/** Percent and absolute cuts for a list of centers or categories. */
export function CutEditor<T extends CutFields>({ cuts, items, getId, create, onChange, idPrefix, addLabel, addButton, empty }: CutEditorProps<T>) {
  const [picked, setPicked] = useState<number | null>(null);
  const available = items.filter((item) => !cuts.some((cut) => getId(cut) === item.id));
  const selected = available.find((item) => item.id === picked) ?? available[0];

  const update = (id: number, patch: Partial<CutFields>) => onChange(cuts.map((cut) => (getId(cut) === id ? { ...cut, ...patch } : cut)));

  return (
    <>
      <div className="form-row">
        <div className="field">
          <label htmlFor={`${idPrefix}-add`}>{addLabel}</label>
          <select
            id={`${idPrefix}-add`}
            value={selected?.id ?? ""}
            disabled={!selected}
            onChange={(event) => setPicked(Number(event.target.value))}
          >
            {!selected && <option value="">{items.length === 0 ? "Carregando" : "Todos já adicionados"}</option>}
            {available.map((item) => (
              <option key={item.id} value={item.id}>
                {item.name}
              </option>
            ))}
          </select>
        </div>
        <button type="button" className="button" disabled={!selected} onClick={() => selected && onChange([...cuts, create(selected.id)])}>
          {addButton}
        </button>
      </div>

      {cuts.length === 0 ? (
        <p className="note" style={{ marginTop: 12 }}>
          {empty}
        </p>
      ) : (
        <ul className="cut-list" style={{ marginTop: 12 }}>
          {cuts.map((cut) => {
            const id = getId(cut);
            const name = items.find((item) => item.id === id)?.name ?? `Item ${id}`;
            return (
              <li className="cut-item" key={id}>
                <strong>{name}</strong>
                <button type="button" className="button-link" aria-label={`Remover ${name}`} onClick={() => onChange(cuts.filter((item) => getId(item) !== id))}>
                  Remover
                </button>
                <div className="field">
                  <label htmlFor={`${idPrefix}-percent-${id}`}>
                    Corte percentual<span className="sr-only"> de {name}</span>
                  </label>
                  <div className="range">
                    <input
                      id={`${idPrefix}-percent-${id}`}
                      type="range"
                      min={0}
                      max={MAX_PERCENT_CUT}
                      step={1}
                      value={cut.percent_cut}
                      aria-valuetext={formatCompactPercent(cut.percent_cut)}
                      onChange={(event) => update(id, { percent_cut: clampPercent(event.target.value) })}
                    />
                    <output htmlFor={`${idPrefix}-percent-${id}`}>{formatCompactPercent(cut.percent_cut)}</output>
                  </div>
                </div>
                <div className="field">
                  <label htmlFor={`${idPrefix}-absolute-${id}`}>
                    Corte absoluto (R$)<span className="sr-only"> de {name}</span>
                  </label>
                  <input
                    id={`${idPrefix}-absolute-${id}`}
                    type="number"
                    inputMode="decimal"
                    min={0}
                    step="any"
                    value={cut.absolute_cut}
                    onChange={(event) => update(id, { absolute_cut: sanitizeAmount(event.target.value) })}
                  />
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </>
  );
}
