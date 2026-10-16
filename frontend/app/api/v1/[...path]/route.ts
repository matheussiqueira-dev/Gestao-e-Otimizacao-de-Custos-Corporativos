import { proxyToBackend } from "@/lib/server/backend-proxy";

export const dynamic = "force-dynamic";

export async function GET(request: Request, context: RouteContext<"/api/v1/[...path]">) {
  const { path } = await context.params;
  return proxyToBackend(request, path);
}

export async function POST(request: Request, context: RouteContext<"/api/v1/[...path]">) {
  const { path } = await context.params;
  return proxyToBackend(request, path);
}
