import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { escapeCsvCell } from "@/features/simulations/csv";
import { listSavedScenarios } from "@/lib/scenario-storage";
import { buildContentSecurityPolicy, STATIC_SECURITY_HEADERS } from "@/lib/security-headers";
import { handleApiRequest } from "@/lib/server/api-gateway";
import { resolveClientKey } from "@/lib/server/client-identity";
import { MAX_ISSUES } from "@/lib/server/demo/handler";
import { RateLimiter, resetRateLimits } from "@/lib/server/rate-limit";
import { parseSupersetUrl } from "@/lib/superset";

const PERIOD = '"start_date":"2025-01-01","end_date":"2025-06-30"';

const call = (path: string, init?: RequestInit) => {
  const url = new URL(`http://localhost/api/v1/${path}`);
  return handleApiRequest(new Request(url, init), url.pathname.split("/").slice(3));
};
const post = (path: string, body: BodyInit) => call(path, { method: "POST", body, duplex: "half" } as RequestInit);

beforeEach(() => resetRateLimits());
afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("demo input limits", () => {
  beforeEach(() => vi.stubEnv("COSTINTEL_DATA_SOURCE", "demo"));

  it.each([
    "forecast/closing?as_of=9999-12-31",
    "forecast/closing?as_of=0001-01-01",
    "waste/ranking?end_date=1999-12-31",
    "costs/overview?start_date=0001-01-01&end_date=9999-12-31",
    "costs/overview?start_date=2025-01-01&end_date=2025-02-01&cost_center_ids=0",
    "costs/overview?start_date=2025-01-01&end_date=2025-02-01&cost_center_ids=2147483648",
    "costs/overview?start_date=2025-01-01&end_date=2025-02-01&cost_center_ids=0x10",
    "opportunities/quick-wins?minimum_total=1e13"
  ])("rejects %s", async (path) => {
    const response = await call(path);

    expect(response.status).toBe(422);
    expect((await response.text()).length).toBeLessThan(2_000);
  });

  it("keeps error responses small for bodies full of invalid items", async () => {
    const zeros = (count: number) => `[${Array(count).fill("0").join(",")}]`;
    const run = await post("simulations/run", `{${PERIOD},"center_cuts":${zeros(30_000)}}`);
    const scenario = (index: number) => `{"scenario_name":"Plano ${index}","center_cuts":${zeros(200)}}`;
    const compare = await post("simulations/compare", `{${PERIOD},"scenarios":[${Array.from({ length: 10 }, (_, i) => scenario(i)).join(",")}]}`);

    expect(run.status).toBe(422);
    expect((await run.text()).length).toBeLessThan(4_000);
    expect(compare.status).toBe(422);
    expect((await compare.json()).detail).toHaveLength(MAX_ISSUES);
  });
});

describe("saved scenarios", () => {
  it("drops malformed entries from storage instead of breaking the page", () => {
    const valid = {
      id: "1",
      name: "Plano",
      createdAt: "2026-01-01T00:00:00Z",
      startDate: "2025-01-01",
      endDate: "2025-06-30",
      centerCuts: [{ cost_center_id: 1, percent_cut: 5, absolute_cut: 0 }],
      categoryCuts: []
    };
    const stored = [valid, { ...valid, centerCuts: [null] }, { ...valid, startDate: "ontem" }, { ...valid, categoryCuts: [{ category_id: 1, percent_cut: "9" }] }, null];
    vi.stubGlobal("window", { localStorage: { getItem: () => JSON.stringify(stored) } });

    expect(listSavedScenarios()).toEqual([valid]);
  });
});

describe("request body limit", () => {
  it("rejects a declared oversized body without reading it", async () => {
    const pull = vi.fn();
    const body = new ReadableStream({ pull }, { highWaterMark: 0 });
    const request = new Request("http://localhost/api/v1/simulations/run", {
      method: "POST",
      body,
      headers: { "Content-Length": "62914560" },
      duplex: "half"
    } as RequestInit);

    expect((await handleApiRequest(request, ["simulations", "run"])).status).toBe(413);
    expect(pull).not.toHaveBeenCalled();
  });

  it("stops reading a stream of unknown size at the limit", async () => {
    let sent = 0;
    const body = new ReadableStream<Uint8Array>(
      {
        pull(controller) {
          sent += 16 * 1024;
          controller.enqueue(new Uint8Array(16 * 1024));
        }
      },
      { highWaterMark: 0 }
    );

    expect((await post("simulations/run", body)).status).toBe(413);
    expect(sent).toBeLessThanOrEqual(96 * 1024);
  });
});

describe("rate limit", () => {
  it("counts per key and frees the key after the window", () => {
    const limiter = new RateLimiter(60_000);

    expect(limiter.consume("a", 2, 0).allowed).toBe(true);
    expect(limiter.consume("a", 2, 1).allowed).toBe(true);
    expect(limiter.consume("a", 2, 10_000)).toEqual({ allowed: false, retryAfterSeconds: 50 });
    expect(limiter.consume("b", 2, 10_000).allowed).toBe(true);
    expect(limiter.consume("a", 2, 60_000).allowed).toBe(true);
  });

  it("keeps a bounded number of keys", () => {
    const limiter = new RateLimiter(60_000, 100);
    for (let index = 0; index < 1_000; index += 1) {
      limiter.consume(`client-${index}`, 1, index);
    }

    expect(limiter.size).toBeLessThanOrEqual(100);
  });

  it("answers 429 with Retry-After per visitor on Vercel", async () => {
    vi.stubEnv("COSTINTEL_DATA_SOURCE", "demo");
    vi.stubEnv("VERCEL", "1");
    const from = (ip: string) => call("costs/date-range", { headers: { "x-vercel-forwarded-for": ip } });

    let last = await from("203.0.113.1");
    for (let index = 0; index < 120; index += 1) {
      last = await from("203.0.113.1");
    }

    expect(last.status).toBe(429);
    expect(Number(last.headers.get("Retry-After"))).toBeGreaterThan(0);
    expect((await from("203.0.113.2")).status).toBe(200);
  });
});

