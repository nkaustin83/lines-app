// Needs you's words, read as the page draws them. Nate's words on wb-needs-you-words, Dec 9: Just say "Nothing needs you
// right now." Door 12, taken at the base's 0.6.4. Planted on "no cases", the words before it, this fails.
import { expect, test } from "@playwright/test";

test("Needs you says only that nothing needs you", async ({ page }) => {
  await page.goto("/");
  await expect(page.locator("[data-hello] p").first()).toHaveText("Nothing needs you right now.");
});
