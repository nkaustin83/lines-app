// The database goes silent as a person presses, and no one can tell whether it was done. What each page then says: nothing that is not
// known, where to look, and each sentence whole on its line. After it, the page reads again, so what was done shows. Each answer of this
// Lines' server is made up, in lines-at.ts and here, with the words the server really says.
import { expect, type Locator, type Page, test } from "@playwright/test";

import { type Answers, answers, at, broken, kept, open, owner, press, row, shot, SHOTS, SPACINGS } from "./lines-at.ts";
import { newRule } from "./new-rule.ts";
import { inSettings } from "./settings-at.ts";

const WIDTHS = [360, 390, 412, 768, 1280];
const SILENT = "This Lines could not reach its database.";
const LOST = (next: string) => ({ status: 503, body: { why: `${SILENT} ${next}` } });

/** The words are in view and whole at each width, in both spacings. */
const whole = async (page: Page, of: Locator, what: string, widths = WIDTHS): Promise<string[]> => {
  const wrong: string[] = [];
  for (const spacing of SPACINGS)
    for (const width of widths) {
      await at(page, width, spacing);
      await of.scrollIntoViewIfNeeded();
      wrong.push(...(await broken(of)).map((w) => `${what}, ${width}, ${spacing}: ${w}`));
      if (!SHOTS || spacing !== "comfortable" || (width !== 390 && width !== 1280)) continue;
      for (const colorScheme of ["light", "dark"] as const) {
        await page.emulateMedia({ colorScheme });
        await at(page, width, spacing);
        await of.scrollIntoViewIfNeeded();
        await shot(page, `${what.replaceAll(" ", "-")}-${width}-${colorScheme}`);
      }
      await page.emulateMedia({ colorScheme: "light" });
    }
  if (widths.length > 1) await at(page, 1280, "comfortable");
  return wrong;
};
const day = "2026-12-20T18:00:00.000Z";
const integrations = ({ says }: Answers) => {
  let ways: { way: string; as: string; at: string; came: boolean }[] = [{ way: "github", as: owner, at: day, came: true }, { way: "google", as: "a.long.made-up.name@at-google.example", at: day, came: false }];
  const keys: object[] = [];
  says["ways"] = () => ({ on: { github: true, google: true, email: true }, ways });
  says["agents"] = () => ({ applications: keys, rule: "type", keys: true, began: day, now: day });
  return { keys, set: (to: typeof ways) => (ways = to), ways: () => ways };
};

test("a way in, taken off or added, and an answer that is lost: the words claim neither, and the list says which it is", async ({ page }) => {
  test.setTimeout(120_000);
  const got = await answers(page, [kept("type")]);
  const mine = integrations(got);
  await open(page, 1);
  const box = (await inSettings(page, "integrations")).locator("[data-ways]");
  // It was not done.
  got.posts["ways"] = () => LOST("Google may still be added. Look again before you press again.");
  await press(box, "Remove Google");
  await press(box, "Remove it");
  const why = box.getByRole("alert");
  await expect(why).toContainText("Google may still be added.");
  await expect(box.locator('[data-way="google"]')).toContainText("a.long.made-up.name@at-google.example");
  const wrong = await whole(page, why, "a way that may still be there");
  // It was.
  got.posts["ways"] = () => (mine.set(mine.ways().filter((w) => w.way !== "google")), LOST("Google may still be added. Look again before you press again."));
  await press(box, "Remove it");
  await expect(box.getByRole("status")).toHaveText("Google is removed. Everywhere else you were signed in is signed out.");
  await expect(box.getByRole("alert")).toHaveCount(0);
  await expect(box.getByRole("button", { name: "Add Google" })).toBeVisible();

  // An address, first with its code not sent, then not added, then added.
  const email = box.locator('[data-way="email"]');
  await press(box, "Add an email address");
  await email.getByLabel("Your email address").fill("me@home.example");
  got.posts["ways"] = () => LOST("Ask for a code again in a minute.");
  await page.keyboard.press("Enter");
  await expect(email.getByRole("alert")).toContainText("Ask for a code again in a minute.");
  wrong.push(...(await whole(page, email.getByRole("alert"), "a code that may not be sent")));
  got.posts["ways"] = (asked) => (asked.do === "code" ? { body: { sent: true } } : LOST("Your address may be added. Look again. If it is not there, ask for a new code."));
  await email.getByLabel("Your email address").press("Enter");
  await email.getByLabel("The code").fill("123456");
  await press(email, "Add it");
  await expect(email.getByRole("alert")).toContainText("Your address may be added.");
  await expect(email.getByLabel("The code"), "the form stays, for a new code").toBeVisible();
  wrong.push(...(await whole(page, email.getByRole("alert"), "an address that may be added")));
  got.posts["ways"] = () => (mine.set([...mine.ways(), { way: "email", as: "me@home.example", at: day, came: false }]), LOST("Your address may be added. Look again. If it is not there, ask for a new code."));
  await press(email, "Add it");
  await expect(box.getByRole("status")).toHaveText("Your email address is added. From now on it opens this account.");
  await expect(email).toContainText("me@home.example");
  expect(wrong).toEqual([]);
});

