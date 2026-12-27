import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";

import { PAGES } from "./helpers";

for (const path of PAGES) {
  test(`${path} has no WCAG 2.1 A/AA violations`, async ({ page }) => {
    await page.goto(path);
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    // Let data-driven sections settle before scanning.
    await page.waitForLoadState("networkidle");
    await page.emulateMedia({ reducedMotion: "reduce" });

    const results = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"]).analyze();

    const summary = results.violations.map((violation) => `${violation.id} (${violation.impact}): ${violation.nodes.map((node) => node.target.join(" ")).slice(0, 3).join(" | ")}`);
    expect(summary).toEqual([]);
  });
}

test("keyboard users can skip the header, filter and open an explanation", async ({ page }) => {
  await page.goto("/dashboard");
  await expect(page.getByRole("region", { name: "Tabela de variação orçamentária" })).toBeVisible();

  await page.keyboard.press("Tab");
  await expect(page.getByRole("link", { name: "Pular para o conteúdo" })).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(page.locator("#main-content")).toBeFocused();

  const explain = page.getByRole("button", { name: "Explicar desvio de Marketing" });
  await explain.focus();
  await page.keyboard.press("Enter");
  await expect(page.getByRole("heading", { name: "Por que Marketing desviou do orçado?" })).toBeFocused();
});

// 1280 px at 200% zoom lays out as 640 px; 400% (WCAG 1.4.10) as 320 px.
for (const width of [640, 320]) {
  for (const path of PAGES) {
    test(`${path} reflows at ${width} px`, async ({ page }) => {
      await page.setViewportSize({ width, height: 720 });
      await page.goto(path);
      await page.waitForLoadState("networkidle");
      expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
    });
  }
}
