/** Reads the same endpoints as the browser, from server components and without the HTTP round trip to this app. */

import { proxyToBackend } from "./backend-proxy";
import { resolveDataSource } from "./data-source";
import { handleDemoRequest } from "./demo/handler";

export async function readApi<T>(route: string, query: Record<string, string> = {}): Promise<T | null> {
  const params = new URLSearchParams(query);
  try {
    const response =
      resolveDataSource() === "demo"
        ? await handleDemoRequest("GET", route, params, undefined)
        : await proxyToBackend({ route, method: "GET", params, clientKey: "server-pages", requestId: null });
    return response.ok ? ((await response.json()) as T) : null;
  } catch {
    // The page still renders, without figures.
    return null;
  }
}
