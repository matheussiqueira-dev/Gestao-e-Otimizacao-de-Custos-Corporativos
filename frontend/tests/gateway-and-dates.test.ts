import { afterEach, describe, expect, it, vi } from "vitest";

import { buildApiPath, describeApiError } from "@/lib/api";
import {
  countMonths,
  getCurrentMonthWindow,
  getDefaultDashboardDates,
  getPreviousPeriodRange,
  isDateWindowValid,
  resolveReferenceDate,
  toInputDate
} from "@/lib/date";
import { handleApiRequest } from "@/lib/server/api-gateway";
import { resolveDataSource } from "@/lib/server/data-source";
import { isIsoDate, lookbackStart, monthsBetween, subtractMonths } from "@/lib/server/demo/dates";

describe("BFF gateway", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  const call = (path: string, init?: RequestInit) => {
    const url = new URL(`http://localhost/api/v1/${path}`);
    return handleApiRequest(new Request(url, init), url.pathname.split("/").slice(3));
  };

  it("rejects routes outside the allowlist and wrong methods", async () => {
    expect((await call("admin/users")).status).toBe(404);
    const wrongMethod = await call("costs/date-range", { method: "POST", body: "{}" });
    expect(wrongMethod.status).toBe(405);
    expect(wrongMethod.headers.get("Allow")).toBe("GET");
  });

  it("limits POST bodies to 64 KB", async () => {
    const response = await call("simulations/run", { method: "POST", body: "x".repeat(70 * 1024) });

    expect(response.status).toBe(413);
  });

  it("answers from the demo engine without a backend", async () => {
    vi.stubEnv("COSTINTEL_DATA_SOURCE", "demo");

    const response = await call("costs/date-range");

    expect(response.status).toBe(200);
    expect(response.headers.get("X-Data-Source")).toBe("demo");
    expect(await response.json()).toEqual({ min_date: "2025-01-15", max_date: "2026-01-15" });
  });

  it("picks the data source from the environment", () => {
    expect(resolveDataSource({})).toBe("demo");
    expect(resolveDataSource({ COSTINTEL_API_URL: "http://api:8000" })).toBe("api");
    expect(resolveDataSource({ COSTINTEL_API_URL: "http://api:8000", COSTINTEL_DATA_SOURCE: "DEMO" })).toBe("demo");
  });
});

describe("API client helpers", () => {
  it("builds same-origin paths with repeated params and skips empty values", () => {
    expect(buildApiPath("/costs/overview", { start_date: "2025-01-01", cost_center_ids: [1, 2], project_ids: undefined, top_n: "" })).toBe(
      "/api/v1/costs/overview?start_date=2025-01-01&cost_center_ids=1&cost_center_ids=2"
    );
  });

  it("turns error payloads into readable messages without leaking 5xx details", () => {
    expect(describeApiError(422, JSON.stringify({ detail: [{ msg: "Field required" }, { msg: "Invalid date" }] }))).toBe(
      "Erro da API (422): Field required; Invalid date"
    );
    expect(describeApiError(500, JSON.stringify({ detail: "stack trace", request_id: "req-1" }))).toBe(
      "A API encontrou um erro interno. Tente novamente em instantes (ref. req-1)."
    );
    expect(describeApiError(404, "not json")).toBe("Erro da API (404).");
  });
});

describe("date helpers", () => {
  it("anchors windows on the latest month with data", () => {
    const today = "2026-10-16";

    expect(resolveReferenceDate("2026-01-15", today)).toBe("2026-01-31");
    expect(resolveReferenceDate("2026-10-10", today)).toBe("2026-10-16");
    expect(resolveReferenceDate(null, today)).toBe("2026-10-16");
  });

  it("computes the previous comparable period", () => {
    expect(getPreviousPeriodRange({ startDate: "2025-08-01", endDate: "2026-01-31" })).toEqual({
      startDate: "2025-02-01",
      endDate: "2025-07-31"
    });
    expect(getPreviousPeriodRange({ startDate: "2025-11-10", endDate: "2025-11-19" })).toEqual({
      startDate: "2025-10-31",
      endDate: "2025-11-09"
    });
    expect(isDateWindowValid({ startDate: "2025-02-01", endDate: "2025-01-31" })).toBe(false);
  });

  it("does not lose a day in time zones with daylight saving", () => {
    // 2018-11-04 has no midnight in America/Sao_Paulo.
    vi.stubEnv("TZ", "America/Sao_Paulo");
    expect(getPreviousPeriodRange({ startDate: "2018-11-05", endDate: "2018-11-06" })).toEqual({ startDate: "2018-11-03", endDate: "2018-11-04" });
    vi.unstubAllEnvs();
  });

  it("builds the default windows of the screens", () => {
    expect(getDefaultDashboardDates("2026-01-31")).toEqual({ startDate: "2025-08-01", endDate: "2026-01-31" });
    expect(getCurrentMonthWindow("2026-02-10")).toEqual({ startDate: "2026-02-01", endDate: "2026-02-28" });
    expect(countMonths({ startDate: "2025-08-01", endDate: "2026-01-31" })).toBe(6);
    expect(toInputDate(new Date(2026, 0, 5))).toBe("2026-01-05");
  });

  it("mirrors dateutil.relativedelta month arithmetic", () => {
    expect(subtractMonths("2025-03-31", 1)).toBe("2025-02-28");
    expect(subtractMonths("2024-03-31", 1)).toBe("2024-02-29");
    expect(subtractMonths("2026-01-31", 13)).toBe("2024-12-31");
    expect(lookbackStart("2026-01-31", 3)).toBe("2025-11-01");
    expect(lookbackStart("2025-11-30", 3)).toBe("2025-09-01");
    expect(lookbackStart("2026-01-15", 3)).toBe("2025-10-16");
    expect(monthsBetween("2025-01-15", "2025-03-01")).toBe(3);
    expect(isIsoDate("2025-02-29")).toBe(false);
  });
});
