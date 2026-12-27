import { expect, test } from "@playwright/test";

import { downloadLines, IS_DEMO, kpi } from "./helpers";

test("the home page shows real figures and opens the demo in one click", async ({ page }) => {
  await page.goto("/");

  await expect(page.getByRole("heading", { name: "2026 deve fechar 25,8% acima do orçado" })).toBeVisible();
  await expect(kpi(page, "Fechamento projetado 2026")).toHaveText("R$ 29.148.934,91");
  await page.getByRole("link", { name: IS_DEMO ? "Abrir a demonstração" : "Abrir o painel" }).click();
  await expect(kpi(page, "Custo total")).toHaveText("R$ 14.809.110,47");
});

test("the report repeats the dashboard figures and keeps its filters", async ({ page }) => {
  await page.goto("/dashboard?start=2025-08-01&end=2026-01-31&center=1");
  await page.getByRole("link", { name: "Ver relatório para impressão" }).click();

  await expect(page).toHaveURL(/\/relatorio\?start=2025-08-01&end=2026-01-31&center=1/);
  await expect(page.getByText(/^ago\/2025 a jan\/2026\. Operações\. Emitido em/)).toBeVisible();
  await expect(page.getByRole("list", { name: "Explicação do desvio" })).toContainText("R$ 1.182.641,27 (34,0%) acima do orçado");
});

test("the report says when the budget ignores a filter", async ({ page }) => {
  await page.goto("/relatorio?start=2025-08-01&end=2026-01-15&category=8");

  await expect(page.getByText("filtros de projeto e categoria não se aplicam a estas tabelas")).toBeVisible();
  await expect(page.getByText("o período foi ampliado para meses completos")).toBeVisible();
});

test("prints the report without controls, on a few A4 pages", async ({ page }) => {
  await page.addInitScript(() => {
    window.print = () => document.documentElement.setAttribute("data-printed", "");
  });
  await page.goto("/relatorio");
  await page.getByRole("button", { name: "Imprimir ou salvar em PDF" }).click();
  await expect(page.locator("html")).toHaveAttribute("data-printed", "");
  await expect(page.getByRole("list", { name: "Explicação do desvio" })).toBeVisible();

  await page.emulateMedia({ media: "print" });
  await expect(page.getByRole("button", { name: "Imprimir ou salvar em PDF" })).toBeHidden();
  await expect(page.locator("#main-navigation")).toBeHidden();
  await expect(page.getByRole("complementary", { name: "Aviso de modo demonstração" })).toBeVisible({ visible: IS_DEMO });

  const pdf = (await page.pdf({ preferCSSPageSize: true })).toString("latin1");
  const pages = pdf.match(/\/Type\s*\/Page\b/g)?.length ?? 0;
  expect(pages).toBeGreaterThan(0);
  expect(pages).toBeLessThanOrEqual(4);
});

test("explores cost by two dimensions and exports the table", async ({ page }) => {
  await page.goto("/bi");
  const table = page.getByRole("region", { name: "Tabela de custos por dimensão" });

  await expect(table.getByRole("row").last().getByRole("cell").last()).toHaveText("R$ 14.809.110,47");
  await page.getByLabel("Linhas").selectOption({ label: "Centro de custo" });
  await expect(page.getByLabel("Colunas")).toHaveValue("category");
  await page.getByLabel("Colunas").selectOption({ label: "Mês" });
  await expect(table.getByRole("columnheader")).toHaveText(["Centro de custo", "ago/25", "set/25", "out/25", "nov/25", "dez/25", "jan/26", "Total"]);
  await expect(table.getByRole("row", { name: /^Operações/ }).getByRole("cell").last()).toHaveText("R$ 4.665.641,27");

  const csv = await downloadLines(page, "Baixar em CSV");
  expect(csv.lines.at(-1)).toMatch(/^"Total";.*;"14809110,47"$/);
});

test("offers a way back from an unknown address", async ({ page }) => {
  const response = await page.goto("/nao-existe");

  expect(response?.status()).toBe(404);
  await expect(page.getByRole("heading", { name: "Página não encontrada" })).toBeVisible();
  await expect(page.getByRole("link", { name: "Abrir o painel" })).toBeVisible();
});
