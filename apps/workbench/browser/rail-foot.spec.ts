// The rail's foot on one's own computer, where there is no account: the dev server's page, as its owner sees it. Signed in, and as a
// visitor, it is held in hosted.spec.ts and visitor.spec.ts.
import { expect, test } from "@playwright/test";

test("on one's own computer the foot has a name, the theme and the way to Settings, and nothing of an account", async ({ page }) => {
  await page.goto("/?layout=canvas");
  const who = page.locator("[data-rail-who]");
  await expect(who).toBeInViewport({ ratio: 1 });
  await who.click();
  const menu = page.locator("[data-rail-menu]");
  await expect(menu.locator("[data-menu-under]")).toHaveText("On your own computer. There is no account here.");
  await expect(menu.locator("button, a")).toHaveText(["", "", "", "", "Home page", "Docs"]);
  await expect(page.locator("[data-rail-foot]").getByRole("button", { name: "Sign in" })).toHaveCount(0);
  const to = process.env["LINES_PHASE_H"];
  if (to) await page.screenshot({ path: `${to}/13-own-computer-wide-light.png` });
  await menu.getByRole("button", { name: "Settings", exact: true }).click();
  await expect(page.locator("[data-settings]")).toBeVisible();
  await expect(page.locator("[data-settings-row]")).toHaveCount(0);
});
