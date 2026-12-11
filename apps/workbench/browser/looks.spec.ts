// The looks Settings offers: the base's plain one and Lines' own. Planning's call, Dec 11: hide the other apps' names on screen.
import { readFileSync } from "node:fs";

import { expect, test } from "@playwright/test";

const { github: owner } = JSON.parse(readFileSync(new URL("../../../config/owner.json", import.meta.url), "utf8")) as { github: string };

test("Settings offers two looks, and names no other of Nate's apps", async ({ page }) => {
  await page.goto("/?layout=canvas");
  await page.getByRole("button", { name: /^.?\s*Settings$/ }).click();
  const look = page.getByRole("group", { name: "Look" });
  await expect(look.getByRole("button")).toHaveText(["WX vanilla", "Lines"]);
  await expect(page.getByText(/sesh/i)).toHaveCount(0);
});

test("someone who had picked a look that is gone is in Lines' own", async ({ page }) => {
  await page.goto("/?layout=canvas");
  await expect(page.locator("[data-ruleset]")).toBeVisible();
  await page.evaluate((who) => localStorage.setItem(`wx.settings.${who}`, JSON.stringify({ look: "seshm-classic", mode: "dark", spacing: "comfortable", strip: "strip" })), owner);
  await page.reload();
  await expect(page.locator("[data-ruleset]")).toBeVisible();
  await expect(page.locator("html")).toHaveAttribute("data-look", "lines");
  await expect(page.locator("html")).toHaveAttribute("data-mode", "dark");
});
