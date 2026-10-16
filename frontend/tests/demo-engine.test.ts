/**
 * Parity between the demo engine and the real API: every golden case was
 * captured from FastAPI + Postgres by backend/scripts/demo_snapshot.py and must
 * be reproduced exactly (same status, same JSON, same floats).
 */
import { describe, expect, it } from "vitest";

import { handleDemoRequest } from "@/lib/server/demo/handler";

import golden from "./golden/api-responses.json";

type GoldenCase = {
  request: { method: "GET" | "POST"; path: string; query?: Record<string, string | number | Array<string | number>>; body?: unknown };
  status: number;
  body: unknown;
};

function toSearchParams(query: GoldenCase["request"]["query"] = {}): URLSearchParams {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(query)) {
    for (const item of Array.isArray(value) ? value : [value]) {
      params.append(key, String(item));
    }
  }
  return params;
}

function describeCase(goldenCase: GoldenCase): string {
  const input = goldenCase.request.method === "GET" ? toSearchParams(goldenCase.request.query).toString() : JSON.stringify(goldenCase.request.body);
  return `${goldenCase.request.method} ${goldenCase.request.path} ${input.slice(0, 140)}`;
}

const cases = (golden as { cases: GoldenCase[] }).cases;

describe("demo engine parity with the FastAPI backend", () => {
  it("covers every allowlisted endpoint", () => {
    const paths = new Set(cases.map((item) => item.request.path));
    expect(paths.size).toBe(12);
  });

  it.each(cases.map((item) => [describeCase(item), item] as const))("%s", async (_name, goldenCase) => {
    const { method, path, query, body } = goldenCase.request;
    const response = handleDemoRequest(method, path.slice(1), toSearchParams(query), body === undefined ? undefined : JSON.stringify(body));
    const payload = await response.json();

    expect(response.status).toBe(goldenCase.status);
    if (goldenCase.status >= 400) {
      expect({ code: payload.code }).toEqual(goldenCase.body);
    } else {
      expect(payload).toEqual(goldenCase.body);
    }
  });
});
