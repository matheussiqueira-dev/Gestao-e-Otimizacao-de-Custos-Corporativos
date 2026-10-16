"use client";

import { EmptyState } from "@/components/ui";
import { formatCompactPercent } from "@/lib/format";

import { clampPercent, type CutFields, MAX_PERCENT_CUT, sanitizeAmount } from "../scenario-logic";

type CutEditorProps<T extends CutFields> = {
  cuts: T[];
  getId: (cut: T) => number;
  getName: (id: number) => string;
  onChange: (next: T[]) => void;
  /** Prefix for input ids, unique per editor on the page. */
  idPrefix: string;
  labels: { percent: string; absolute: string };
  empty: { title: string; description: string };
};

/** Percent and absolute cut controls for a list of centers or categories. */
export function CutEditor<T extends CutFields>({ cuts, getId, getName, onChange, idPrefix, labels, empty }: CutEditorProps<T>) {
  if (cuts.length === 0) {
    return <EmptyState title={empty.title}>{empty.description}</EmptyState>;
  }

  const update = (id: number, patch: Partial<CutFields>) =>
    onChange(cuts.map((cut) => (getId(cut) === id ? { ...cut, ...patch } : cut)));

  return (
    <ul className="cut-list plain-list">
      {cuts.map((cut) => {
        const id = getId(cut);
        const name = getName(id);
        return (
          <li className="cut-item" key={id}>
            <div className="cut-item-head">
              <strong>{name}</strong>
              <button
                className="button"
                type="button"
                aria-label={`Remover ${name}`}
                onClick={() => onChange(cuts.filter((item) => getId(item) !== id))}
              >
                Remover
              </button>
            </div>

            <div className="field">
              <label htmlFor={`${idPrefix}-percent-${id}`}>{labels.percent}</label>
              <div className="range-shell">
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
              <label htmlFor={`${idPrefix}-absolute-${id}`}>{labels.absolute}</label>
              <input
                id={`${idPrefix}-absolute-${id}`}
                type="number"
                inputMode="decimal"
                min={0}
                step={500}
                value={cut.absolute_cut}
                onChange={(event) => update(id, { absolute_cut: sanitizeAmount(event.target.value) })}
              />
            </div>
          </li>
        );
      })}
    </ul>
  );
}
