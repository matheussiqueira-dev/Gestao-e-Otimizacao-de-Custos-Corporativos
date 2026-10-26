import { expect, type Page, test } from "@playwright/test";

const kpiValue = (page: Page, label: string) => page.getByRole("article", { name: `Indicador ${label}` }).locator(".metric-value");

test.describe("closing forecast", () => {
  test("projects the year-end against the annual budget", async ({ page }) => {
    await page.goto("/dashboard");

    const forecast = page.getByRole("region", { name: "Projeção de fechamento do ano" });
    await expect(kpiValue(page, "Fechamento projetado 2026")).toHaveText("R$ 29.148.934,91");
    await expect(kpiValue(page, "Orçamento anual")).toHaveText("R$ 23.167.800,00");
    await expect(forecast.getByRole("img", { name: /projeção até dezembro/ })).toBeVisible();
    await expect(forecast.getByRole("region", { name: "Tabela de fechamento projetado por centro" }).getByRole("row")).toHaveCount(6);
  });

  test("backtests from an earlier month", async ({ page }) => {
    await page.goto("/dashboard");
    await expect(kpiValue(page, "Fechamento projetado 2026")).toBeVisible();

    await page.getByLabel("Projetar a partir de").fill("2025-06");

    await expect(kpiValue(page, "Fechamento projetado 2025")).toHaveText("R$ 27.382.376,28");
    await expect(page.getByText(/Backtest: o modelo usou dados só até jun/)).toBeVisible();

    await page.getByRole("button", { name: "Usar dados mais recentes" }).click();
    await expect(kpiValue(page, "Fechamento projetado 2026")).toBeVisible();
  });

  test("drops the budget comparison when filtering by category", async ({ page }) => {
    await page.goto("/dashboard?start=2025-08-01&end=2026-01-31&category=8");

    await expect(kpiValue(page, "Orçamento anual")).toHaveText("—");
    await expect(page.getByText("O orçamento é definido por centro de custo: filtros de projeto e categoria não se aplicam a esta tabela.")).toBeVisible();
  });
});

test("analytics panels honor the cost center filter", async ({ page }) => {
  await page.goto("/dashboard?start=2025-08-01&end=2026-01-31&center=3");

  const waste = page.getByRole("region", { name: "Tabela de desperdícios recentes" });
  await expect(waste.getByRole("row").nth(1)).toBeVisible();
  const centers = await waste.locator("tbody tr td:first-child").allInnerTexts();
  expect(new Set(centers)).toEqual(new Set(["Marketing"]));
});

test("explains a budget variance with a traceable narrative", async ({ page }) => {
  await page.goto("/dashboard");
  const budget = page.getByRole("region", { name: "Tabela de variação orçamentária" });
  await budget.getByRole("row", { name: /Operacoes/ }).getByRole("button", { name: "Explicar desvio" }).click();

  const explanation = page.locator("#explicacao-desvio");
  await expect(page.getByRole("heading", { name: "Por que Operacoes desviou do orçamento?" })).toBeVisible();
  await expect(explanation.getByRole("listitem").first()).toHaveText(
    "Operacoes ficou R$ 1.182.641,27 (34,0%) acima do orçado entre ago. de 25 e jan. de 26."
  );
  await expect(explanation).toContainText("Há uma mudança de patamar a partir de set. de 25");
  await expect(explanation.getByRole("list", { name: "Contribuição de cada categoria para o desvio" }).getByRole("listitem")).toHaveCount(5);

  await page.getByRole("button", { name: "Fechar explicação" }).click();
  await expect(explanation).toHaveCount(0);
});

test.describe("goal seek", () => {
  test("fills the budget gap and builds a feasible plan", async ({ page }) => {
    await page.goto("/simulacoes");
    await expect(page.getByLabel("Data inicial")).toHaveValue("2026-01-01");

    await page.getByRole("button", { name: "Usar o gap do orçamento no período" }).click();
    await expect(page.getByLabel("Meta de economia (R$)")).toHaveValue("353524");
    await page.getByRole("button", { name: "Encontrar plano" }).click();

    const plan = page.locator("#resultado-goal-seek");
    await expect(kpiValue(page, "Economia do plano")).toHaveText("R$ 353.524,00");
    await expect(plan.getByRole("alert")).toHaveCount(0);

    await page.getByRole("button", { name: "Aplicar plano ao cenário" }).click();
    await expect(page.getByText(/Plano aplicado como cortes absolutos por centro/)).toBeVisible();
    await page.getByRole("button", { name: "Executar simulação" }).click();
    // Center cuts are applied in whole cents, so the simulation may differ from the plan by a few cents.
    await expect(
      page.getByRole("region", { name: "Resultado da simulação" }).getByRole("article", { name: "Indicador Economia estimada" }).locator(".metric-value")
    ).toHaveText(/^R\$\s353\.524,0\d$/);
  });

  test("reports an infeasible target and respects protected categories", async ({ page }) => {
    await page.goto("/simulacoes");
    await page.getByLabel("Meta de economia (R$)").fill("99000000");
    await page.getByRole("checkbox", { name: "Folha Salarial" }).check();
    await page.getByRole("button", { name: "Encontrar plano" }).click();

    const plan = page.locator("#resultado-goal-seek");
    await expect(plan.getByRole("alert")).toContainText("Meta inviável com teto de 20,0%");
    await expect(plan.getByRole("region", { name: "Plano de cortes por centro e categoria" })).not.toContainText("Folha Salarial");
  });
});
