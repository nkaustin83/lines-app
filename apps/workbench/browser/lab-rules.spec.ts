// The lab's Rules, at /lab.html: the one ruleset in sections, its filter, Copy to project, the form that covers nothing and
// survives a reload, and a Convert that pretends. Nate's answers of Dec 9: he sees each new part in the lab first.
import { expect, type Page, test } from "@playwright/test";

import { looksAt } from "./looks-at.ts";
import { newRule } from "./new-rule.ts";

const open = async (page: Page) => {
  await page.goto("/lab.html?layout=canvas");
  await expect(page.locator("[data-ruleset]")).toBeVisible();
};
const row = (page: Page, id: string) => page.locator(`[data-rule-row="${id}"]`);
const button = (page: Page, name: string) => page.getByRole("button", { name, exact: true });

test("Rules opens in sections by project, then what it does, each rule with its question, its type, and its state", async ({ page }) => {
  await open(page);
  await expect(page.locator("[data-rules-section]")).toHaveCount(3);
  const eve = page.locator('[data-rules-section="eve"]');
  await expect(eve.locator("[data-rules-group] h4")).toHaveText(["Label", "Mark"]);
  expect(await eve.locator('[data-rules-group="label"] [data-rule-row]').evaluateAll((all) => all.map((e) => e.getAttribute("data-rule-row")))).toEqual(["area", "is-bug", "priority", "type", "urgency"]);
  await expect(row(page, "type")).toContainText("Pick the one label that best fits this GitHub issue.");
  // Type is the rule's own file's, never a guess from its options: has-proof has two, and is a Sort.
  for (const [id, type] of [["type", "Sort"], ["has-proof", "Sort"], ["is-bug", "Flag"], ["urgency", "Rate"]] as const) await expect(row(page, id).locator("[data-rule-type]")).toHaveText(type);
  await expect(row(page, "type")).toContainText(/Accepted|Signed/);
});

test("a filter narrows Rules, its sections change, and the way it was left is kept through a reload", async ({ page }) => {
  await open(page);
  await button(page, "Filter").click();
  await page.locator("[data-rules-filter]").getByLabel("Tag").selectOption("triage");
  await expect(page.locator("[data-rules-count]")).toHaveText("7 of 12 rules, by project, then what it does");
  await page.locator("[data-rules-filter]").getByLabel("Sections by").selectOption("state");
  await page.reload();
  await expect(page.locator("[data-rules-count]")).toHaveText("7 of 12 rules, by state, then what it does");
  await button(page, "Back to project, then what it does").click();
  await expect(page.locator("[data-rules-count]")).toHaveText("12 rules, by project, then what it does");
});

test("a rule's id opens its float", async ({ page }) => {
  await open(page);
  await row(page, "area").locator("[data-mention]").click();
  await expect(page.getByRole("dialog").filter({ hasText: "Pick the part of eve" })).toBeVisible();
});

test("a half-written rule covers no other place, and opens again where it was left, after leaving and after a reload", async ({ page }) => {
  await open(page);
  await newRule(page);
  const question = page.locator("[data-rule-question]");
  await question.fill("Pick how wid");
  await page.getByRole("button", { name: /Needs you/ }).first().click();
  await expect(page.locator("[data-hello]")).toBeVisible();
  await expect(question).toHaveCount(0);
  await page.getByRole("button", { name: /Rules/ }).first().click();
  await expect(question).toHaveValue("Pick how wid");
  await page.reload();
  await expect(question).toHaveValue("Pick how wid");
  // Back to Rules closes it, and then Rules opens as Rules.
  await button(page, "Back to Rules").first().click();
  await expect(page.locator("[data-rules-count]")).toContainText("13 rules");
  await page.reload();
  await expect(page.locator("[data-rules-count]")).toContainText("13 rules");
  await expect(page.locator("[data-rule-row]").filter({ hasText: "Pick how wid" })).toContainText("Draft");
});

test("a new rule with nothing typed yet opens again too, after leaving and after a reload", async ({ page }) => {
  await open(page);
  await newRule(page);
  await expect(page.locator("[data-rule-question]")).toBeVisible();
  await page.getByRole("button", { name: /Needs you/ }).first().click();
  await expect(page.locator("[data-hello]")).toBeVisible();
  await page.getByRole("button", { name: /Rules/ }).first().click();
  await expect(page.locator("[data-rule-question]")).toBeVisible();
  await page.reload();
  await expect(page.locator("[data-rule-question]")).toBeVisible();
});

