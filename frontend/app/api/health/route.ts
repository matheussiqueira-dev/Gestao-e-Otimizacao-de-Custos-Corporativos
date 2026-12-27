export const dynamic = "force-dynamic";

/** Liveness probe of the container: rendering a page for it would waste work. */
export function GET() {
  return Response.json({ status: "ok" }, { headers: { "Cache-Control": "no-store" } });
}
