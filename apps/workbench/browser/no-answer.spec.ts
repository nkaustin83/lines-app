// A server that does not say who is signed in, or not in time. The page says that no answer came, and it never reads as signed out, or as a
// Lines with no sign-in, since the person may well be signed in. The page is the dev server's own, and the server is made up, so nothing leaves this machine.
import { expect, type Route, test } from "@playwright/test";

import { answers, at, broken, PHONES, shot, SPACINGS } from "./lines-at.ts";

test("a server that never says who is signed in: after 15 seconds the page says so, shows no way in, and a reload looks again", async ({ page }) => {
  test.setTimeout(90_000);
  await answers(page, []);
  let answersNow = false;
  await page.route("**/eve/v1/lines/who", (r) => (answersNow ? r.fallback() : undefined));
  // A page takes light or dark once, as it opens. This one opens in the dark, and is then drawn in each.
  await page.emulateMedia({ colorScheme: "dark" });
  await page.goto("/admin.html");
  const alone = page.locator("[data-alone]");
  await expect(alone.locator("p")).toHaveText("This Lines did not answer within 15 seconds. Reload the page to look again.", { timeout: 25_000 });
  await expect(alone.getByRole("heading")).toHaveText("No answer yet");
  await expect(page).toHaveTitle("No answer yet");
  // Its one button looks again. Nothing of signing in or out, and nothing of the workbench behind it.
  await expect(page.locator("button, a, input")).toHaveText(["Reload"]);
  expect(await page.evaluate(() => document.body.innerText)).not.toMatch(/sign|account|set up/i);
  await expect(page.locator("[data-region], [data-ruleset]")).toHaveCount(0);
  await expect(page.locator("html")).toHaveAttribute("data-mode", "dark");
  for (const scheme of ["dark", "light"] as const) {
    await page.evaluate((mode) => void (document.documentElement.dataset["mode"] = mode), scheme);
    for (const spacing of SPACINGS)
      for (const width of [...PHONES, 1280]) {
        await at(page, width, spacing);
        expect(await broken(alone), `${spacing} at ${width}`).toEqual([]);
        if (spacing === "comfortable" && (width === 390 || width === 1280)) await shot(page, `no-answer-${width}-${scheme}`);
      }
  }
  answersNow = true;
  await alone.getByRole("button", { name: "Reload" }).click();
  await expect(page.locator("[data-rail-go]").first()).toBeVisible({ timeout: 15_000 });
});

const NO_WAYS = { github: false, google: false, email: false };
for (const [how, meets] of [
  ["answers with a 500", (r: Route) => r.fulfill({ status: 500, contentType: "application/json", body: JSON.stringify({ why: "Made up." }) })],
  ["answers with a page and not JSON", (r: Route) => r.fulfill({ status: 200, contentType: "text/html", body: "<!doctype html><p>Made up.</p>" })],
  ["cannot be reached", (r: Route) => r.abort()],
] as const)
  test(`a server that ${how} when asked who is signed in: the page says it could not say, and not that sign-in is not set up`, async ({ page }) => {
    await answers(page, []);
    await page.route("**/eve/v1/lines/who", meets);
    await page.goto("/admin.html");
    const alone = page.locator("[data-alone]");
    await expect(alone.locator("p")).toHaveText("This Lines could not say who is signed in. Reload the page to look again.", { timeout: 15_000 });
    await expect(page.locator("button, a, input")).toHaveText(["Reload"]);
    for (const width of [...PHONES, 1280]) {
      await at(page, width, "comfortable");
      expect(await broken(alone), String(width)).toEqual([]);
    }
    await page.unroute("**/eve/v1/lines/who", meets);
    await alone.getByRole("button", { name: "Reload" }).click();
    await expect(page.locator("[data-rail-go]").first()).toBeVisible({ timeout: 15_000 });
  });

test("a new Lines with nothing set says that sign-in is not set up, and one that is signed out shows its ways in", async ({ page }) => {
  await answers(page, []);
  let says: object = { setUp: false, ways: NO_WAYS, handle: null };
  await page.route("**/eve/v1/lines/who", (r) => r.fulfill({ contentType: "application/json", body: JSON.stringify(says) }));
  await page.goto("/admin.html");
  const alone = page.locator("[data-alone]");
  await expect(alone.getByRole("heading")).toHaveText("Sign in to Lines", { timeout: 15_000 });
  await expect(alone.locator("p")).toHaveText("Sign-in is not set up here yet. This Lines' owner sets it up.");
  await expect(alone.getByRole("button")).toHaveText(["Back to Lines"]);
  says = { setUp: true, ways: { ...NO_WAYS, github: true }, handle: null };
  await page.reload();
  await expect(alone.locator("p").first()).toHaveText("Sign in, or create an account to ask to join.");
  await expect(alone.getByRole("button", { name: /GitHub/ }).first()).toBeVisible();
});
