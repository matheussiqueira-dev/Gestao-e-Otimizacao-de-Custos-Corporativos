import { type NextRequest, NextResponse } from "next/server";

import { buildContentSecurityPolicy } from "@/lib/security-headers";
import { parseSupersetUrl } from "@/lib/superset";

/** Gives every page a CSP with a fresh nonce; Next.js applies it to its own scripts. */
export function proxy(request: NextRequest) {
  const policy = buildContentSecurityPolicy({
    nonce: btoa(crypto.randomUUID()),
    isDevelopment: process.env.NODE_ENV === "development",
    frameOrigin: parseSupersetUrl(process.env.NEXT_PUBLIC_SUPERSET_EMBED_URL)?.origin ?? null
  });

  const requestHeaders = new Headers(request.headers);
  requestHeaders.set("Content-Security-Policy", policy);
  const response = NextResponse.next({ request: { headers: requestHeaders } });
  response.headers.set("Content-Security-Policy", policy);
  return response;
}

export const config = {
  // Pages only: the API sets its own policy and static files need none.
  matcher: ["/((?!api/|_next/static|_next/image|.*\\.(?:ico|svg|png|txt|xml|webmanifest)$).*)"]
};
