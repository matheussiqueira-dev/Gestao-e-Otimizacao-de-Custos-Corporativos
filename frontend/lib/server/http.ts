/** BFF-level error in the backend's ErrorResponse shape. */
export function errorResponse(status: number, detail: string, code: string, headers?: HeadersInit): Response {
  return Response.json({ detail, request_id: null, code, details: null }, { status, headers: { "Cache-Control": "no-store", ...headers } });
}