test("a key whose answer is lost: the words say where to look, and the list, read again, shows it to disconnect", async ({ page }) => {
  test.setTimeout(90_000);
  const got = await answers(page, [kept("type")]);
  const mine = integrations(got);
  await open(page, 1);
  const panel = (await inSettings(page, "integrations")).locator("[data-applications]");
  got.posts["agents"] = () => (mine.keys.push({ way: "key", id: "k1", name: "Claude Code, laptop", first: "lines_abc", since: day, early: false, last: null, asks: 0, costUsd: 0 }), LOST("A key may have been made that no one has seen. If it is in your list, disconnect it. Then make another."));
  await press(panel, "Connect an application");
  await panel.locator('[data-pick="claude-code"]').click();
  await press(panel, "Create its key");
  await expect(panel).toContainText("If it is in your list, disconnect it.");
  const wrong = await whole(page, panel.locator('[data-step="name"]'), "a key that may be made");
  await press(panel, "Back");
  await press(panel, "Close");
  await expect(panel.getByRole("button", { name: "Disconnect Claude Code, laptop" })).toBeVisible();
  expect(wrong).toEqual([]);
});

test("Forget, and its answer is lost: what is kept may still be there, and a second press forgets it", async ({ page }) => {
  test.setTimeout(90_000);
  const got = await answers(page, [kept("type")]);
  integrations(got);
  await open(page, 1);
  const account = (await inSettings(page, "integrations")).locator("[data-account]");
  got.posts["kept"] = (asked) => (asked.do === "forget" ? LOST("What it keeps for you may still be there. Forget it again in a minute.") : { body: { kept: true } });
  await press(account, "Forget what I kept here");
  await press(account, "Forget it all");
  await expect(account).toContainText("What it keeps for you may still be there. Forget it again in a minute.");
  expect(await whole(page, account.getByText("What it keeps for you may still be there.").locator("xpath=../.."), "what may still be kept")).toEqual([]);
  got.posts["kept"] = () => ({ body: { forgot: true } });
  const again = page.waitForEvent("load");
  await press(account, "Forget it all");
  await again;
});

test("a comment whose answer is lost: its words stay in the box, and pressed again it is said once", async ({ page }) => {
  test.setTimeout(90_000);
  const got = await answers(page, [kept("type")]);
  const RULE = { app: "lines", type: "rule", id: "type", label: "type" };
  const lines = new Map<string, object>();
  got.says["comments"] = () => ({ on: RULE, gone: false, lines: [...lines.values()], seen: null, talk: [], named: [], threads: [], people: [], landed: [], now: new Date().toISOString() });
  let lost = true;
  got.posts["comments"] = (asked) => {
    if (asked.do !== "say") return { body: {} };
    if (!lines.has(asked.id)) lines.set(asked.id, { id: asked.id, to: { record: RULE }, by: { kind: "person", id: owner, name: owner }, at: new Date().toISOString(), words: asked.words, names: [], was: [], mine: true });
    if (lost) return ((lost = false), LOST("Look again before you press again."));
    return { body: { posted: true, line: lines.get(asked.id) } };
  };
  await open(page, 1);
  await row(page, "type").click({ button: "right" });
  await page.getByRole("menu").getByRole("menuitem", { name: "Open", exact: true }).click();
  await page.getByRole("button", { name: "Open its channel" }).first().click();
  const box = page.locator("[data-talk-words]").first();
  const why = page.locator("[data-talk-why]").first();
  const wrong: string[] = [];
  // The channel is drawn again where the page turns to a phone's, and what it said goes, so each width has a comment of its own.
  for (const [n, width] of [1280, 768, 412, 390, 360].entries()) {
    lost = true;
    await at(page, width, "comfortable");
    await box.fill(`Made-up words, ${n}.`);
    await box.press("Enter");
    await expect(why).toHaveText(`${SILENT} Look again before you press again.`);
    await expect(box).toHaveText(`Made-up words, ${n}.`);
    wrong.push(...(await whole(page, why, "a comment that may be said", [width])));
    await box.press("Enter");
    await expect(why).toHaveCount(0);
    await expect(page.locator("[data-line]").filter({ hasText: `Made-up words, ${n}.` })).toHaveCount(1);
    expect(lines.size).toBe(n + 1);
  }
  expect(wrong).toEqual([]);
});

