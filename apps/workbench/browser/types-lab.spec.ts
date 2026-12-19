// The three types of rule, Sort, Flag and Rate, from New rule to Delete, in the lab, where nothing is really written. Nate's order of Dec 18,
// Phase H, item 13: "New rule starts with the type: three cards ... Then where it runs. Then the words, in a form for that type."
import { expect, type Locator, type Page, test } from "@playwright/test";

import { looksAt } from "./looks-at.ts";
import { newRule } from "./new-rule.ts";

const open = async (page: Page) => {
  await page.goto("/lab.html?layout=canvas");
  await expect(page.locator("[data-ruleset]")).toBeVisible();
};
const row = (page: Page, id: string) => page.locator(`[data-rule-row="${id}"]`);
const button = (of: Page | Locator, name: string) => of.getByRole("button", { name, exact: true });
const option = (page: Page, k: number) => page.locator(`[data-rule-option="${k}"]`);
/** A press that asks first, and its yes. */
const sure = async (page: Page, id: string, press: string, yes: string) => {
  await button(row(page, id), press).click();
  await page.waitForTimeout(600);
  await button(row(page, id).locator("[data-change-panel]"), yes).click();
};

test("New rule asks the type first, three cards each with one example, then where it runs, and either can be gone back from", async ({ page }) => {
  await open(page);
  await button(page, "New rule").click();
  await expect(page.getByRole("heading", { name: "What type of rule is it?" })).toBeFocused();
  const cards = page.locator("[data-type-card]");
  await expect(cards).toHaveCount(3);
  for (const [k, words] of [[0, ["Sort", "Picks one of the options you name.", "Like: Which label fits this issue?"]], [1, ["Flag", "Answers yes or no.", "Like: Is this issue a bug report?"]], [2, ["Rate", "Picks a level on a scale you name.", "Like: How urgent is this issue?"]]] as const) {
    for (const w of words) await expect(cards.nth(k)).toContainText(w);
  }
  await looksAt(page, "1-type-cards", page.locator("[data-new-rule]"));
  await cards.nth(1).click();
  await expect(page.getByRole("heading", { name: "Where does this Flag run?" })).toBeFocused();
  await expect(page.locator("[data-where]")).toContainText([/^In the Brief, on new GitHub issues/, /^Only when asked/]);
  await looksAt(page, "2-where-it-runs", page.locator("[data-new-rule]"));
  await button(page, "Back to the types").click();
  await expect(cards).toHaveCount(3);
  await button(page, "Back to Rules").click();
  await expect(page.locator("[data-rules-count]")).toHaveText("12 rules, by project, then what it does");
});

