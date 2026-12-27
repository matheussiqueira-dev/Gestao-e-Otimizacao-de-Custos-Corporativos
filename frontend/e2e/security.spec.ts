import { expect, test } from "@playwright/test";

const PAGES = ["/", "/dashboard", "/simulacoes", "/bi"];

test("every page has a CSP with its own nonce and cannot be framed", async ({ request }) => {
  const nonces = new Set<string>();
  for (const path of PAGES) {
    const headers = (await request.get(path)).headers();
    const policy = headers["content-security-policy"];
    nonces.add(policy.match(/'nonce-([^']+)'/)?.[1] ?? "");
    expect(policy).toContain("frame-ancestors 'none'");
    expect(headers["x-content-type-options"]).toBe("nosniff");
    expect(headers["x-frame-options"]).toBe("DENY");
    expect(headers["referrer-policy"]).toBe("strict-origin-when-cross-origin");
    expect(headers["permissions-policy"]).toContain("camera=()");
    expect(headers["x-powered-by"]).toBeUndefined();
  }
  expect(nonces.size).toBe(PAGES.length);
});

test("an injected inline script does not run", async ({ page }) => {
  await page.goto("/");
  const executed = await page.evaluate(() => {
    const holder = document.createElement("div");
    holder.innerHTML = '<img src="data:," onerror="window.injected = true">';
    document.body.append(holder);
    return new Promise((resolve) => setTimeout(() => resolve("injected" in window), 300));
  });

  expect(executed).toBe(false);
});

test("the API answers hostile input with small client errors", async ({ request }) => {
  const extreme = await request.get("/api/v1/forecast/closing?as_of=9999-12-31");
  const oversized = await request.post("/api/v1/simulations/run", { data: "x".repeat(100 * 1024) });

  expect(extreme.status()).toBe(422);
  expect((await extreme.body()).length).toBeLessThan(2_000);
  expect(extreme.headers()["content-security-policy"]).toContain("default-src 'none'");
  expect(oversized.status()).toBe(413);
});
