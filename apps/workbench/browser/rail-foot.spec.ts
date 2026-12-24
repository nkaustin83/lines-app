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

test("the gear in the menu is as large as a finger needs, its drawing is as large as the others and stands over them, and nothing in the menu is past its side, its focus ring too, on a phone and a desktop, in both spacings", async ({ page }) => {
  const to = process.env["LINES_SHOTS"];
  for (const width of [390, 1280]) {
    await page.setViewportSize({ width, height: 844 });
    await page.goto("/?layout=canvas");
    if (width === 390) await page.locator("[data-phone-rail]").click();
    // By a key, so where the focus is shows too.
    await page.locator("[data-rail-who]").press("Enter");
    const menu = page.locator("[data-rail-menu]");
    const gear = menu.getByRole("button", { name: "Settings", exact: true });
    await expect(gear).toBeFocused();
    for (const spacing of ["comfortable", "compact"] as const) {
      await page.evaluate((s) => void (document.documentElement.dataset["spacing"] = s), spacing);
      await expect.poll(() => page.evaluate(() => document.getAnimations().length), { message: "nothing is still opening" }).toBe(0);
      const got = await gear.evaluate((b) => {
        const r = b.getBoundingClientRect();
        const drawn = b.querySelector("svg")!.getBoundingClientRect();
        const below = [...b.closest("[data-rail-menu]")!.querySelectorAll("a svg")].map((d) => d.getBoundingClientRect());
        const ring = Number.parseFloat(getComputedStyle(b).outlineOffset) + Number.parseFloat(getComputedStyle(b).outlineWidth);
        const reached = [[r.left + 2, r.top + 2], [r.right - 2, r.top + 2], [r.left + 2, r.bottom - 2], [r.right - 2, r.bottom - 2]].every(([x, y]) => b.contains(document.elementFromPoint(x!, y!)));
        return { wide: r.width, high: r.height, drawing: drawn.width, over: below.length === 2 && below.every((d) => Math.abs(d.right - drawn.right) < 0.1 && d.width === drawn.width), ring, reached };
      });
      if (to) await menu.screenshot({ path: `${to}/gear-${width}-${spacing}.png` });
      expect(got, `${width}, ${spacing}`).toEqual({ wide: 32, high: 32, drawing: spacing === "comfortable" ? 16 : 12, over: true, ring: 0, reached: true });
      expect(await menu.evaluate((m) => m.scrollWidth <= m.clientWidth), `${width}, ${spacing}: nothing past the side`).toBe(true);
    }
  }
});
