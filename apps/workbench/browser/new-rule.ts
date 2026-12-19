// New rule, as a person starts one: its type, then where it runs, then the form. Nate's order of Dec 18, Phase H, item 13.
import { expect, type Page } from "@playwright/test";

export async function newRule(page: Page, type: "Sort" | "Flag" | "Rate" = "Sort", where: "brief" | "asked" = "brief"): Promise<void> {
  await page.getByRole("button", { name: "New rule", exact: true }).click();
  await page.locator(`[data-type-card="${type.toLowerCase()}"]`).click();
  await page.locator(`[data-where="${where}"]`).click();
  await expect(page.locator(`[data-rule-form="${type.toLowerCase()}"]`)).toBeVisible();
}
