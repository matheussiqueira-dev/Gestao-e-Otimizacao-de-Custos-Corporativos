/**
 * Identifies the visitor for rate limiting. Any client can send
 * X-Forwarded-For, so an address counts only when it comes from a header that
 * the platform (Vercel) or the operator's own reverse proxy overwrites.
 */

import { createHmac } from "node:crypto";
import { isIP } from "node:net";

const VERCEL_IP_HEADER = "x-vercel-forwarded-for";

const IPV4_MAPPED = /^::ffff:(?=\d+\.)/i;

/** An IPv6 client usually controls a whole /64, so the prefix is the identity. */
function ipv6Prefix(address: string): string {
  const [head, tail] = address.toLowerCase().split("::");
  const left = head ? head.split(":") : [];
  const right = tail ? tail.split(":") : [];
  const groups = [...left, ...Array<string>(Math.max(0, 8 - left.length - right.length)).fill("0"), ...right];
  return `${groups.slice(0, 4).map((group) => group.replace(/^0+(?=.)/, "")).join(":")}::/64`;
}

/** Address of the visitor, or null when no trusted source provides one. */
export function resolveClientKey(headers: Headers, env: Record<string, string | undefined> = process.env): string | null {
  const header = env.COSTINTEL_CLIENT_IP_HEADER?.trim() || (env.VERCEL === "1" ? VERCEL_IP_HEADER : null);
  const address = header ? (headers.get(header) ?? "").split(",")[0].trim().replace(IPV4_MAPPED, "") : "";
  const version = isIP(address);
  if (version === 0) {
    return null;
  }
  return version === 6 ? ipv6Prefix(address) : address;
}

/** Digest sent to the API instead of the address, keyed so that it cannot be reversed by lookup. */
export function pseudonymizeClient(clientKey: string, secret: string): string {
  return createHmac("sha256", secret).update(clientKey).digest("hex").slice(0, 32);
}
