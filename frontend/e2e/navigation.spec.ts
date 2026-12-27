import { expect, test } from "@playwright/test";

import { IS_DEMO } from "./helpers";

const PAGES = [
  { path: "/", heading: /Saiba onde o custo do ano vai fechar/ },
  { path: "/dashboard", heading: /Painel de custos/ },
  { path: "/simulacoes", heading: /Simulações de corte/ },
  { path: "/bi", heading: /Explorar custos/ },
  { path: "/relatorio", heading: /Relatório executivo/ }
];

for (const { path, heading } of PAGES) {
  test(`${path} renders without overflow or console errors`, async ({ page }) => {
    const errors: string[] = [];
    page.on("console", (message) => message.type() === "error" && errors.push(message.text()));

    await page.goto(path);

    await expect(page.getByRole("heading", { level: 1, name: heading })).toBeVisible();
    await expect(page.getByRole("complementary", { name: "Aviso de modo demonstração" })).toHaveCount(IS_DEMO ? 1 : 0);
    // Measure after data-driven sections (tables, charts) have rendered.
    await page.waitForLoadState("networkidle");
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    expect(overflow).toBeLessThanOrEqual(0);
    expect(errors).toEqual([]);
  });
}

test("main navigation reaches every section", async ({ page }) => {
  await page.goto("/");
  for (const label of ["Painel", "Simulações", "Relatório", "Explorar"]) {
    const link = page.getByRole("navigation", { name: "Navegação principal" }).getByRole("link", { name: label });
    await link.click();
    await expect(link).toHaveAttribute("aria-current", "page");
  }
  await page.getByRole("banner").getByRole("link", { name: "Cost Intelligence Platform" }).click();
  await expect(page).toHaveURL("/");
});
