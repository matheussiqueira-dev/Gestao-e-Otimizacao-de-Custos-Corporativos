/**
 * Backend-for-frontend proxy: the browser calls same-origin `/api/v1/*` and the
 * Next.js server forwards to the FastAPI service, attaching the API key from a
 * server-only variable. The key never reaches the client bundle and the browser
 * no longer needs CORS access to the API.
 */

type HttpMethod = "GET" | "POST";

/** Only the endpoints the UI uses are reachable through the proxy. */
const ALLOWED_ROUTES: Readonly<Record<string, HttpMethod>> = {
  "costs/aggregate": "GET",
  "costs/overview": "GET",
  "costs/date-range": "GET",
  "dimensions/cost-centers": "GET",
  "dimensions/projects": "GET",
  "dimensions/categories": "GET",
  "waste/ranking": "GET",
  "anomalies/detect": "GET",
  "opportunities/quick-wins": "GET",
  "budgets/variance": "GET",
  "simulations/run": "POST",
  "simulations/compare": "POST"
};

const UPSTREAM_TIMEOUT_MS = 15_000;
const MAX_BODY_BYTES = 64 * 1024;
const FORWARDED_RESPONSE_HEADERS = ["content-type", "x-request-id", "retry-after", "x-ratelimit-limit", "x-ratelimit-remaining"];

export function errorResponse(status: number, detail: string, code: string, headers?: HeadersInit): Response {
  return Response.json(
    { detail, request_id: null, code, details: null },
    { status, headers: { "Cache-Control": "no-store", ...headers } }
  );
}

export function resolveAllowedMethod(pathSegments: string[]): HttpMethod | null {
  return ALLOWED_ROUTES[pathSegments.join("/")] ?? null;
}

export async function proxyToBackend(request: Request, pathSegments: string[]): Promise<Response> {
  const route = pathSegments.join("/");
  const allowedMethod = resolveAllowedMethod(pathSegments);
  if (!allowedMethod) {
    return errorResponse(404, "Recurso não encontrado.", "not_found");
  }
  if (request.method !== allowedMethod) {
    return errorResponse(405, "Método não permitido.", "method_not_allowed", { Allow: allowedMethod });
  }

  const target = new URL(`/api/v1/${route}`, process.env.COSTINTEL_API_URL ?? "http://localhost:8000");
  target.search = new URL(request.url).search;

  const headers = new Headers({ Accept: "application/json" });
  const apiKey = process.env.COSTINTEL_API_KEY;
  if (apiKey) {
    headers.set(process.env.COSTINTEL_API_KEY_HEADER ?? "X-API-Key", apiKey);
  }
  const requestId = request.headers.get("x-request-id");
  if (requestId) {
    headers.set("X-Request-ID", requestId.slice(0, 128));
  }

  let body: string | undefined;
  if (allowedMethod === "POST") {
    body = await request.text();
    if (new TextEncoder().encode(body).byteLength > MAX_BODY_BYTES) {
      return errorResponse(413, "Payload muito grande.", "payload_too_large");
    }
    headers.set("Content-Type", "application/json");
  }

  let upstream: Response;
  try {
    upstream = await fetch(target, {
      method: allowedMethod,
      headers,
      body,
      cache: "no-store",
      signal: AbortSignal.timeout(UPSTREAM_TIMEOUT_MS)
    });
  } catch (error) {
    if (error instanceof DOMException && error.name === "TimeoutError") {
      return errorResponse(504, "A API demorou para responder.", "upstream_timeout");
    }
    return errorResponse(502, "A API está indisponível no momento.", "upstream_unavailable");
  }

  const responseHeaders = new Headers({ "Cache-Control": "no-store" });
  for (const name of FORWARDED_RESPONSE_HEADERS) {
    const value = upstream.headers.get(name);
    if (value) {
      responseHeaders.set(name, value);
    }
  }
  return new Response(upstream.body, { status: upstream.status, headers: responseHeaders });
}
