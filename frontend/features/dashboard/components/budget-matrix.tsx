"use client";

import { useState } from "react";

import type { BudgetMatrixResponse } from "@/lib/types";

import { MatrixTable, type Measure } from "./matrix-table";

const MEASURES: Array<{ value: Measure; label: string }> = [
  { value: "percent", label: "Desvio em %" },
  { value: "amount", label: "Desvio em R$" },
  { value: "actual", label: "Realizado" }
];

/** Matrix with a choice of measure. */
export function BudgetMatrix({ matrix }: { matrix: BudgetMatrixResponse }) {
  const [measure, setMeasure] = useState<Measure>("percent");
  return (
    <>
      <fieldset className="checks no-print">
        <legend className="sr-only">Medida exibida na matriz</legend>
        {MEASURES.map((item) => (
          <label key={item.value} className="check">
            <input type="radio" name="matrix-measure" checked={measure === item.value} onChange={() => setMeasure(item.value)} />
            {item.label}
          </label>
        ))}
      </fieldset>
      <MatrixTable matrix={matrix} measure={measure} />
    </>
  );
}
