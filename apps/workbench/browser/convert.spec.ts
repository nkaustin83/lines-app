// Convert, for real: Rules in the workbench, reading and writing a Lines folder through the browser's own folder grant. The
// folder is the browser's private one, made for the test and thrown away with it, so nothing of Nate's is touched. Planning's
// word, Dec 9: "press Convert, and Rules shows the rule accepted with nothing else run."
import { readFileSync } from "node:fs";

import { expect, type Page, test } from "@playwright/test";

import { newRule } from "./new-rule.ts";

const ROOT = new URL("../../../", import.meta.url);
const text = (path: string) => readFileSync(new URL(path, ROOT), "utf8");
const owner = JSON.parse(text("config/owner.json")) as { github: string };
const FILES: Record<string, string> = { "rules/lists.json": text("rules/lists.json"), "rules/brief.json": text("rules/brief.json"), "sheets/data/answers.json": `${JSON.stringify({ kind: "lines-answers", about: "Made up, for a check.", answers: [{ question: "made-up", shown: "0123456789ab", choice: "a", choiceText: "A", notes: "", answeredAt: "2026-12-09T10:00:00-06:00", via: "save" }] }, null, 2)}\n` };
// The four rules Lines began with, whatever Nate has converted since: a press of Nate's must never fail a check.
for (const id of ["area", "has-proof", "priority", "type"]) for (const f of ["rule.json", "labels.json"]) FILES[`rules/${id}/${f}`] = text(`rules/${id}/${f}`);

const put = (page: Page, files: Record<string, string>) =>
  page.evaluate(async (all) => {
    for (const [path, words] of Object.entries(all)) {
      let d = await (await navigator.storage.getDirectory()).getDirectoryHandle("Lines", { create: true });
      const parts = path.split("/");
      for (const p of parts.slice(0, -1)) d = await d.getDirectoryHandle(p, { create: true });
      const w = await (await d.getFileHandle(parts.at(-1) ?? "", { create: true })).createWritable();
      await w.write(words);
      await w.close();
    }
  }, files);
const get = (page: Page, path: string) =>
  page.evaluate(async (p) => {
    let d = await (await navigator.storage.getDirectory()).getDirectoryHandle("Lines");
    const parts = p.split("/");
    for (const x of parts.slice(0, -1)) d = await d.getDirectoryHandle(x);
    return (await (await d.getFileHandle(parts.at(-1) ?? "")).getFile()).text();
  }, path);
const json = async (page: Page, path: string) => JSON.parse(await get(page, path)) as Record<string, any>;

/** The page, with a Lines folder for the browser's own box to give. */
const open = async (page: Page, files = FILES) => {
  await page.addInitScript(() => {
    (window as any).showDirectoryPicker = async () => (await navigator.storage.getDirectory()).getDirectoryHandle("Lines");
  });
  await page.goto("/?layout=canvas");
  await put(page, files);
  await expect(page.locator("[data-ruleset]")).toBeVisible();
};
const row = (page: Page, id: string) => page.locator(`[data-rule-row="${id}"]`);
const button = (page: Page, name: string) => page.getByRole("button", { name, exact: true });
const write = async (page: Page, id = "stale") => {
  await newRule(page);
  await page.locator("[data-rule-labels]").getByRole("combobox", { name: "Does", exact: true }).selectOption("mark");
  await page.locator("[data-rule-id]").fill(id);
  await page.locator("[data-rule-question]").fill("Pick whether this GitHub issue is stale.");
  for (const [k, [o, s]] of [["stale", "Nothing new in a year."], ["not-stale", "Something new."]].entries()) {
    await page.locator(`[data-rule-option="${k}"]`).getByLabel("Name", { exact: true }).fill(o ?? "");
    await page.locator(`[data-rule-option="${k}"]`).getByLabel("Sentence").fill(s ?? "");
  }
};

