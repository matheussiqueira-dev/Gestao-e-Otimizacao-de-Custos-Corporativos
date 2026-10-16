/**
 * "api" data source: forwards an already validated BFF request to the FastAPI
 * service, attaching the API key from a server-only variable. The key never
 * reaches the client bundle and the browser needs no CORS access to the API.
 */

import { errorResponse } from "./http";

const UPSTREAM_TIMEOUT_MS = 15_000;
const FORWARDED_RESPONSE_HEADERS = ["content-type", "x-request-id", "retry-after", "x-ratelimit-limit", "x-ratelimit-remaining"];

type ProxyRequest = {
  route: string;
  method: "GET" | "POST";
  params: URLSearchParams;
  body?: string;
  requestId: string | null;
};

export async function proxyToBackend({ route, method, params, body, requestId }: ProxyRequest): Promise<Response> {
  const target = new URL(`/api/v1/${route}`, process.env.COSTINTEL_API_URL ?? "http://localhost:8000");
  target.search = params.toString();

  const headers = new Headers({ Accept: "application/json" });
  const apiKey = process.env.COSTINTEL_API_KEY;
  if (apiKey) {
    headers.set(process.env.COSTINTEL_API_KEY_HEADER ?? "X-API-Key", apiKey);
  }
  if (requestId) {
    headers.set("X-Request-ID", requestId.slice(0, 128));
  }
  if (method === "POST") {
    headers.set("Content-Type", "application/json");
  }

  let upstream: Response;
  try {
    upstream = await fetch(target, { method, headers, body, cache: "no-store", signal: AbortSignal.timeout(UPSTREAM_TIMEOUT_MS) });
  } catch (error) {
    if (error instanceof DOMException && error.name === "TimeoutError") {
      return errorResponse(504, "A API demorou para responder.", "upstream_timeout");
    }
    return errorResponse(502, "A API está indisponível no momento.", "upstream_unavailable");
  }

  const responseHeaders = new Headers({ "Cache-Control": "no-store", "X-Data-Source": "api" });
  for (const name of FORWARDED_RESPONSE_HEADERS) {
    const value = upstream.headers.get(name);
    if (value) {
      responseHeaders.set(name, value);
    }
  }
  return new Response(upstream.body, { status: upstream.status, headers: responseHeaders });
}
