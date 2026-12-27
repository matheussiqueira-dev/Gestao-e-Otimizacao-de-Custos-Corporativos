import { isWholeMonths } from "@/lib/date";

import type { DashboardFilters } from "../filters";

/** Says where the budget tables cover more than the chosen filters. */
export function BudgetScopeNotes({ filters }: { filters: DashboardFilters }) {
  return (
    <>
      {!isWholeMonths(filters) && <p className="note">O orçamento é mensal. Nesta seção, o período foi ampliado para meses completos.</p>}
      {(filters.projectId || filters.categoryId) && (
        <p className="note">O orçamento é definido por centro de custo: filtros de projeto e categoria não se aplicam a estas tabelas.</p>
      )}
    </>
  );
}
