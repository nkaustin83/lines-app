// The look Settings offers: Lines' own alone, in Geist. Planning's call, Dec 11: hide the other apps' names on screen. The
// orchestrator's order, Dec 11, from the engine's look check: Lines' pages use Geist and Geist Mono alone, never IBM Plex.
import { readFileSync } from "node:fs";

import { expect, test } from "@playwright/test";

const { github: owner } = JSON.parse(readFileSync(new URL("../../../config/owner.json", import.meta.url), "utf8")) as { github: string };

test("Settings offers Lines' look alone, names no other of Nate's apps, and the page is in Geist", async ({ page }) => {
  await page.goto("/?layout=canvas");
  await page.getByRole("button", { name: /^.?\s*Settings$/ }).click();
  await expect(page.getByRole("button", { name: "WX vanilla" })).toHaveCount(0);
  await expect(page.getByText(/sesh/i)).toHaveCount(0);
  const fonts = await page.evaluate(() => [getComputedStyle(document.body).fontFamily, getComputedStyle(document.documentElement).getPropertyValue("--wx-font-ui"), getComputedStyle(document.documentElement).getPropertyValue("--wx-font-mono")].join(" | "));
  expect(fonts).toMatch(/Geist/);
  expect(fonts).not.toMatch(/Plex/);
});

test("someone who had picked a look that is gone is in Lines' own", async ({ page }) => {
  await page.goto("/?layout=canvas");
  await expect(page.locator("[data-ruleset]")).toBeVisible();
  for (const gone of ["seshm-classic", "vanilla"]) {
    await page.evaluate(([who, look]) => localStorage.setItem(`wx.settings.${who}`, JSON.stringify({ look, mode: "dark", spacing: "comfortable", strip: "strip" })), [owner, gone] as const);
    await page.reload();
    await expect(page.locator("[data-ruleset]")).toBeVisible();
    await expect(page.locator("html")).toHaveAttribute("data-look", "lines");
    await expect(page.locator("html")).toHaveAttribute("data-mode", "dark");
  }
});
