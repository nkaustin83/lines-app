// A server that does not say who is signed in, or not in time. The page says that no answer came, and it never reads as signed out, or as a
// Lines with no sign-in, since the person may well be signed in. The page is the dev server's own, and the server is made up, so nothing leaves this machine.
import { expect, type Route, test } from "@playwright/test";

import { LOST } from "../server/agent-sign-in.ts";
import { forgetSettings, type SettingsPool, settingsEnv, withSettings } from "../server/settings.ts";
import { type Env, who } from "../server/sign-in.ts";
import { realLibrary } from "../test/real-library.ts";
import { answers, at, broken, onTwoLines, owner, PHONES, shot, SPACINGS, wholeAt } from "./lines-at.ts";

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
  // What its own server says while its database gives no answer: server/no-answer.test.ts holds it there.
  ["answers with a 503, since its database gives none", (r: Route) => r.fulfill({ status: 503, contentType: "application/json", body: JSON.stringify({ why: "This Lines could not reach its database. Try again in a moment." }) })],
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

const SET: Env = { BETTER_AUTH_SECRET: "a made-up Secret 4 the tests, long enough", LINES_GITHUB_CLIENT_ID: "Iv23made", LINES_GITHUB_CLIENT_SECRET: "made-up-client-secret", LINES_ADMINS: `${owner}:7` };
for (const [what, set] of [["where the person is signed in", SET], ["that has never read what is set up here", {}]] as const)
  test(`this Lines' own server, while its database gives no answer, ${what}: the page says that no answer came, and one press looks again once it is back`, async ({ page, baseURL }) => {
    // Their sign-in is the real library's, over the same database.
    const lib = await realLibrary({ ...SET, BETTER_AUTH_URL: baseURL! });
    lib.s.gitHub.says = { ...lib.s.gitHub.says, login: owner, id: 7 };
    const browser = lib.browser();
    await browser.comes({ env: { ...SET, BETTER_AUTH_URL: baseURL! }, auth: () => lib.auth });
    forgetSettings();
    const base: Env = { BETTER_AUTH_URL: baseURL!, ...set };
    const env = settingsEnv(base);
    const route = withSettings({ handler: (request: Request) => who(request, { env, auth: () => ("BETTER_AUTH_SECRET" in set ? lib.auth : null) }) }, () => lib.pool as unknown as SettingsPool, base);
    lib.silent({ from: 1, as: Object.assign(new Error("connect ECONNREFUSED made-up.example"), { code: "ECONNREFUSED" }) });
    await answers(page, []);
    await page.route("**/eve/v1/lines/who", async (r) => {
      const got = await route.handler(new Request(r.request().url(), { headers: { cookie: [...browser.jar].map(([k, v]) => `${k}=${v}`).join("; ") } }));
      await r.fulfill({ status: got.status, headers: Object.fromEntries(got.headers), body: await got.text() });
    });
    await page.goto("/admin.html");
    const alone = page.locator("[data-alone]");
    await expect(alone.getByRole("heading")).toHaveText("No answer yet", { timeout: 15_000 });
    await expect(alone.locator("p")).toHaveText("This Lines could not say who is signed in. Reload the page to look again.");
    await expect(page.locator("button, a, input")).toHaveText(["Reload"]);
    expect(await page.evaluate(() => document.body.innerText)).not.toMatch(/ECONN|made-up/);
    lib.silent();
    await alone.getByRole("button", { name: "Reload" }).click();
    if (set === SET) await expect(page.locator("[data-rail-go]").first()).toBeVisible({ timeout: 15_000 });
    else await expect(alone.locator("p")).toHaveText("Sign-in is not set up here yet. This Lines' owner sets it up.", { timeout: 15_000 });
    await lib.end();
  });

test("Allow pressed while the database gives no answer: the page says so, and not that nothing was allowed, each statement whole on its line; and Allow can be pressed again", async ({ page }) => {
  const { says, posts } = await answers(page, []);
  says["agents"] = () => ({ agent: { clientId: "https://agent.example/client.json", name: "Made-up Agent", from: "agent.example", sentTo: ["http://localhost:53123"], elsewhere: false, since: null } });
  let pressed = 0;
  // What its own server says then: server/silent-sign-in.test.ts holds it there.
  posts["auth/oauth2/consent"] = () => (pressed++, { status: 503, body: { error: "server_error", error_description: LOST } });
  await page.goto("/admin.html?client_id=https%3A%2F%2Fagent.example%2Fclient.json&scope=lines.ask&sig=made-up");
  const allow = page.locator("[data-allow]");
  const press = allow.getByRole("button", { name: "Allow", exact: true });
  await press.click({ timeout: 15_000 });
  const said = allow.locator("[data-wx-never-folded]");
  await expect(said).toHaveText(LOST);
  expect(await onTwoLines(page, said)).toEqual([]);
  await wholeAt(page, said, "Allow, with no answer");
  for (const [scheme, width] of [["light", 390], ["dark", 390], ["light", 1280]] as const) {
    await page.emulateMedia({ colorScheme: scheme });
    await page.reload();
    await press.click({ timeout: 15_000 });
    await expect(said).toHaveText(LOST);
    await at(page, width, "comfortable");
    await shot(page, `allow-lost-${width}-${scheme}`);
  }
  await press.click();
  await expect.poll(() => pressed).toBe(5);
});