test("Rules finds its place though the page is slow to grow tall enough to hold it, and never keeps the wrong one", async ({ page }) => {
  await open(page);
  const canvas = page.locator("[data-wx-canvas]");
  await canvas.evaluate((el) => (el.scrollTop = 160));
  await page.waitForTimeout(100);
  // A busy machine: the list is short when it is first drawn, and as tall as it should be half a second on.
  await page.addInitScript(() => {
    const look = () => {
      const list = document.querySelector("[data-wx-canvas]")?.shadowRoot?.querySelector<HTMLElement>("[data-ruleset]");
      if (!list) return void requestAnimationFrame(look);
      list.style.cssText = "max-height: 40px; overflow: hidden";
      setTimeout(() => (list.style.cssText = ""), 500);
    };
    requestAnimationFrame(look);
  });
  for (const again of [1, 2]) {
    await page.reload();
    await expect.poll(() => canvas.evaluate((el) => Math.round(el.scrollTop)), { message: `reload ${again}` }).toBe(160);
  }
});

test("Rules comes back as it was left: its filter, its shut sections, and how far down, after a place, a full record, and a reload", async ({ page }) => {
  await open(page);
  await button(page, "Filter").click();
  await page.locator('[data-rules-section="made-up-shop"] h3 button').click();
  const canvas = page.locator("[data-wx-canvas]");
  await canvas.evaluate((el) => (el.scrollTop = 160));
  await page.waitForTimeout(100);
  const asLeft = async () => {
    await expect(page.locator("[data-rules-filter]")).toBeVisible();
    await expect(page.locator('[data-rules-section="made-up-shop"] h3 button')).toHaveAttribute("aria-expanded", "false");
    await expect(page.locator('[data-rules-section="eve"] h3 button')).toHaveAttribute("aria-expanded", "true");
    await expect.poll(() => canvas.evaluate((el) => Math.round(el.scrollTop))).toBe(160);
  };
  await asLeft();
  await page.getByRole("button", { name: /Needs you/ }).first().click();
  await expect(page.locator("[data-hello]")).toBeVisible();
  await page.getByRole("button", { name: /Rules/ }).first().click();
  await asLeft();
  await page.reload();
  await asLeft();
  await row(page, "area").locator("[data-mention]").click();
  await page.getByRole("button", { name: "Open the full record" }).click();
  await expect(canvas).toHaveCount(0);
  await page.getByRole("button", { name: "Back to Rules" }).click();
  await asLeft();
  // The record is one Forward away, and Back from it is Rules again.
  await page.goForward();
  await expect(canvas).toHaveCount(0);
});

test("a font that comes late does not move where Rules was left", async ({ page }) => {
  await page.route(/\.woff2/, async (r) => {
    await new Promise((done) => setTimeout(done, 700));
    await r.continue();
  });
  await open(page);
  await button(page, "Filter").click();
  const canvas = page.locator("[data-wx-canvas]");
  await page.waitForTimeout(1200);
  await canvas.evaluate((el) => (el.scrollTop = 400));
  for (let k = 0; k < 3; k++) {
    await page.waitForTimeout(100);
    await page.reload();
    await expect.poll(() => canvas.evaluate((el) => el.scrollTop)).toBeGreaterThan(0);
    await page.waitForTimeout(1200);
    expect(await canvas.evaluate((el) => el.scrollTop)).toBe(400);
  }
});

test("New rule with nothing written leaves nothing in Rules", async ({ page }) => {
  await open(page);
  await newRule(page, "Rate", "asked");
  await button(page, "Back to Rules").first().click();
  await expect(page.locator("[data-rules-count]")).toHaveText("12 rules, by project, then what it does");
});

test("Copy to project makes a draft there, and one press of Convert shows it accepted, and not committed yet", async ({ page }) => {
  await open(page);
  await row(page, "priority").getByRole("button", { name: "Copy to project" }).click();
  await page.locator("[data-copy-panel]").getByLabel("Copy priority to").selectOption("made-up-shop");
  await expect(page.locator("[data-copy-panel]")).toContainText("It becomes made-up-shop-priority, a draft");
  await button(page, "Copy it").click();
  await button(page, "Convert").click();
  await expect(page.locator("[data-rules-count]")).toBeVisible();
  const made = page.locator('[data-rules-section="made-up-shop"]').locator('[data-rule-row="made-up-shop-priority"]');
  await expect(made).toContainText("Accepted");
  await expect(made).toContainText("Not committed yet");
  await expect(row(page, "priority")).not.toContainText("Not committed yet");
});

