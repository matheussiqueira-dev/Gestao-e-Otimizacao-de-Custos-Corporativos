/**
 * Single entry point of the backend-for-frontend: the browser only calls
 * same-origin /api/v1/*, and this gateway applies the route allowlist and
 * request limits before answering from the configured data source.
 */

import { proxyToBackend } from "./backend-proxy";
import { resolveClientKey } from "./client-identity";
import { resolveDataSource } from "./data-source";
import { handleDemoRequest } from "./demo/handler";
import { errorResponse } from "./http";
import { checkRateLimit } from "./rate-limit";
import { readLimitedBody } from "./request-body";

type HttpMethod = "GET" | "POST";

/** Only the endpoints the UI uses are reachable. */
const ALLOWED_ROUTES: ReadonlyMap<string, HttpMethod> = new Map(Object.entries({
  "costs/aggregate": "GET",
  "costs/overview": "GET",
  "costs/date-range": "GET",
  "dimensions/cost-centers": "GET",
  "dimensions/projects": "GET",
  "dimensions/categories": "GET",
  "waste/ranking": "GET",
  "anomalies/detect": "GET",
  "opportunities/quick-wins": "GET",
  "budgets/matrix": "GET",
  "budgets/variance": "GET",
  "budgets/variance/drivers": "GET",
  "forecast/closing": "GET",
  "simulations/run": "POST",
  "simulations/compare": "POST",
  "simulations/goal-seek": "POST"
} as const));

const MAX_BODY_BYTES = 64 * 1024;

export function resolveAllowedMethod(pathSegments: string[]): HttpMethod | null {
  return ALLOWED_ROUTES.get(pathSegments.join("/")) ?? null;
}

export async function handleApiRequest(request: Request, pathSegments: string[]): Promise<Response> {
  const route = pathSegments.join("/");
  const allowedMethod = resolveAllowedMethod(pathSegments);
  if (!allowedMethod) {
    return errorResponse(404, "Recurso não encontrado.", "not_found");
  }
  if (request.method !== allowedMethod) {
    return errorResponse(405, "Método não permitido.", "method_not_allowed", { Allow: allowedMethod });
  }

  const clientKey = resolveClientKey(request.headers);
  const decision = checkRateLimit(clientKey);
  if (!decision.allowed) {
    return errorResponse(429, "Muitas requisições em pouco tempo.", "rate_limited", { "Retry-After": String(decision.retryAfterSeconds) });
  }

  let body: string | undefined;
  if (allowedMethod === "POST") {
    const received = await readLimitedBody(request, MAX_BODY_BYTES);
    if (received === null) {
      return errorResponse(413, "Payload muito grande.", "payload_too_large");
    }
    body = received;
  }

  const params = new URL(request.url).searchParams;
  if (resolveDataSource() === "demo") {
    return handleDemoRequest(allowedMethod, route, params, body);
  }
  return proxyToBackend({ route, method: allowedMethod, params, body, clientKey, requestId: request.headers.get("x-request-id") });
}
