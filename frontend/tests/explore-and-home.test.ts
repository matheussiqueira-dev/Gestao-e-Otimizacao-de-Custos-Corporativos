import { afterEach, describe, expect, it, vi } from "vitest";

import { buildPivot, buildPivotCsv } from "@/features/explore/pivot";
import { readHomeSnapshot } from "@/features/home/snapshot";
import { readApi } from "@/lib/server/server-data";
import type { CostAggregateItem, CostAggregateResponse } from "@/lib/types";

const item = (values: Partial<CostAggregateItem>): CostAggregateItem => ({
  month: null,
  cost_center: null,
  project: null,
  category: null,
  total_amount: 0,
  ...values
});

describe("cost pivot", () => {
  const items = [
    item({ category: "Energia", month: "2025-02-01", total_amount: 0.1 }),
    item({ category: "Energia", month: "2025-01-01", total_amount: 0.2 }),
    item({ category: "Viagens", month: "2025-02-01", total_amount: 5 })
  ];

  it("orders rows by cost, months by date, and sums exactly on both axes", () => {
    const pivot = buildPivot(items, "category", "month");

    expect(pivot.columns).toEqual(["2025-01-01", "2025-02-01"]);
    expect(pivot.rows).toEqual([
      { key: "Viagens", cells: [0, 5], total: 5 },
      { key: "Energia", cells: [0.2, 0.1], total: 0.3 }
    ]);
    expect(pivot.columnTotals).toEqual([0.2, 5.1]);
    expect(pivot.total).toBe(5.3);
  });

  it("exports the table with decimal commas and names missing projects", () => {
    const pivot = buildPivot([item({ project: null, total_amount: 1.5 }), item({ project: "=ERP", total_amount: 9 })], "project", null);

    expect(buildPivotCsv(pivot, "project", null).split("\n")).toEqual([
      '"Projeto";"Total"',
      '"\'=ERP";"9"',
      '"Sem projeto";"1,5"',
      '"Total";"10,5"'
    ]);
  });

  it("matches the aggregate total of the demo dataset", async () => {
    vi.stubEnv("COSTINTEL_DATA_SOURCE", "demo");
    const url = new URLSearchParams([["start_date", "2025-08-01"], ["end_date", "2026-01-31"], ["group_by", "category"]]);
    const response = await readApi<CostAggregateResponse>("costs/aggregate", Object.fromEntries(url));

    expect(buildPivot(response?.items ?? [], "category", null).total).toBe(14_809_110.47);
  });
});

describe("home snapshot", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
  });

  it("shows real figures from the demo engine", async () => {
    vi.stubEnv("COSTINTEL_DATA_SOURCE", "demo");
    const snapshot = await readHomeSnapshot();

    expect(snapshot?.forecast.projected_total).toBe(29_148_934.91);
    expect(snapshot?.matrix.months).toHaveLength(6);
  });

  it("keeps the page alive when the API is down and tries again on the next visit", async () => {
    await readHomeSnapshot();
    vi.stubEnv("COSTINTEL_DATA_SOURCE", "api");
    vi.useFakeTimers({ now: Date.now() + 10 * 60 * 1000 });
    const fetchMock = vi.fn().mockRejectedValue(new Error("connection refused"));
    vi.stubGlobal("fetch", fetchMock);

    expect(await readHomeSnapshot()).toBeNull();
    expect(await readHomeSnapshot()).toBeNull();
    expect(fetchMock).toHaveBeenCalledTimes(2);
    vi.useRealTimers();
  });
});