test("a ready draft converts from its row, in one press", async ({ page }) => {
  await open(page);
  await row(page, "has-steps").getByRole("button", { name: "Convert" }).click();
  await expect(page.getByRole("status").filter({ hasText: "has-steps is in Rules, accepted, and not committed yet." })).toBeVisible();
  // Its lap shows too, over at once: three sectors, since nothing here is deployed, and their splits a press away.
  const lap = row(page, "has-steps").locator('[data-convert-lap="has-steps"]');
  await expect(lap).toHaveAttribute("data-lap-at", "finished");
  await expect(lap.locator("[data-lap-fold]")).toHaveText(/^Lap 0:0\d\.\d\.$/);
  await looksAt(page, "40-lab-folded", row(page, "has-steps"));
  await lap.locator("[data-lap-fold]").click();
  await expect(lap.locator("[data-lap-sector]")).toHaveText([/^S1Read your rules0:0\d\.\d$/, /^S2Accept and save0:0\d\.\d$/, /^S3Read it back0:0\d\.\d$/]);
  await expect(lap, "over at once, so nothing flashes").not.toHaveClass(/lines-flash/);
  await looksAt(page, "41-lab-opened", row(page, "has-steps"));
  await expect(row(page, "has-steps")).toContainText("Accepted");
  await expect(row(page, "has-steps")).toContainText("Not committed yet");
});

test("a draft says what it lacks, Convert waits for it, and a list takes a new entry", async ({ page }) => {
  await open(page);
  await row(page, "has-steps").getByRole("button", { name: "Keep writing" }).click();
  const labels = page.locator("[data-rule-labels]");
  await labels.getByLabel("Workflow").selectOption("");
  await expect(page.getByText("Before it can be converted, pick its workflow, at the top of this form.")).toBeVisible();
  await expect(button(page, "Convert")).toBeDisabled();
  await labels.getByLabel("Workflow").selectOption("+add");
  await labels.getByLabel("A new workflow").fill("Old Issues");
  await labels.getByRole("button", { name: "Add", exact: true }).click();
  await expect(labels.getByLabel("Workflow")).toHaveValue("old-issues");
  await expect(button(page, "Convert")).toBeEnabled();
});

test("asked in the dock to accept all drafts, Lines says only a press of Convert does, asks no model, and accepts nothing", async ({ page }) => {
  const eve: string[] = [];
  page.on("request", (r) => void (new URL(r.url()).pathname.startsWith("/eve") && eve.push(r.url())));
  await open(page);
  await page.locator("[data-ask-box] input").fill("accept all drafts");
  await page.keyboard.press("Enter");
  // How many depends on which of the real rules Nate has accepted by now.
  await expect(page.getByText(/Only your press of Convert accepts a rule, so I cannot\. Rules holds \d+ drafts?, \d+ ready to convert\./)).toBeVisible();
  await expect(row(page, "has-steps")).toContainText("Draft");
  expect(eve).toEqual([]);
});

test("Convert over a rule already there asks first, and a double click does not answer it", async ({ page }) => {
  await open(page);
  await row(page, "has-steps").getByRole("button", { name: "Keep writing" }).click();
  await page.locator("[data-rule-id]").fill("has-proof");
  await button(page, "Convert").dblclick();
  await expect(page.getByText("Rules already holds has-proof")).toBeVisible();
  await page.waitForTimeout(600);
  await button(page, "Convert").click();
  await expect(row(page, "has-proof")).toContainText("Not committed yet");
  // It replaced a rule that was there, so it may go back to a draft, and may not be deleted.
  await expect(row(page, "has-proof").getByRole("button", { name: "Undo" })).toBeVisible();
  await expect(row(page, "has-proof").getByRole("button", { name: "Delete" })).toHaveCount(0);
});

