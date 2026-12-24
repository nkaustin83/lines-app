// What Rules says is read whole: a sentence stays on one line where it fits one, and where it does not, no word of it stands alone. The line
// under the title has the full width where the page is narrow. How it is read, and the made-up answers it is read over, are in lines-at.ts.
import { expect, test } from "@playwright/test";

import { answers, at, broken, kept, type Kept, open, PHONES, press, row, rules, shot, SHOTS, SPACINGS, text } from "./lines-at.ts";

/** Lines' own rules, as they are in this repo. */
const OURS = ["area", "has-proof", "is-bug", "priority", "type", "urgency"].map(kept);
const many = (n: number): readonly Kept[] => Array.from({ length: n }, (_, i) => [`made-up-${i + 1}`, JSON.stringify({ ...JSON.parse(text("rules/type/rule.json")), id: `made-up-${i + 1}` }), text("rules/type/labels.json")]);

test("the line under the title is whole on a phone, with one rule and with 40", async ({ page }) => {
  const wrong: string[] = [];
  for (const [n, given] of [[1, many(1)], [4, OURS.slice(0, 4)], [40, many(40)]] as const) {
    await answers(page, given);
    await open(page, n);
    for (const spacing of SPACINGS)
      for (const width of PHONES) {
        await at(page, width, spacing);
        const count = page.locator("[data-rules-count]");
        await expect(count).toHaveText(`${n} ${n === 1 ? "rule" : "rules"}, by project, then what it does`);
        const lines = await count.evaluate((p) => new Set([...Array(p.firstChild ? p.childNodes.length : 0).keys()].flatMap((i) => {
          const range = document.createRange();
          range.selectNodeContents(p.childNodes[i]!);
          return [...range.getClientRects()].map((r) => Math.round(r.top));
        })).size);
        if (lines !== 1) wrong.push(`${n} at ${width}, ${spacing}: ${lines} lines`);
      }
  }
  expect(wrong).toEqual([]);
});

test("each sentence in Rules is whole where it fits a line, and none leaves a word alone: what a rule's row says, and what a press on it asks, on a phone and a desktop, in both spacings", async ({ page }) => {
  test.setTimeout(120_000);
  const { files } = await answers(page, OURS);
  await open(page, OURS.length);
  const wrong: string[] = [];
  const look = async (what: string) => {
    for (const spacing of SPACINGS)
      for (const width of [...PHONES, 768, 1024, 1280]) {
        await at(page, width, spacing);
        wrong.push(...(await broken(rules(page))).map((w) => `${what}, ${width}, ${spacing}: ${w}`));
        if (!SHOTS || what !== "the rows" || (width !== 390 && width !== 1280)) continue;
        for (const colorScheme of ["light", "dark"] as const) {
          await page.emulateMedia({ colorScheme });
          // Tall, so every rule is in one picture. The page writes its own spacing again as it turns dark or light, so it is set after.
          await at(page, width, spacing, width < 600 ? 1900 : 1300);
          await shot(page, `rules-${width}-${spacing}-${colorScheme}`);
        }
        await page.emulateMedia({ colorScheme: "light" });
      }
  };
  await look("the rows");
  expect((await broken(rules(page), true)).length, "a break is seen, in running text").toBeGreaterThan(3);
  await press(row(page, "type"), "Turn off");
  await expect(row(page, "type").locator("[data-change-panel]")).toContainText("Turn off type?");
  await press(row(page, "area"), "Where it runs");
  await expect(row(page, "area").locator("[data-where-panel]")).toBeVisible();
  await look("what a press asks");
  // Someone else changes the rule while the question is read, so it is asked again, and says why.
  await page.waitForTimeout(600);
  files["rules/type/labels.json"] = JSON.stringify({ ...JSON.parse(files["rules/type/labels.json"]!), tags: ["looked-at"] });
  await press(row(page, "type"), "Turn it off");
  await expect(row(page, "type").locator("[data-change-panel]")).toContainText("The rule changed while you read this, so it asks again.");
  await look("asked again");
  expect(wrong).toEqual([]);
});

test("a draft's row in Rules says each sentence whole where it fits a line, too", async ({ page }) => {
  await page.goto("/lab.html?layout=canvas");
  await expect(page.locator("[data-rule-row]").first()).toBeVisible();
  await expect(rules(page).locator("[data-row-insight]").first()).toBeVisible();
  const wrong: string[] = [];
  for (const spacing of SPACINGS)
    for (const width of [...PHONES, 1280]) {
      await at(page, width, spacing);
      wrong.push(...(await broken(rules(page))).map((w) => `${width}, ${spacing}: ${w}`));
    }
  expect(wrong).toEqual([]);
});
