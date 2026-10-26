import { expect, test } from "@playwright/test";

const PAGES = [
  { path: "/", heading: /Centro de comando/ },
  { path: "/dashboard", heading: /Dashboard de custos/ },
  { path: "/simulacoes", heading: /Planeje, simule e salve/ },
  { path: "/bi", heading: /Camada analítica/ }
];

for (const { path, heading } of PAGES) {
  test(`${path} renders without overflow or console errors`, async ({ page }) => {
    const errors: string[] = [];
    page.on("console", (message) => message.type() === "error" && errors.push(message.text()));

    await page.goto(path);

    await expect(page.getByRole("heading", { level: 1, name: heading })).toBeVisible();
    await expect(page.getByRole("complementary", { name: "Aviso de modo demonstração" })).toBeVisible();
    // Measure after data-driven sections (tables, charts) have rendered.
    await page.waitForLoadState("networkidle");
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    expect(overflow).toBeLessThanOrEqual(0);
    expect(errors).toEqual([]);
  });
}

test("main navigation reaches every section", async ({ page, isMobile }) => {
  await page.goto("/");
  for (const label of ["Dashboard", "Simulações", "BI", "Início"]) {
    if (isMobile) {
      await page.getByRole("button", { name: "Menu" }).click();
    }
    await page.getByRole("navigation", { name: "Navegação principal" }).getByRole("link", { name: label }).click();
    // On mobile the menu closes after navigating, so the active link may be hidden.
    await expect(page.locator("#main-navigation").getByRole("link", { name: label, exact: true, includeHidden: true })).toHaveAttribute(
      "aria-current",
      "page"
    );
  }
});