test("a draft sent to the owner, by one who is not, and its answer is lost or never comes: it may not have reached them, and they get it once", async ({ page }) => {
  test.setTimeout(120_000);
  const got = await answers(page, [kept("type")]);
  const who = got.says["who"]!;
  got.says["who"] = () => ({ ...who(), handle: "made-up-admin", name: "made-up-admin", github: "made-up-admin", role: "admin", by: { way: "github", as: "made-up-admin" } });
  await open(page, 1);
  await newRule(page);
  await page.locator("[data-rule-labels]").getByRole("combobox", { name: "Does", exact: true }).selectOption("mark");
  await page.locator("[data-rule-id]").fill("stale");
  await page.locator("[data-rule-question]").fill("Pick whether this GitHub issue is stale.");
  for (const [k, [name, sentence]] of [["stale", "Nothing new in a year."], ["not-stale", "Something new."]].entries()) {
    await page.locator(`[data-rule-option="${k}"]`).getByLabel("Name", { exact: true }).fill(name!);
    await page.locator(`[data-rule-option="${k}"]`).getByLabel("Sentence").fill(sentence!);
  }
  const keys: string[] = [];
  const wrong: string[] = [];
  for (const [what, meet, says] of [
    ["a draft that may be sent", LOST("The draft may not have reached the owner. Send it again in a minute. They get it once."), "Send it again in a minute."],
    ["a draft with no answer", { status: 502, body: {} }, "Check that you are online, and send it again."],
  ] as const) {
    got.posts["drafts"] = (asked) => (keys.push(asked.key), meet);
    await press(page, "Send to owner");
    const said = page.getByText(says).locator("xpath=ancestor::p[1]");
    await expect(said).toContainText("may not have reached the owner");
    await expect(said).toContainText("They get it once.");
    wrong.push(...(await whole(page, said, what)));
  }
  expect(new Set(keys).size, "it goes under the same key, so the owner has one").toBe(1);
  expect(wrong).toEqual([]);
});

test("the chat, and no answer comes: what was asked may have cost, the drafts are as they were, and each sentence is whole", async ({ page }) => {
  test.setTimeout(90_000);
  const got = await answers(page, [kept("type")]);
  got.posts["chat"] = () => ({ status: 502, body: {} });
  const wrong: string[] = [];
  for (const width of [1280, 390]) {
    await at(page, width, "comfortable");
    await open(page, 1);
    // A phone's bottom row opens the ask sheet, and the way to the chat is in it.
    if (width === 390) await page.locator("[data-ask-open]").click();
    await page.locator("[data-chat-toggle]").click();
    const box = page.locator("[data-ask-box]").filter({ visible: true });
    await box.locator("input, textarea").fill("Draft a rule for issues with no steps");
    await box.getByRole("button", { name: "Ask", exact: true }).click();
    const said = page.locator("[data-chat-line]").last();
    await expect(said).toContainText("The chat did not answer. Your drafts are as they were. The ask may have cost all the same. Check that you are online, and ask again.");
    wrong.push(...(await whole(page, said, "a chat with no answer", [width])));
  }
  expect(wrong).toEqual([]);
});