test("one press of Convert, and Rules shows the rule accepted and not committed yet, with nothing else run", async ({ page }) => {
  await open(page);
  await button(page, "Pick my Lines folder").click();
  await expect(page.locator("[data-rules-folder]")).toHaveCount(0);
  await write(page);
  await button(page, "Convert").click();
  await expect(row(page, "stale")).toContainText("Accepted");
  await expect(row(page, "stale")).toContainText("Not committed yet");
  await expect(page.locator('[data-rules-section="eve"] [data-rules-group="mark"]').locator('[data-rule-row="stale"]')).toBeVisible();
  // In the folder: the rule, with no one who accepted it, its labels, and Nate's yes after the answers already there.
  const rule = await json(page, "rules/stale/rule.json");
  expect([rule["acceptedBy"], rule["acceptedAt"], rule["question"]]).toEqual([null, null, "Pick whether this GitHub issue is stale."]);
  expect(await json(page, "rules/stale/labels.json")).toEqual({ kind: "lines-rule-labels", version: 1, project: "eve", workflow: "new-issues", type: "mark", tags: [] });
  const { answers } = await json(page, "sheets/data/answers.json");
  expect(answers.map((a: any) => [a.question, a.choice])).toEqual([["made-up", "a"], ["convert-stale", "accept"]]);
  // Its float says both too, and it is all still there after a reload, with no press.
  await row(page, "stale").locator("[data-mention]").click();
  const float = page.getByRole("dialog").filter({ hasText: "Pick whether this GitHub issue is stale." });
  await expect(float).toContainText("Not committed yet");
  await page.reload();
  await expect(row(page, "stale")).toContainText("Not committed yet");
});

test("opening Rules, picking the folder, and writing a draft change nothing in it", async ({ page }) => {
  await open(page);
  const all = () =>
    page.evaluate(async () => {
      const out: string[] = [];
      const walk = async (d: any, at: string) => {
        for await (const [name, h] of d.entries()) {
          if (h.kind === "directory") await walk(h, `${at}${name}/`);
          else {
            const f = await h.getFile();
            out.push(`${at}${name} ${f.size} ${f.lastModified}`);
          }
        }
        out.push(at);
      };
      await walk(await (await navigator.storage.getDirectory()).getDirectoryHandle("Lines"), "");
      return out.sort();
    });
  const before = await all();
  await button(page, "Pick my Lines folder").click();
  await expect(page.locator("[data-rules-folder]")).toHaveCount(0);
  await write(page);
  await button(page, "Back to Rules").first().click();
  await page.evaluate(() => window.dispatchEvent(new Event("focus")));
  await page.reload();
  await expect(row(page, "stale")).toContainText("Draft");
  expect(await all()).toEqual(before);
});

test("pressing Convert first opens the folder, in the same press", async ({ page }) => {
  await open(page);
  await write(page);
  await button(page, "Convert").click();
  await expect(row(page, "stale")).toContainText("Not committed yet");
});

test("once the engine marks the rule, the second mark goes when the page is looked at again", async ({ page }) => {
  await open(page);
  await write(page);
  await button(page, "Convert").click();
  await expect(row(page, "stale")).toContainText("Not committed yet");
  const rule = await json(page, "rules/stale/rule.json");
  const { answers } = await json(page, "sheets/data/answers.json");
  await put(page, { "rules/stale/rule.json": JSON.stringify({ ...rule, acceptedBy: owner.github, acceptedAt: answers.at(-1).answeredAt }) });
  await page.evaluate(() => window.dispatchEvent(new Event("focus")));
  await expect(row(page, "stale")).not.toContainText("Not committed yet");
  await expect(row(page, "stale")).toContainText("Accepted");
});

test("a rule whose words change after the yes is a draft again", async ({ page }) => {
  await open(page);
  await write(page);
  await button(page, "Convert").click();
  await expect(row(page, "stale")).toContainText("Not committed yet");
  const rule = await json(page, "rules/stale/rule.json");
  await put(page, { "rules/stale/rule.json": JSON.stringify({ ...rule, question: "Pick something else." }) });
  await page.evaluate(() => window.dispatchEvent(new Event("focus")));
  await expect(row(page, "stale")).toContainText("Draft");
  await expect(row(page, "stale")).not.toContainText("Accepted");
});

test("Convert over an accepted rule asks first, and a double click does not answer it", async ({ page }) => {
  await open(page);
  await button(page, "Pick my Lines folder").click();
  await expect(page.locator("[data-rules-folder]")).toHaveCount(0);
  await write(page, "has-proof");
  await button(page, "Convert").dblclick();
  await expect(page.getByText("Rules already holds has-proof")).toBeVisible();
  expect((await json(page, "rules/has-proof/rule.json"))["acceptedBy"]).toBe(owner.github);
  await page.waitForTimeout(600);
  await button(page, "Convert").click();
  await expect(row(page, "has-proof")).toContainText("Not committed yet");
});

