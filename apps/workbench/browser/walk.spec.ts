// The walk Nate clicks through, from a visitor's first look to a signed line and the deploy after: the hosted workbench's real
// page and its real server, over stand-ins, as one file opened by itself. It is also what checks that a race and a sign work on the
// page, until Nate has seen them and the workbench shows them.
import { spawnSync } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

import { expect, type Page, test } from "@playwright/test";
import { signOut } from "./settings-at.ts";

test.describe.configure({ mode: "serial" });
let dir = "";
let page_ = "";
test.beforeAll(() => {
  test.setTimeout(120_000);
  dir = mkdtempSync(join(tmpdir(), "lines-walk-"));
  const r = spawnSync(`node scripts/review.mjs "${dir}" flow`, { cwd: fileURLToPath(new URL("..", import.meta.url)), shell: true, encoding: "utf8" });
  expect(r.status, `${r.stdout}${r.stderr}`).toBe(0);
  page_ = pathToFileURL(join(dir, "workbench-flow.html")).href;
});
test.afterAll(() => {
  if (dir) rmSync(dir, { recursive: true, force: true });
});

const button = (page: Page, name: string | RegExp) => page.getByRole("button", { name, exact: true });
const step = (page: Page) => page.getByRole("region", { name: "The walk" }).locator("strong");
const RULE = "needs-a-repro";
const open = async (page: Page) => {
  page.setDefaultTimeout(8_000);
  const asked: string[] = [];
  const wrong: string[] = [];
  page.on("request", (r) => void (/^(file|data|blob):/.test(r.url()) ? 0 : asked.push(r.url())));
  page.on("pageerror", (e) => wrong.push(String(e)));
  page.on("console", (m) => void (m.type() === "error" ? wrong.push(m.text()) : 0));
  await page.goto(page_);
  await expect(page.locator("[data-ruleset]")).toBeVisible();
  return { asked, wrong };
};
/** Signed in, with the made rule converted. */
const converted = async (page: Page) => {
  const seen = await open(page);
  await page.locator("[data-ruleset]").getByRole("button", { name: "Sign in", exact: true }).click();
  await button(page, "Sign in with GitHub").click();
  await button(page, /, the owner$/).click();
  await expect(page.locator("[data-rules-bar]")).toBeVisible();
  await page.locator(`[data-rule-row="${RULE}"]`).getByRole("button", { name: "Convert" }).click();
  await expect(page.locator(`[data-rule-row="${RULE}"]`)).toContainText("Accepted");
  return seen;
};

