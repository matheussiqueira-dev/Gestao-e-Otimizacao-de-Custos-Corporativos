import { readFile } from "node:fs/promises";

import type { Locator, Page } from "@playwright/test";

/** The same suite also runs against the full stack: E2E_DATA_SOURCE=api E2E_PORT=3000. */
export const IS_DEMO = process.env.E2E_DATA_SOURCE !== "api";

export const PAGES = ["/", "/dashboard", "/simulacoes", "/relatorio", "/bi"];

export const kpi = (scope: Page | Locator, label: string) =>
  scope.getByRole("article", { name: `Indicador ${label}`, exact: true }).locator(".metric-value");

/** Clicks and returns the lines of the CSV it downloads. */
export async function downloadLines(page: Page, button: string): Promise<{ name: string; lines: string[] }> {
  const pending = page.waitForEvent("download");
  await page.getByRole("button", { name: button }).click();
  const download = await pending;
  const text = await readFile(await download.path(), "utf-8");
  return { name: download.suggestedFilename(), lines: text.replace(/^\uFEFF/, "").split("\n") };
}