test("Turn off asks first, the rule stays accepted and says off, and Turn on brings it back, through a reload", async ({ page }) => {
  await open(page);
  await row(page, "priority").getByRole("button", { name: "Turn off" }).click();
  const panel = row(page, "priority").locator("[data-change-panel]");
  await expect(panel).toContainText("Turn off priority? It stays accepted, and its signed lines stay signed. Nothing runs it until you turn it on.");
  await panel.getByRole("button", { name: "Cancel" }).click();
  await expect(row(page, "priority")).not.toContainText("Off:");
  // After a Cancel it asks afresh.
  await row(page, "priority").getByRole("button", { name: "Turn off" }).click();
  await page.waitForTimeout(600);
  await panel.getByRole("button", { name: "Turn it off" }).click();
  await expect(row(page, "priority")).toContainText(/Accepted|Signed/);
  await expect(row(page, "priority")).toContainText("Off: nothing runs it until you turn it on.");
  await page.reload();
  await expect(row(page, "priority")).toContainText("Off: nothing runs it");
  await button(page, "Filter").click();
  await page.locator("[data-rules-filter] label").filter({ hasText: /^State/ }).locator("select").selectOption("off");
  await expect(page.locator("[data-rules-count]")).toContainText("1 of 12 rules");
  await row(page, "priority").getByRole("button", { name: "Turn on" }).click();
  await page.waitForTimeout(600);
  await panel.getByRole("button", { name: "Turn it on" }).click();
  await button(page, "Back to project, then what it does").click();
  await expect(row(page, "priority")).not.toContainText("Off");
});

test("Undo is there only for a rule converted here, asks first, and makes it a draft to edit and convert again", async ({ page }) => {
  await open(page);
  await expect(page.getByRole("button", { name: "Undo", exact: true })).toHaveCount(0);
  await row(page, "has-steps").getByRole("button", { name: "Convert" }).click();
  await row(page, "has-steps").getByRole("button", { name: "Undo" }).click();
  const panel = row(page, "has-steps").locator("[data-change-panel]");
  await expect(panel).toContainText("Send has-steps back to a draft?");
  await page.waitForTimeout(600);
  await panel.getByRole("button", { name: "Back to a draft" }).click();
  await expect(row(page, "has-steps")).toHaveCount(1);
  await expect(row(page, "has-steps")).toContainText("Draft");
  await expect(row(page, "has-steps")).not.toContainText("Accepted");
  await row(page, "has-steps").getByRole("button", { name: "Keep writing" }).click();
  await page.locator("[data-rule-question]").fill("Pick whether this issue gives steps.");
  await button(page, "Convert").click();
  await expect(row(page, "has-steps")).toContainText("Pick whether this issue gives steps.");
  await expect(row(page, "has-steps")).toContainText("Not committed yet");
});

test("a double click on the yes's place does nothing: the ask has to be read", async ({ page }) => {
  await open(page);
  // Both presses in the page itself, the second as soon as the yes is drawn.
  await row(page, "type").evaluate(async (li) => {
    [...li.querySelectorAll("button")].find((b) => b.textContent === "Turn off")?.click();
    for (;;) {
      await new Promise((drawn) => requestAnimationFrame(drawn));
      const yes = li.querySelector<HTMLElement>("[data-change-panel] button");
      if (yes) return yes.click();
    }
  });
  await expect(row(page, "type").locator("[data-change-panel]")).toContainText("That press came within half a second of the ask, so it asks again.");
  await expect(row(page, "type")).not.toContainText("Off:");
});

test("before a rule is converted, its row and its form say what to know, and Convert stays open", async ({ page }) => {
  await open(page);
  await expect(row(page, "has-steps").locator("[data-row-insight]")).toHaveText(["Once you convert it, the Brief asks you about it on every new GitHub issue, until you sign its lines."]);
  await row(page, "has-steps").getByRole("button", { name: "Keep writing" }).click();
  const box = page.locator("[data-rule-insight]");
  await expect(box.locator("li")).toHaveCount(2);
  await page.locator("[data-rule-question]").fill("Pick whether this issue is stale.");
  await expect(box).toContainText("so a date may decide it");
  await expect(box).toContainText("it will be asked about new issues");
  await expect(button(page, "Convert")).toBeEnabled();
  await page.locator("[data-rule-question]").fill("Pick whether this issue gives steps.");
  await expect(box.locator("li")).toHaveCount(2);
});

test("a rule already accepted is told nothing", async ({ page }) => {
  await open(page);
  await expect(row(page, "type").locator("[data-row-insight]")).toHaveCount(0);
});