test("a folder that is not the main Lines one is refused in words, and nothing is written there", async ({ page }) => {
  // A lane's worktree: the rules and the sheet, and none of Nate's answers.
  const { "sheets/data/answers.json": _, ...rest } = FILES;
  await open(page, { ...rest, "sheets/data/state.json": "{}" });
  await write(page);
  await button(page, "Convert").click();
  await expect(page.getByText("That is not your main Lines folder").first()).toBeVisible();
  await button(page, "Back to Rules").first().click();
  await expect(row(page, "stale")).toContainText("Draft");
  expect(await get(page, "rules/stale/rule.json").catch(() => "not there")).toBe("not there");
});

test("a stranger's own folder, with rules/ and no sheet: Convert and Turn off are yeses in rules/, and nothing else is written", async ({ page }) => {
  const { "sheets/data/answers.json": _, ...rest } = FILES;
  await open(page, { ...rest, "config/owner.json": text("config/owner.json") });
  await button(page, "Pick my Lines folder").click();
  await expect(page.locator("[data-rules-folder]")).toHaveCount(0);
  await write(page);
  await button(page, "Convert").click();
  await expect(row(page, "stale")).toContainText("Accepted");
  await expect(row(page, "stale")).not.toContainText("Not committed yet");
  await expect(page.getByText("stale is in Rules, accepted, and saved in your Lines folder.")).toBeVisible();
  await row(page, "stale").getByRole("button", { name: "Turn off" }).click();
  await page.waitForTimeout(600);
  await button(page, "Turn it off").click();
  await expect(row(page, "stale").getByText("Off", { exact: true })).toBeVisible();
  expect((await json(page, "rules/yeses.json"))["yeses"].map((y: any) => [y.kind, y.rule, y.by])).toEqual([["accept", "stale", owner.github], ["off", "stale", owner.github]]);
  expect((await json(page, "rules/stale/rule.json"))["acceptedBy"]).toBe(owner.github);
  expect(await get(page, "sheets/data/answers.json").catch(() => "not there")).toBe("not there");
});

test("with no way to pick a folder, as in Firefox or Safari, it says which browsers can", async ({ page }) => {
  await page.addInitScript(() => {
    delete (window as any).showDirectoryPicker;
    delete (Window.prototype as any).showDirectoryPicker;
  });
  await page.goto("/?layout=canvas");
  await expect(page.locator("[data-rules-folder]")).toContainText("Choosing your Lines folder works in Chrome and Edge, and not in this browser");
  await expect(page.locator("[data-rules-folder] button")).toHaveCount(0);
});

test("the drafts saved before are in Rules, and a ready one converts from its row", async ({ page }) => {
  const rule = { kind: "lines-rule", version: 1, id: "stale-issues", question: "Pick whether it is stale.", options: [{ id: "stale", sentence: "Old." }, { id: "not-stale", sentence: "New." }], wayOut: null, floor: "ask", undo: true, outsideEffect: false, askOnly: [], draftedBy: "eve, a model, in the workbench", acceptedBy: null, acceptedAt: null };
  await page.addInitScript(([key, value]) => localStorage.setItem(key as string, value as string), [`wx.lines.rule-drafts.${owner.github}`, JSON.stringify([{ rule, savedAt: "2026-12-09T18:51:39Z" }])]);
  await open(page);
  await expect(page.locator('[data-rules-section=""]').locator('[data-rule-row="stale-issues"]')).toContainText("Before it can be converted, press Keep writing and say where it runs.");
  await row(page, "stale-issues").getByRole("button", { name: "Keep writing" }).click();
  const labels = page.locator("[data-rule-labels]");
  // Where it runs brings the Brief's own project and workflow with it.
  await labels.getByLabel("Where it runs").selectOption("brief");
  await expect(labels.getByLabel("Project")).toHaveValue("eve");
  await expect(labels.getByLabel("Workflow")).toHaveValue("new-issues");
  await labels.getByRole("combobox", { name: "Does", exact: true }).selectOption("mark");
  await button(page, "Back to Rules").first().click();
  await row(page, "stale-issues").getByRole("button", { name: "Convert" }).click();
  await expect(row(page, "stale-issues")).toContainText("Not committed yet");
});