describe("client identity", () => {
  const key = (headers: Record<string, string>, env: Record<string, string | undefined> = {}) => resolveClientKey(new Headers(headers), env);

  it("ignores forwarding headers unless the platform or the operator vouches for them", () => {
    expect(key({ "x-forwarded-for": "203.0.113.1", "x-real-ip": "203.0.113.1" })).toBeNull();
    expect(key({ "x-forwarded-for": "198.51.100.9", "x-vercel-forwarded-for": "203.0.113.1" }, { VERCEL: "1" })).toBe("203.0.113.1");
    expect(key({ "x-real-ip": "203.0.113.7" }, { COSTINTEL_CLIENT_IP_HEADER: "X-Real-IP" })).toBe("203.0.113.7");
  });

  it("rejects values that are not addresses and groups IPv6 by /64", () => {
    const env = { VERCEL: "1" };
    expect(key({ "x-vercel-forwarded-for": "não é ip".normalize("NFD").replace(/[^\x20-\x7e]/g, "") }, env)).toBeNull();
    expect(key({ "x-vercel-forwarded-for": "2001:db8:1:2:aaaa::1" }, env)).toBe("2001:db8:1:2::/64");
    expect(key({ "x-vercel-forwarded-for": "2001:db8:1:2:ffff:1:2:3" }, env)).toBe("2001:db8:1:2::/64");
    expect(key({ "x-vercel-forwarded-for": "::ffff:203.0.113.9" }, env)).toBe("203.0.113.9");
    expect(key({ "x-vercel-forwarded-for": "2001:db8::1" }, env)).toBe("2001:db8:0:0::/64");
  });
});

describe("API proxy", () => {
  beforeEach(() => {
    vi.stubEnv("COSTINTEL_DATA_SOURCE", "api");
    vi.stubEnv("COSTINTEL_API_URL", "http://api.test");
    vi.stubEnv("COSTINTEL_API_KEY", "chave-do-bff");
  });

  it.each([401, 403])("does not pass an upstream %i on to the visitor", async (status) => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    vi.stubGlobal("fetch", vi.fn(async () => Response.json({ detail: "Insufficient scope. Required scope: costs:read" }, { status })));

    const response = await call("costs/date-range");

    expect(response.status).toBe(502);
    expect(await response.text()).not.toContain("scope");
  });

  it("sends a pseudonymous client id only when the address is trusted", async () => {
    const upstream = vi.fn<(url: URL, init: RequestInit) => Promise<Response>>(async () => Response.json({}));
    vi.stubGlobal("fetch", upstream);

    await call("costs/date-range", { headers: { "x-forwarded-for": "203.0.113.1", "x-client-id": "f".repeat(32) } });
    vi.stubEnv("COSTINTEL_CLIENT_IP_HEADER", "x-real-ip");
    await call("costs/date-range", { headers: { "x-real-ip": "203.0.113.1" } });

    const sent = upstream.mock.calls.map(([, init]) => new Headers(init.headers).get("X-Client-ID"));
    expect(sent[0]).toBeNull();
    expect(sent[1]).toMatch(/^[0-9a-f]{32}$/);
  });
});

describe("page headers", () => {
  it("allows scripts only through the nonce and blocks framing", () => {
    const csp = buildContentSecurityPolicy({ nonce: "abc", isDevelopment: false, frameOrigin: null });

    expect(csp).toContain("script-src 'self' 'nonce-abc' 'strict-dynamic'");
    expect(csp).toContain("frame-ancestors 'none'");
    expect(csp).toContain("frame-src 'none'");
    expect(csp).toContain("object-src 'none'");
    expect(csp).not.toContain("unsafe-eval");
    expect(csp.match(/script-src[^;]*/)?.[0]).not.toContain("unsafe-inline");
  });

  it("allows only the configured BI origin in frames", () => {
    expect(buildContentSecurityPolicy({ nonce: "abc", isDevelopment: false, frameOrigin: "https://bi.example.com" })).toContain(
      "frame-src https://bi.example.com"
    );
  });

  it("sets the remaining headers", () => {
    expect(Object.fromEntries(STATIC_SECURITY_HEADERS.map(({ key, value }) => [key, value]))).toMatchObject({
      "X-Content-Type-Options": "nosniff",
      "X-Frame-Options": "DENY",
      "Referrer-Policy": "strict-origin-when-cross-origin",
      "Permissions-Policy": expect.stringContaining("camera=()")
    });
  });

  it.each([undefined, "", "javascript:alert(1)", "data:text/html,x", "//evil", "não é url"])("refuses %s as BI address", (value) => {
    expect(parseSupersetUrl(value)).toBeNull();
  });

  it("accepts http(s) BI addresses", () => {
    expect(parseSupersetUrl("http://localhost:8088/superset/welcome/")?.origin).toBe("http://localhost:8088");
  });
});

describe("CSV cells", () => {
  it.each(["=1+1", "+1", "-1", "@SUM(A1)", "\t=1", "\r=1", "\n=1", "  =1+1", "＝1+1"])("neutralizes %j", (value) => {
    expect(escapeCsvCell(value).startsWith(`"'`)).toBe(true);
  });
});