test("a Flag: a statement, what yes means and what no means, the label a yes adds, and no way out; converted, turned off and on, sent back, and deleted", async ({ page }) => {
  await open(page);
  await newRule(page, "Flag", "asked");
  const form = page.locator("[data-rule-draft]");
  await expect(form.getByText("The way out")).toHaveCount(0);
  await expect(page.locator("[data-rule-labels]").getByLabel("Where it runs")).toHaveValue("asked");
  await page.locator("[data-rule-id]").fill("is-question");
  await page.locator("[data-rule-question]").fill("Is this GitHub issue a question?");
  await expect(page.getByText("Before it can be converted, what yes means is empty.")).toBeVisible();
  await form.getByLabel("What yes means").fill("It asks how something works.");
  await form.getByLabel("What no means").fill("It reports something, or asks for something new.");
  // What is true of one that runs only when asked, and the line changes with that box.
  await expect(page.locator("[data-flag-label]")).toHaveCount(0);
  await expect(page.locator("[data-asked-says]")).toHaveText("It answers your coding agent, and adds nothing to an issue. With no signed line, your coding agent cannot ask it yet.");
  await expect(page.locator("[data-rule-insight]")).toContainText("Once you convert it and sign its lines, your coding agent can ask it.");
  await expect(form.locator("[data-brief-only]")).toContainText("For the Brief, if you move it there");
  await looksAt(page, "3-flag-form", page.locator("[data-write]"));
  const runs = page.locator("[data-rule-labels]").getByLabel("Where it runs");
  await runs.selectOption("brief");
  await expect(page.locator("[data-asked-says]")).toHaveCount(0);
  await expect(page.locator("[data-flag-label]")).toHaveText("A yes adds the label is-question, the rule's own name. A no adds nothing.");
  await expect(page.locator("[data-rule-insight]")).toContainText("the Brief asks you about it on every new GitHub issue");
  await looksAt(page, "3b-flag-form-in-the-brief", page.locator("[data-write]"));
  await page.locator("[data-rule-labels]").getByRole("combobox", { name: "Does", exact: true }).selectOption("mark");
  await expect(page.locator("[data-flag-label]")).toHaveCount(0);
  await page.locator("[data-rule-labels]").getByRole("combobox", { name: "Does", exact: true }).selectOption("label");
  await runs.selectOption("asked");
  await button(page, "Convert").click();
  await expect(row(page, "is-question").locator("[data-rule-type]")).toHaveText("Flag");
  await expect(row(page, "is-question")).toContainText("Accepted");
  await expect(row(page, "is-question")).toContainText("Only when asked");
  await sure(page, "is-question", "Turn off", "Turn it off");
  await expect(row(page, "is-question")).toContainText("Off: nothing runs it");
  await sure(page, "is-question", "Turn on", "Turn it on");
  await expect(row(page, "is-question")).not.toContainText("Off:");
  await sure(page, "is-question", "Undo", "Back to a draft");
  await expect(row(page, "is-question")).toContainText("Draft");
  await button(row(page, "is-question"), "Keep writing").click();
  await expect(form.getByLabel("What no means")).toHaveValue("It reports something, or asks for something new.");
  await button(page, "Convert").click();
  await sure(page, "is-question", "Delete", "Delete it");
  await expect(row(page, "is-question")).toHaveCount(0);
});

test("a Rate: levels lowest first, added, removed and moved, never fewer than three or more than seven; converted, off, on, back, and deleted", async ({ page }) => {
  await open(page);
  await newRule(page, "Rate", "brief");
  const form = page.locator("[data-rule-draft]");
  await expect(form.getByText("The way out")).toHaveCount(0);
  await page.locator("[data-rule-id]").fill("how-risky");
  await page.locator("[data-rule-question]").fill("How risky is what this GitHub issue asks for?");
  for (const [k, [name, says]] of [["high", "It changes what is kept."], ["low", "It touches no code."], ["middling", "It changes one screen."]].entries()) {
    await option(page, k).getByRole("textbox").nth(0).fill(name!);
    await option(page, k).getByRole("textbox").nth(1).fill(says!);
  }
  const names = () => form.locator("[data-rule-option] input:first-of-type").evaluateAll((all) => all.filter((_, i) => i % 2 === 0).map((e) => (e as HTMLInputElement).value));
  await button(form, "Down: high").click();
  await button(form, "Down: high").click();
  expect(await names()).toEqual(["low", "middling", "high"]);
  await expect(option(page, 0)).toContainText("Level 1, the lowest");
  await expect(option(page, 2)).toContainText("Level 3, the highest");
  await expect(button(form, "Up: low")).toBeDisabled();
  await expect(button(form, "Down: high")).toBeDisabled();
  for (const n of ["low", "middling", "high"]) await expect(button(form, `Remove: ${n}`)).toBeDisabled();
  // One that cannot be pressed looks it: its words are fainter than one that can.
  const ink = (name: string) => button(form, name).evaluate((e) => getComputedStyle(e).color);
  expect(await ink("Up: low")).toBe(await ink("Remove: low"));
  expect(await ink("Up: low")).not.toBe(await ink("Down: low"));
  await looksAt(page, "4-rate-form", page.locator("[data-write]"));
  for (let n = 4; n <= 7; n++) await button(form, "Add a level").click();
  await expect(button(form, "Add a level")).toBeDisabled();
  await expect(form.locator("[data-rule-option]")).toHaveCount(7);
  for (let n = 7; n > 3; n--) await button(form, `Remove: level ${n}`).click();
  await expect(form.locator("[data-rule-option]")).toHaveCount(3);
  // A level that only asks is still that level when its name changes.
  await form.getByRole("checkbox", { name: "high" }).check();
  await option(page, 2).getByRole("textbox").nth(0).fill("highest");
  await expect(form.getByRole("checkbox", { name: "highest" })).toBeChecked();
  await button(page, "Convert").click();
  await expect(row(page, "how-risky").locator("[data-rule-type]")).toHaveText("Rate");
  await expect(row(page, "how-risky")).toContainText("In the Brief");
  await sure(page, "how-risky", "Turn off", "Turn it off");
  await sure(page, "how-risky", "Turn on", "Turn it on");
  await sure(page, "how-risky", "Undo", "Back to a draft");
  await button(row(page, "how-risky"), "Convert").click();
  // Its page says its type, where it runs, and each level's place.
  await row(page, "how-risky").locator("[data-mention]").click();
  const float = page.getByRole("dialog").filter({ hasText: "How risky is what this GitHub issue asks for?" });
  for (const words of ["Levels, lowest first", "Rate", "In the Brief, on new GitHub issues"]) await expect(float).toContainText(words);
  await page.keyboard.press("Escape");
  await sure(page, "how-risky", "Delete", "Delete it");
  await expect(row(page, "how-risky")).toHaveCount(0);
});

