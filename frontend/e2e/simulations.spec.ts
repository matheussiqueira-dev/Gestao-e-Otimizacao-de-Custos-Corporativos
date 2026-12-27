import { expect, test } from "@playwright/test";

import { downloadLines, kpi as result } from "./helpers";

test("runs a template scenario and flags stale results", async ({ page }) => {
  await page.goto("/simulacoes");
  await expect(page.getByLabel("Data inicial")).toHaveValue("2026-01-01");

  await page.getByRole("button", { name: "Modelo agressivo" }).click();
  await page.getByRole("button", { name: "Executar simulação" }).click();

  await expect(result(page, "Custo atual")).toHaveText("R$ 2.183.523,40");
  await expect(result(page, "Economia estimada")).toHaveText("R$ 169.474,30");
  await expect(page.getByText(/Os cortes ou o período mudaram/)).toHaveCount(0);

  await page.getByLabel(/Corte absoluto \(R\$\)/).first().fill("20000");
  await expect(page.getByText(/Os cortes ou o período mudaram/)).toBeVisible();

  await page.getByRole("button", { name: "Executar simulação" }).click();
  await expect(result(page, "Economia estimada")).toHaveText("R$ 189.474,30");
  await expect(page.getByText(/Os cortes ou o período mudaram/)).toHaveCount(0);
});

test("rejects negative absolute cuts", async ({ page }) => {
  await page.goto("/simulacoes");
  await page.getByRole("button", { name: "Modelo conservador" }).click();

  const absolute = page.getByLabel(/Corte absoluto \(R\$\)/).first();
  await absolute.fill("-5000");

  await expect(absolute).toHaveValue("0");
});

test("saves scenarios and ranks them in a comparison", async ({ page }) => {
  await page.goto("/simulacoes");
  await page.getByRole("button", { name: "Modelo agressivo" }).click();
  await page.getByLabel("Nome do cenário").fill("Plano agressivo");
  await page.getByRole("button", { name: "Salvar cenário" }).click();
  await expect(page.getByRole("status").filter({ hasText: 'Cenário "Plano agressivo" salvo.' })).toBeVisible();

  await page.getByRole("button", { name: "Modelo conservador" }).click();
  await page.getByLabel("Nome do cenário").fill("Plano conservador");

  await page.getByRole("checkbox", { name: "Comparar Plano agressivo" }).check();
  await page.getByRole("button", { name: "Comparar cenários" }).click();

  const table = page.getByRole("region", { name: "Tabela comparativa de cenários" });
  await expect(table.getByRole("row")).toHaveCount(3);
  await expect(table.getByRole("row").nth(1)).toContainText("Plano agressivo");
  await expect(table.getByRole("row").nth(1).getByRole("cell").first()).toHaveText("1");

  await page.getByRole("checkbox", { name: "Incluir o cenário em edição" }).uncheck();
  await expect(page.getByText(/A seleção ou o período mudou depois desta comparação/)).toBeVisible();
  await page.getByRole("button", { name: "Comparar cenários" }).click();
  await expect(page.getByRole("alert").filter({ hasText: "Marque pelo menos dois cenários" })).toBeVisible();

  // Saved in the browser: survives a reload and can be loaded again.
  await page.reload();
  await page.getByRole("button", { name: "Carregar Plano agressivo" }).click();
  await expect(page.getByLabel("Nome do cenário")).toHaveValue("Plano agressivo");
  await page.getByRole("button", { name: "Excluir cenário Plano agressivo" }).click();
  await expect(page.getByText("Nenhum cenário salvo")).toBeVisible();
});

test("builds cuts by hand and exports the result", async ({ page }) => {
  await page.goto("/simulacoes");
  await page.getByRole("button", { name: "Executar simulação" }).click();
  await expect(page.getByRole("alert").filter({ hasText: "Defina pelo menos um corte" })).toBeVisible();

  await page.getByLabel("Centro a cortar").selectOption({ label: "Operações" });
  await page.getByRole("button", { name: "Adicionar centro" }).click();
  await expect(page.getByLabel("Centro a cortar").getByRole("option", { name: "Operações" })).toHaveCount(0);
  await page.getByLabel("Corte percentual de Operações").press("PageUp");
  await page.getByRole("button", { name: "Executar simulação" }).click();
  await expect(page.getByRole("region", { name: "Tabela de impacto por centro" }).getByRole("row", { name: /^Operações/ })).not.toContainText("R$ 0,00");

  const csv = await downloadLines(page, "Baixar resultado em CSV");
  expect(csv.lines[0]).toBe('"Tipo";"Nome";"Custo atual";"Custo projetado";"Economia";"Economia %"');
  expect(csv.lines[1]).toMatch(/^"Centro";"Operações"/);
});