test("Rules is the one place: no A new rule and no Drafts in the rail", async ({ page }) => {
  await open(page);
  await expect(page.getByRole("button", { name: /^.?\s*Rules$/ }).first()).toBeVisible();
  await expect(page.getByRole("button", { name: /A new rule|Drafts/ })).toHaveCount(0);
});

const yes = async (page: Page, id: string, words: string) => {
  const panel = row(page, id).locator("[data-change-panel]");
  await expect(panel).toBeVisible();
  await page.waitForTimeout(600);
  await panel.getByRole("button", { name: words, exact: true }).click();
};

test("Turn off, Turn on, Undo, and Delete, each on the page and in the folder", async ({ page }) => {
  await open(page);
  await button(page, "Pick my Lines folder").click();
  await expect(page.locator("[data-rules-folder]")).toHaveCount(0);
  const answers = async () => ((await json(page, "sheets/data/answers.json"))["answers"] as any[]).slice(1).map((a) => [a.question, a.choice]);
  await row(page, "priority").getByRole("button", { name: "Turn off" }).click();
  await yes(page, "priority", "Turn it off");
  await expect(row(page, "priority")).toContainText("Off: nothing runs it until you turn it on.");
  await expect(row(page, "priority")).toContainText("Not committed yet");
  await row(page, "priority").getByRole("button", { name: "Turn on" }).click();
  await yes(page, "priority", "Turn it on");
  await expect(row(page, "priority")).not.toContainText("Off:");
  await write(page);
  await button(page, "Convert").click();
  await row(page, "stale").getByRole("button", { name: "Undo" }).click();
  await yes(page, "stale", "Back to a draft");
  await expect(row(page, "stale")).toContainText("Draft");
  await row(page, "stale").getByRole("button", { name: "Delete" }).click();
  await yes(page, "stale", "Delete it");
  await expect(row(page, "stale")).toHaveCount(0);
  expect(await get(page, "rules/stale/rule.json").catch(() => "gone")).toBe("gone");
  expect(await get(page, "rules/priority/rule.json")).toBe(FILES["rules/priority/rule.json"]);
  expect(await answers()).toEqual([["state-priority", "off"], ["state-priority", "on"], ["convert-stale", "accept"], ["undo-convert-stale", "undo"], ["delete-convert-stale", "delete"]]);
  // His four rules, taken in long ago, offer neither Undo nor Delete.
  for (const id of ["area", "has-proof", "priority", "type"]) await expect(row(page, id).getByRole("button", { name: /^(Undo|Delete)$/ })).toHaveCount(0);
});

test("a rule converted and then lost from rules/ is there to delete, as stale-issues is", async ({ page }) => {
  const lost = { question: "convert-stale-issues", kind: "convert", rule: "stale-issues", words: `sha256:${"a".repeat(64)}`, shown: `sha256:${"a".repeat(64)}`, choice: "accept", choiceText: "Convert", notes: "", answeredAt: "2026-12-10T00:08:10-06:00", via: "save" };
  await open(page, { ...FILES, "sheets/data/answers.json": JSON.stringify({ kind: "lines-answers", about: "", answers: [lost] }) });
  await button(page, "Pick my Lines folder").click();
  await expect(row(page, "stale-issues")).toContainText("Folder gone");
  await row(page, "stale-issues").getByRole("button", { name: "Delete" }).click();
  await yes(page, "stale-issues", "Delete it");
  await expect(row(page, "stale-issues")).toHaveCount(0);
  const saved = ((await json(page, "sheets/data/answers.json"))["answers"] as any[]).at(-1);
  expect([saved.question, saved.kind, saved.words]).toEqual(["delete-convert-stale-issues", "delete-convert", lost.words]);
});

test("before a rule is converted, the workbench says what to know, as the lab did", async ({ page }) => {
  await open(page);
  await write(page);
  await expect(page.locator("[data-rule-insight]")).toContainText("so a date may decide it");
  await expect(button(page, "Convert")).toBeEnabled();
});

