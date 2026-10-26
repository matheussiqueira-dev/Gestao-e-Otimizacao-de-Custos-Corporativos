/**
 * Where /api/v1 data comes from:
 * - "api": proxied to the FastAPI service (COSTINTEL_API_URL), e.g. the Docker stack;
 * - "demo": answered in-process from the synthetic dataset (no database needed), e.g. Vercel.
 *
 * COSTINTEL_DATA_SOURCE selects it explicitly; otherwise a configured
 * COSTINTEL_API_URL means "api" and its absence means "demo".
 */
export type DataSource = "api" | "demo";

export function resolveDataSource(env: Record<string, string | undefined> = process.env): DataSource {
  const configured = env.COSTINTEL_DATA_SOURCE?.trim().toLowerCase();
  if (configured === "api" || configured === "demo") {
    return configured;
  }
  return env.COSTINTEL_API_URL ? "api" : "demo";
}
