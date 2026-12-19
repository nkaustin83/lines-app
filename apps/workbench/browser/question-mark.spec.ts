// Door 13, taken at the base's 0.6.5: a field in a Canvas is a field. A ? typed in a field of A new rule stays in the field,
// and the base's keys page stays shut. A ? outside a field still opens the keys page. And a right click in a field opens the
// browser's own menu. Until 0.6.5 Lines stopped the ? itself, by Nate's pick, Dec 9: "Lines stops it now, WX later".
import { expect, type Page, test } from "@playwright/test";

import { newRule as start } from "./new-rule.ts";

/** The form of a new rule, in Rules. */
const newRule = async (page: Page) => {
  await page.getByRole("button", { name: /Rules/ }).first().click();
  await start(page);
};

const QUESTION = "Is this GitHub issue stale?";

test("a ? typed in A new rule's question stays in the field, and the keys page stays shut", async ({ page }) => {
  await page.goto("/");
  await newRule(page);
  const question = page.locator("[data-rule-question]");
  await expect(question, "A new rule shows its question").toBeVisible();
  await question.click();
  await page.keyboard.type(QUESTION);
  await expect(question).toHaveValue(QUESTION);
  await expect(page.locator("dialog[data-keys-page]")).not.toHaveAttribute("open", "");
});

test("a ? outside a field still opens the keys page", async ({ page }) => {
  await page.goto("/");
  await newRule(page);
  await expect(page.locator("[data-rule-question]")).toBeVisible();
  await page.locator("[data-rule-draft] legend").first().click();
  await page.keyboard.press("?");
  await expect(page.locator("dialog[data-keys-page]")).toHaveAttribute("open", "");
});

test("a right click in A new rule's question opens the browser's own menu, not the base's", async ({ page }) => {
  await page.goto("/");
  await newRule(page);
  const question = page.locator("[data-rule-question]");
  await expect(question).toBeVisible();
  await question.click({ button: "right" });
  await expect(page.locator("[data-wx-menu]")).toHaveCount(0);
  // Off the field, on the rule's own frame, the base's menu still opens, so the check above can fail.
  await page.locator("[data-rule-draft] legend").first().click({ button: "right" });
  await expect(page.locator("[data-wx-menu]").first()).toBeVisible();
});
