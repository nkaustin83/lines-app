// The doors Lines takes from the base at 0.6.5 that show on the page: 8, light and dark follow the system; 9, a place's crumb
// is its own name; and 11, the base's parts in Rules look as they do on the page. Door 10's words show only with no rule
// file, so they were planted by hand: docs/handoff/base-pull.md.
import { readFileSync } from "node:fs";

import { expect, test } from "@playwright/test";

const owner = JSON.parse(readFileSync(new URL("../../../config/owner.json", import.meta.url), "utf8")) as { github: string };

test.describe("with the system in dark", () => {
  test.use({ colorScheme: "dark" });

  test("a person not seen yet starts in Lines' look, follows the system as it changes, and a pick in Settings wins", async ({ page }) => {
    const html = page.locator("html");
    await page.goto("/");
    await expect(html).toHaveAttribute("data-look", "lines");
    await expect(html).toHaveAttribute("data-mode", "dark");
    await page.emulateMedia({ colorScheme: "light" });
    await expect(html).toHaveAttribute("data-mode", "light");
    // A pick the mount keeps, as Settings writes it.
    await page.evaluate((key) => localStorage.setItem(key, JSON.stringify({ mode: "dark" })), `wx.lines.settings.${owner.github}`);
    await page.reload();
    await expect(html).toHaveAttribute("data-mode", "dark");
  });

  test("a pick from before the base's 0.6.0, under Lines' own key, still holds", async ({ page }) => {
    await page.addInitScript((key) => localStorage.setItem(key, JSON.stringify({ mode: "light" })), `lines.settings.${owner.github}`);
    await page.goto("/");
    await expect(page.locator("html")).toHaveAttribute("data-mode", "light");
  });
});

test("a Canvas place's crumb is its own name", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("button", { name: /Rules/ }).first().click();
  await expect(page.getByText("Lines / Rules", { exact: true })).toBeVisible();
});

// Rules draws a Button and a Tag, and, with a draft open that says what it lacks, the form. Each is drawn again on the page itself,
// the same words and classes in the same width, and every style the browser computes for it must be the same but four a
// Canvas resets and the base leaves reset. None shows in these parts: no field, no tab, no hyphen, no phone's text growing.
const RESET = ["color-scheme", "tab-size", "text-size-adjust", "-webkit-locale"];
for (const mode of ["light", "dark"] as const) {
  test(`the base's parts in Rules look as they do on the page, in ${mode}`, async ({ page }) => {
    await page.emulateMedia({ colorScheme: mode });
    await page.goto("/");
    await page.getByRole("button", { name: /Rules/ }).first().click();
    await expect(page.locator("[data-ruleset]")).toBeVisible();
    await expect(page.locator("html")).toHaveAttribute("data-mode", mode);
    const got = await page.evaluate((reset) => {
      const root = [...document.querySelectorAll("[data-wx-canvas]")].map((h) => h.shadowRoot).find((r) => r?.querySelector("[data-ruleset]"));
      const list = root?.querySelector<HTMLElement>("[data-ruleset]");
      if (!list) return { differ: ["Rules is not on the page"], seen: [] as string[] };
      const twin = document.createElement("div");
      twin.style.cssText = `position:fixed;top:0;left:0;width:${list.getBoundingClientRect().width}px`;
      twin.append(list.cloneNode(true));
      document.body.append(twin);
      const parts = { Button: "button", Tag: "[data-answer-shape] > span" };
      const differ: string[] = [];
      const seen: string[] = [];
      for (const [name, at] of Object.entries(parts)) {
        const a = list.querySelector(at);
        const b = twin.querySelector(at);
        if (!a || !b) {
          differ.push(`${name} is not drawn`);
          continue;
        }
        const [x, y] = [getComputedStyle(a), getComputedStyle(b)];
        seen.push(`${name} ${x.backgroundColor} ${x.borderTopWidth}`);
        for (const p of Array.from(y)) if (!p.startsWith("--") && !reset.includes(p) && x.getPropertyValue(p) !== y.getPropertyValue(p)) differ.push(`${name}: ${p} is ${x.getPropertyValue(p)}, and ${y.getPropertyValue(p)} on the page`);
      }
      twin.remove();
      return { differ, seen };
    }, RESET);
    expect(got.differ).toEqual([]);
    // They have the page's styles to begin with: each is framed by a line of a pixel.
    expect(got.seen).toHaveLength(2);
    for (const s of got.seen) expect(s).toMatch(/ 1px$/);
  });
}