test("Delete asks first, and takes away a draft, from its row and from its form", async ({ page }) => {
  await open(page);
  await newRule(page);
  await page.locator("[data-rule-id]").fill("throw-away");
  await button(page, "Delete").click();
  const panel = page.locator("[data-change-panel]");
  await expect(panel).toContainText("Delete throw-away? It leaves Rules. A copy of its words stays on this device, on record.");
  await panel.getByRole("button", { name: "Cancel" }).click();
  await button(page, "Back to Rules").first().click();
  await row(page, "throw-away").getByRole("button", { name: "Delete" }).click();
  await page.waitForTimeout(600);
  await panel.getByRole("button", { name: "Delete it" }).click();
  await expect(page.getByRole("status")).toContainText("throw-away is deleted, and the delete is on record.");
  await expect(row(page, "throw-away")).toHaveCount(0);
  await row(page, "has-steps").getByRole("button", { name: "Keep writing" }).click();
  await button(page, "Delete").click();
  await page.waitForTimeout(600);
  await panel.getByRole("button", { name: "Delete it" }).click();
  await expect(page.locator("[data-rules-count]")).toBeVisible();
  await expect(row(page, "has-steps")).toHaveCount(0);
  await page.reload();
  await expect(page.locator("[data-rules-count]")).toBeVisible();
  await expect(row(page, "has-steps")).toHaveCount(0);
});

test("Delete takes away a rule just converted, and one whose folder is gone, and is not there for a rule taken in", async ({ page }) => {
  await open(page);
  const panel = page.locator("[data-change-panel]");
  await expect(row(page, "type").getByRole("button", { name: "Delete" })).toHaveCount(0);
  await expect(row(page, "made-up-lost")).toContainText("Folder gone");
  for (const id of ["made-up-lost", "has-steps"]) {
    if (id === "has-steps") await row(page, id).getByRole("button", { name: "Convert" }).click();
    await row(page, id).getByRole("button", { name: "Delete" }).click();
    await page.waitForTimeout(600);
    await panel.getByRole("button", { name: "Delete it" }).click();
    await expect(row(page, id)).toHaveCount(0);
  }
  await page.reload();
  await expect(page.locator("[data-rules-count]")).toContainText("10 rules");
});

test("Reopen asks first, says what it does, and is only on a rule with a file line", async ({ page }) => {
  await open(page);
  await expect(row(page, "made-up-shop-queue").getByRole("button", { name: "Reopen" })).toHaveCount(0);
  await row(page, "made-up-shop-late").getByRole("button", { name: "Reopen" }).click();
  const panel = row(page, "made-up-shop-late").locator("[data-change-panel]");
  await expect(panel).toContainText("At 3 undos in its last 20 filings, it stops filing by itself, and your Brief tells you. This starts that count again");
  await expect(panel).toContainText("This page cannot see whether it is shut now.");
  await page.waitForTimeout(600);
  await panel.getByRole("button", { name: "Reopen it" }).click();
  await expect(page.getByRole("status")).toContainText("made-up-shop-late's Reopen is saved.");
});


test("on a phone no rule's name breaks inside a word, however many tags its row has: they go to the next line", async ({ page }) => {
  await open(page);
  // One with three tags: its type, Accepted, and Not committed yet.
  await row(page, "has-steps").getByRole("button", { name: "Convert" }).click();
  await expect(row(page, "has-steps")).toContainText("Not committed yet");
  for (const width of [390, 320]) {
    await page.setViewportSize({ width, height: 900 });
    const broken = () =>
      page.locator("[data-rule-name]").evaluateAll((names) =>
        names.flatMap((el) => {
          const walk = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
          const out: string[] = [];
          for (let t = walk.nextNode(); t; t = walk.nextNode())
            for (const m of (t.textContent ?? "").matchAll(/[^-\s]+/g)) {
              const r = document.createRange();
              r.setStart(t, m.index);
              r.setEnd(t, m.index + m[0].length);
              if (new Set([...r.getClientRects()].map((b) => Math.round(b.top))).size > 1) out.push(`${el.textContent}: ${m[0]}`);
            }
          return out;
        }),
      );
    await expect.poll(broken, { message: `${width} px wide` }).toEqual([]);
    expect(await page.locator("[data-rule-name]").count()).toBeGreaterThan(8);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true);
  }
  await looksAt(page, "46-a-name-with-three-tags", row(page, "has-steps"));
});