test("the whole walk: refused, signed in, converted, raced, signed, the commit, and live", async ({ page }) => {
  test.setTimeout(90_000);
  const seen = await open(page);
  await expect(step(page)).toHaveText("Step 1 of 7");
  await page.locator("[data-ruleset]").getByRole("button", { name: "Sign in", exact: true }).click();
  await expect(page.getByText("Sign in, or create an account to ask to join.")).toBeVisible();
  await expect(step(page)).toHaveText("Step 2 of 7");
  await button(page, "Sign in with GitHub").click();
  await button(page, /^mallory/).click();
  await expect(page.getByText("You have no account here yet.")).toBeVisible();
  await expect(page.getByText("You came from GitHub as mallory")).toBeVisible();
  await button(page, "Try another account").click();
  await button(page, /, the owner$/).click();
  await expect(step(page)).toHaveText("Step 3 of 7");
  const row = page.locator(`[data-rule-row="${RULE}"]`);
  await row.getByRole("button", { name: "Convert" }).click();
  await expect(row).toContainText("Accepted");
  await expect(step(page)).toHaveText("Step 4 of 7");

  await row.getByRole("button", { name: "Race", exact: true }).click();
  const panel = row.locator("[data-race-panel]");
  await expect(panel.getByRole("checkbox", { name: /made-up\/keeps-3/ })).toBeDisabled();
  await panel.getByRole("checkbox", { name: /made-up\/quick-1/ }).check();
  await panel.getByRole("checkbox", { name: /made-up\/careful-2/ }).check();
  await panel.getByRole("button", { name: "See the cost" }).click();
  await expect(panel.locator("[data-race-cost]")).toContainText("150 cases, 2 models: 300 calls, for about 2.3 cents. Nothing has been called yet.");
  await panel.getByRole("button", { name: "Race", exact: true }).click();
  await expect(panel.locator("[data-race-status]")).toContainText(/Racing: \d+ of 300 calls back|Finished: 300 of 300 calls came back/);
  await expect(panel.locator('[data-raced="made-up/careful-2"]')).toContainText("Right 94%");
  await expect(step(page)).toHaveText("Step 5 of 7");

  const one = panel.locator('[data-raced="made-up/careful-2"]');
  await expect(one).toContainText("Below 0.62, it asks you. From 0.62 up, it suggests an answer. From 0.93 up, it files by itself, and you can undo it.");
  await one.getByRole("button", { name: "Sign these lines" }).click();
  const sign = one.getByRole("button", { name: "Sign", exact: true });
  await expect(sign).toBeDisabled();
  await one.getByRole("textbox").fill(RULE);
  await sign.click();
  // Signing answers, and then Rules reads the rules again: wait on those two, never on a time. Dec 11, a fixed five seconds
  // ran out under load before the second read was back.
  await expect(page.getByRole("status").filter({ hasText: "lines are signed" })).toBeVisible({ timeout: 30_000 });
  await expect(page.locator("[data-ruleset]:not([data-reading])")).toBeVisible({ timeout: 30_000 });
  await expect(row).toContainText("Signed");
  await expect(step(page)).toHaveText("Step 6 of 7");
  await page.getByRole("link", { name: /github\.com/ }).click();
  await expect(page.getByRole("dialog", { name: "The commit" })).toContainText(`rules/${RULE}: signed for made-up/careful-2`);
  await button(page, "Back to Lines").click();
  await expect(page.locator("[data-rules-bar]")).toContainText("Live", { timeout: 20_000 });
  await expect(step(page)).toHaveText("That is all of it");
  expect(seen).toEqual({ asked: [], wrong: [] });
});

test("a cap over this Lines' own needs a typed yes, and one under the cost is refused before it is asked", async ({ page }) => {
  await converted(page);
  const row = page.locator(`[data-rule-row="${RULE}"]`);
  await row.getByRole("button", { name: "Race", exact: true }).click();
  await row.getByRole("checkbox", { name: /careful-2/ }).check();
  await row.getByRole("button", { name: "See the cost" }).click();
  const cap = row.getByLabel("Spend no more than, in dollars");
  const race = row.getByRole("button", { name: "Race", exact: true });
  await expect(cap).toHaveValue("0.05");
  for (const bad of ["", "lots", "-1", "0.001"]) {
    await cap.fill(bad);
    await expect(race).toBeDisabled();
  }
  await cap.fill("0.10");
  await expect(row).toContainText("own cap of 5 cents. Type yes to let it.");
  await expect(race).toBeDisabled();
  await row.getByLabel(/Type yes to let it/).fill("yes");
  await race.click();
  await expect(row.locator("[data-raced]")).toHaveCount(1);
});

test("a race found before is there the next time, and nothing about a race shows to a visitor", async ({ page }) => {
  await converted(page);
  const row = page.locator(`[data-rule-row="${RULE}"]`);
  await row.getByRole("button", { name: "Race", exact: true }).click();
  await row.getByRole("checkbox", { name: /quick-1/ }).check();
  await row.getByRole("button", { name: "See the cost" }).click();
  await row.getByRole("button", { name: "Race", exact: true }).click();
  await expect(row.locator("[data-raced]")).toHaveCount(1);
  await page.reload();
  await row.getByRole("button", { name: "Race", exact: true }).click();
  await expect(row.locator("[data-raced]")).toHaveCount(1);
  await expect(row).toContainText("It never files by itself.");
  await signOut(page);
  await expect(page.locator("[data-rules-folder]")).toContainText("Only this Lines' admins can change one.");
  await expect(page.getByRole("button", { name: "Race", exact: true })).toHaveCount(0);
});
