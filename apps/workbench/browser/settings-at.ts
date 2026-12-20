// The way to Settings' own pages, to the menu at the rail's foot, and to Sign out, as a person goes: for every browser check that needs one.
import { expect, type Locator, type Page } from "@playwright/test";

export const foot = (page: Page): Locator => page.locator("[data-rail-foot]");
export const menu = (page: Page): Locator => page.locator("[data-rail-menu]");
/** Opens the menu at the rail's foot: on a phone the rail first. */
export async function openMenu(page: Page): Promise<Locator> {
  if (!(await foot(page).isVisible())) await page.locator("[data-phone-rail], [data-rail-toggle]").first().click();
  if (!(await menu(page).isVisible())) await foot(page).locator("[data-rail-who]").click();
  await expect(menu(page)).toBeVisible();
  return menu(page);
}
/** Opens Integrations or People, by the gear in that menu. */
export async function inSettings(page: Page, which: "integrations" | "people"): Promise<Locator> {
  const row = page.locator(`[data-settings-row="${which}"]`);
  if (!(await row.isVisible())) await (await openMenu(page)).getByRole("button", { name: "Settings", exact: true }).click();
  await row.click();
  const at = page.locator(`[data-settings-page="${which}"]`);
  await expect(at).toBeVisible();
  return at;
}
export const signOut = async (page: Page): Promise<void> => (await openMenu(page)).getByRole("button", { name: "Sign out", exact: true }).click();
