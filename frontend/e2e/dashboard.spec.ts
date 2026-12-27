import { expect, test } from "@playwright/test";

const kpi = (page: import("@playwright/test").Page, label: string) =>
  page.getByRole("article", { name: `Indicador ${label}` }).locator(".metric-value");

test("loads the latest six months with data by default", async ({ page }) => {
  await page.goto("/dashboard");

  await expect(kpi(page, "Custo total")).toHaveText("R$ 14.809.110,47");
  await expect(page.getByLabel("Data inicial")).toHaveValue("2025-08-01");
  await expect(page.getByLabel("Data final")).toHaveValue("2026-01-31");
  await expect(page.getByRole("img", { name: /evolução mensal/ })).toBeVisible();
  await expect(page.getByRole("region", { name: "Tabela de anomalias de custo" }).getByRole("row")).toHaveCount(9);
});

test("applies filters through the URL and restores them on reload", async ({ page }) => {
  await page.goto("/dashboard");
  await expect(kpi(page, "Custo total")).toHaveText("R$ 14.809.110,47");

  await page.getByLabel("Centro de custo", { exact: true }).selectOption({ label: "Operações" });
  await page.getByRole("button", { name: "Aplicar filtros" }).click();

  await expect(page).toHaveURL(/center=1/);
  await expect(kpi(page, "Custo total")).toHaveText("R$ 4.665.641,27");

  await page.reload();
  await expect(page.getByLabel("Centro de custo", { exact: true })).toHaveValue("1");
  await expect(kpi(page, "Custo total")).toHaveText("R$ 4.665.641,27");

  await page.getByRole("button", { name: "Limpar" }).click();
  await expect(page).not.toHaveURL(/center=/);
  await expect(kpi(page, "Custo total")).toHaveText("R$ 14.809.110,47");
});

test("explains an invalid date window instead of loading forever", async ({ page }) => {
  await page.goto("/dashboard?start=2026-02-01&end=2026-01-01");

  await expect(page.getByRole("alert").filter({ hasText: "A data inicial precisa ser menor ou igual à data final." })).toBeVisible();
  await expect(page.getByText("Carregando indicadores financeiros...")).toHaveCount(0);
});
