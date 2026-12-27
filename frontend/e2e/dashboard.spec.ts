import { expect, test } from "@playwright/test";

import { downloadLines, kpi } from "./helpers";

test("loads the latest six months with data by default", async ({ page }) => {
  await page.goto("/dashboard");

  await expect(kpi(page, "Custo total")).toHaveText("R$ 14.809.110,47");
  await expect(page.getByLabel("Data inicial")).toHaveValue("2025-08-01");
  await expect(page.getByLabel("Data final")).toHaveValue("2026-01-31");
  await expect(page.getByRole("img", { name: /Evolução mensal/ })).toBeVisible();
  await expect(page.getByRole("region", { name: "Tabela de anomalias de custo" }).getByRole("row")).toHaveCount(9);
});

test("answers in the order closing, causes, actions", async ({ page }) => {
  await page.goto("/dashboard");
  await expect(kpi(page, "Custo total")).toBeVisible();

  await expect(page.getByRole("heading", { level: 2 })).toHaveText(["Onde vamos fechar o ano", "Por que desviamos", "O que fazer", "Composição do custo"]);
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
  await expect(page.getByText("Carregando custos, orçamento e projeção")).toHaveCount(0);
});

test("shows empty states for a period without data", async ({ page }) => {
  await page.goto("/dashboard?start=2024-01-01&end=2024-01-31");

  await expect(page.getByText("Sem lançamentos no período")).toBeVisible();
  await expect(kpi(page, "Custo total")).toHaveText("R$ 0,00");
});

test("recovers from a failed request", async ({ page }) => {
  await page.route("**/api/v1/budgets/variance?*", (route) => route.fulfill({ status: 503, json: { detail: "indisponível" } }));
  await page.goto("/dashboard");

  await expect(page.getByRole("alert").filter({ hasText: "erro interno" })).toBeVisible();
  await page.unroute("**/api/v1/budgets/variance?*");
  await page.getByRole("button", { name: "Tentar novamente" }).click();
  await expect(kpi(page, "Custo total")).toHaveText("R$ 14.809.110,47");
});

test("crosses centers and months in the matrix and changes the measure", async ({ page }) => {
  await page.goto("/dashboard");
  const matrix = page.getByRole("region", { name: "Matriz de desvio por centro e mês" });
  const operations = matrix.getByRole("row", { name: /^Operações/ });

  await expect(matrix.getByRole("columnheader")).toHaveCount(8);
  await expect(operations.getByRole("cell").last()).toHaveText("+34,0%");
  await page.getByRole("radio", { name: "Desvio em R$" }).check();
  await expect(operations.getByRole("cell").last()).toHaveText("+R$ 1.182.641,27");
  await page.getByRole("radio", { name: "Realizado" }).check();
  await expect(operations.getByRole("cell").last()).toHaveText("R$ 4.665.641,27");
});

test("exports budget deviations and unusual values as CSV", async ({ page }) => {
  await page.goto("/dashboard");
  await expect(kpi(page, "Custo total")).toBeVisible();

  const budget = await downloadLines(page, "Baixar desvios em CSV");
  expect(budget.name).toBe("desvio-orcamentario-2025-08-01-2026-01-31.csv");
  expect(budget.lines.find((line) => line.startsWith('"Operações"'))).toBe('"Operações";"3483000";"4665641,27";"1182641,27";"33,95";"Acima"');
  expect(budget.lines).toHaveLength(7);

  const anomalies = await downloadLines(page, "Baixar em CSV");
  expect(anomalies.lines).toHaveLength(9);
});

test("carries the overrun to the simulator", async ({ page }) => {
  await page.goto("/dashboard");
  await page.getByRole("link", { name: "Montar plano para cobrir o desvio" }).click();

  await expect(page).toHaveURL(/\/simulacoes\?start=2025-08-01&end=2026-01-31&meta=\d+/);
  const target = new URL(page.url()).searchParams.get("meta") ?? "";
  await expect(page.getByLabel("Meta de economia (R$)")).toHaveValue(target);
  await expect(page.getByLabel("Data inicial")).toHaveValue("2025-08-01");
});

test("keeps the filtered center in the plan", async ({ page }) => {
  await page.goto("/dashboard?start=2025-08-01&end=2026-01-31&center=2");
  await page.getByRole("link", { name: "Montar plano para cobrir o desvio" }).click();

  await expect(page.getByLabel("Cortar em")).toHaveValue("2");
  await page.getByRole("button", { name: "Encontrar plano" }).click();
  const plan = page.getByRole("region", { name: "Plano de cortes por centro e categoria" });
  await expect(plan.getByRole("row").nth(1)).toBeVisible();
  expect(new Set(await plan.locator("tbody tr td:first-child").allInnerTexts())).toEqual(new Set(["Tecnologia"]));
});

test("a link to a section scrolls to it once the data arrives", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("link", { name: "Por que desviamos?" }).click();

  await expect(page.getByRole("heading", { name: "Por que desviamos" })).toBeInViewport();
});
