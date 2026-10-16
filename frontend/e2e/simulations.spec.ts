import { expect, test } from "@playwright/test";

const result = (page: import("@playwright/test").Page, label: string) =>
  page.getByRole("region", { name: "Resultado da simulação" }).getByRole("article", { name: `Indicador ${label}` }).locator(".metric-value");

test("runs a template scenario and flags stale results", async ({ page }) => {
  await page.goto("/simulacoes");
  await expect(page.getByLabel("Data inicial")).toHaveValue("2026-01-01");

  await page.getByRole("button", { name: "Aplicar template agressivo" }).click();
  await page.getByRole("button", { name: "Executar simulação" }).click();

  await expect(result(page, "Baseline")).toHaveText("R$ 2.183.523,40");
  await expect(result(page, "Economia estimada")).toHaveText("R$ 169.474,30");
  await expect(page.getByText(/Parâmetros alterados/)).toHaveCount(0);

  await page.getByLabel("Corte absoluto (R$)").first().fill("20000");
  await expect(page.getByText(/Parâmetros alterados/)).toBeVisible();

  await page.getByRole("button", { name: "Executar simulação" }).click();
  await expect(result(page, "Economia estimada")).toHaveText("R$ 189.474,30");
  await expect(page.getByText(/Parâmetros alterados/)).toHaveCount(0);
});

test("rejects negative absolute cuts", async ({ page }) => {
  await page.goto("/simulacoes");
  await page.getByRole("button", { name: "Aplicar template conservador" }).click();

  const absolute = page.getByLabel("Corte absoluto (R$)").first();
  await absolute.fill("-5000");

  await expect(absolute).toHaveValue("0");
});

test("saves scenarios and ranks them in a comparison", async ({ page }) => {
  await page.goto("/simulacoes");
  await page.getByRole("button", { name: "Aplicar template agressivo" }).click();
  await page.getByLabel("Nome do cenário").fill("Plano agressivo");
  await page.getByRole("button", { name: "Salvar cenário" }).click();
  await expect(page.getByRole("status").filter({ hasText: 'Cenário "Plano agressivo" salvo.' })).toBeVisible();

  await page.getByRole("button", { name: "Aplicar template conservador" }).click();
  await page.getByLabel("Nome do cenário").fill("Plano conservador");

  const selectButton = page.getByRole("button", { name: "Selecionar p/ comparação" });
  await selectButton.click();
  await expect(page.getByRole("button", { name: "Remover da comparação" })).toHaveAttribute("aria-pressed", "true");
  await page.getByRole("button", { name: "Comparar cenários" }).click();

  const table = page.getByRole("region", { name: "Tabela comparativa de cenários" });
  await expect(table.getByRole("row")).toHaveCount(3);
  await expect(table.getByRole("row").nth(1)).toContainText("Plano agressivo");
  await expect(table.getByRole("row").nth(1)).toContainText("Melhor cenário");
});