test("a draft's type can be changed in its form, and changed back with nothing lost", async ({ page }) => {
  await open(page);
  await button(row(page, "has-steps"), "Keep writing").click();
  const type = page.locator("[data-rule-labels]").getByRole("combobox", { name: "Type", exact: true });
  await type.selectOption("flag");
  await expect(page.locator('[data-rule-form="flag"]')).toBeVisible();
  await page.locator("[data-rule-draft]").getByLabel("What yes means").fill("It gives steps.");
  await type.selectOption("sort");
  await expect(option(page, 0).getByLabel("Name", { exact: true })).toHaveValue("has-steps");
  await type.selectOption("flag");
  await expect(page.locator("[data-rule-draft]").getByLabel("What yes means")).toHaveValue("It gives steps.");
});

test("where a rule runs is changed from its row, and it stays accepted; and Type is a filter of its own beside Does", async ({ page }) => {
  await open(page);
  await button(row(page, "type"), "Where it runs").click();
  const panel = row(page, "type").locator("[data-where-panel]");
  await expect(panel).toContainText("type runs in the Brief now, and is asked about each new GitHub issue. Only when asked, it would answer your coding agent, and add nothing to an issue.");
  await expect(panel).toContainText("Either way it stays accepted, and its signed lines stay signed.");
  await looksAt(page, "5-where-panel", row(page, "type"));
  await button(panel, "Run it only when asked").click();
  await expect(row(page, "type")).toContainText("Only when asked");
  await expect(row(page, "type")).toContainText(/Accepted|Signed/);
  await button(page, "Filter").click();
  const filter = page.locator("[data-rules-filter]");
  await filter.getByRole("combobox", { name: "Type", exact: true }).selectOption("flag");
  await expect(page.locator("[data-rule-row]")).toHaveCount(2);
  await filter.getByRole("combobox", { name: "Type", exact: true }).selectOption("");
  await filter.getByLabel("Sections by").selectOption("form");
  await expect(page.locator("[data-rules-section] h3")).toContainText([/Sort/, /Flag/, /Rate/]);
  await expect(filter.getByRole("combobox", { name: "Does", exact: true }).locator("option")).toHaveText(["Any", "Nothing to do yet", "Label", "Mark", "Route"]);
  await expect(row(page, "made-up-shop-refund").locator("[data-one-sided]")).toHaveText("Only its yes side is signed, so when it would say no, it says a person decides.");
});

test("a filter kept as flag, the old word, shows the rules that mark", async ({ page }) => {
  await page.addInitScript(() => sessionStorage.setItem("made-up", "1"));
  await open(page);
  await page.evaluate(() => localStorage.setItem("lines-lab.rules-view", JSON.stringify({ by: "project", then: "type", show: { type: "flag" } })));
  await page.reload();
  await expect(row(page, "has-proof")).toBeVisible();
  await expect(row(page, "type")).toHaveCount(0);
  await expect(button(page, "Stop showing only does Mark")).toBeVisible();
});
