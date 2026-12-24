// What a person reads keeps its shape on the signed-in page: a float's row stays on one line where there is room for it, no comma or period
// stands alone in the folded glance, the chat shows its last answer, and Needs you comes back to its place after a reload. The page is the
// dev server's own, and each answer of this Lines' server is made up here, so nothing is built and nothing leaves this machine.
import { readFileSync } from "node:fs";
import { join } from "node:path";

import { expect, type Locator, type Page, test } from "@playwright/test";

import { yesesFor } from "../src/ruleset/made-up-folder.ts";

const text = (path: string) => readFileSync(new URL(`../../../${path}`, import.meta.url), "utf8");
const { github: owner } = JSON.parse(text("config/owner.json")) as { github: string };

const DESK = { width: 1280, height: 800 };
const PHONE = { width: 390, height: 844 };
const SPACINGS = ["comfortable", "compact"] as const;
/** Pictures of what each check looked at, where LINES_SHOTS names a folder. */
const SHOTS = process.env["LINES_SHOTS"];
const shot = async (page: Page, name: string) => void (SHOTS && (await page.screenshot({ path: join(SHOTS, `${name}.png`) })));

// The times name no zone, so they read the same wherever this runs.
const DAY = "2026-12-22T08:00:00";
const SAID = "2026-12-22T14:00:00.000Z";
const RULES = ["area", "has-proof", "priority", "type"];
const raced = (id: string, right: number, line: { call: number; file: number | null } | null) => ({ id, asked: 750, failed: 0, right: Math.round(right * 750), rightRate: right, lowestRate: right - 0.02, spentUsd: 0.02, line, why: "Made up." });
const RACE = { id: "r1", rule: "has-proof", by: "7", startedAt: DAY, endedAt: DAY, why: null, run: { spentUsd: 0.06, capUsd: 1, stopped: null, cases: {}, models: [raced("openai/gpt-6-luna-decisions", 0.943, { call: 0.7, file: 0.92 }), raced("typesafe-ai/jev-1.14.0", 0.912, { call: 0.74, file: null }), raced("made-up/careful-1", 0.88, null)] } };
const BRIEF = {
  at: DAY,
  filed: 3,
  asked: 2,
  sureNo: 1,
  items: [
    { subject: "public-org/history#12", rule: "type", pick: "bug", filed: true },
    { subject: "public-org/history#14", rule: "priority", pick: "p1", filed: true },
    { subject: "public-org/history#15", rule: "type", pick: "enhancement", filed: true },
    { subject: "public-org/history#17", rule: "area", pick: "channels", filed: false },
    { subject: "public-org/history#18", rule: "has-proof", pick: null, filed: false },
  ],
};
/** As many as wait, so Needs you is longer than a screen. */
const WAITING = Array.from({ length: 12 }, (_, i) => ({ id: `made-up-${i}`, login: `made-up-${i}`, name: `Made up ${i}`, role: "waiting", since: DAY, named: false }));
const CARDS = WAITING.length + 1;
const TYPE = { app: "lines", type: "rule", id: "type", label: "type" };
const lineOn = (id: string, by: string, words: string, at: string) => ({ id, to: { record: TYPE }, by: { kind: "person", id: by, name: by }, at, words, names: [], was: [] });
const TALK = [
  lineOn("l1", "ana", "The bug option reads well to me. Could we say what counts as a question, for issues that ask how something works?", "2026-12-22T14:00:00.000Z"),
  lineOn("l2", "dana", "Yes. I would keep the way out for those.", "2026-12-22T14:05:00.000Z"),
];

/** Each answer of this Lines' own server, made up. What is not here answers that it is not there, and nothing goes further. */
async function answers(page: Page): Promise<void> {
  const files: Record<string, string> = Object.fromEntries(["rules/lists.json", "rules/brief.json", "config/owner.json"].map((f) => [f, text(f)]));
  for (const id of RULES) for (const f of ["rule.json", "labels.json"]) files[`rules/${id}/${f}`] = text(`rules/${id}/${f}`);
  Object.assign(files, await yesesFor(...RULES.map((id) => files[`rules/${id}/rule.json`]!)));
  const says: Record<string, object> = {
    who: { setUp: true, ways: { github: true, google: false, email: false }, handle: owner, name: owner, github: owner, role: "owner", by: { way: "github", as: owner }, running: "made-up" },
    rules: { files, at: "made-up", repo: `${owner}/lines`, branch: "main", via: "commit" },
    people: { people: WAITING },
    drafts: { drafts: [] },
    race: { models: [], capUsd: 1, mostUsd: 1, repo: null, taps: false, can: false, races: [RACE] },
    "brief-today": BRIEF,
    kept: { kept: {} },
  };
  let asked = 0;
  await page.route("**/eve/v1/**", async (r) => {
    const url = new URL(r.request().url());
    const what = url.pathname.replace("/eve/v1/lines/", "");
    const say = (body: object, status = 200) => r.fulfill({ status, contentType: "application/json", body: JSON.stringify(body) });
    if (what === "chat") {
      asked += 1;
      return say({ says: `Answer ${asked}. type has no signed line, so the Brief asks about every case. To give it one, race it, and sign the lines the race finds.`, draft: null, changes: false, advice: [], note: null, costUsd: 0.0004, todayUsd: 0.002 });
    }
    if (what === "comments") {
      if (url.searchParams.has("people")) return say({ people: [] });
      if (url.searchParams.has("landed")) return say({ now: SAID, landed: [] });
      if (url.searchParams.has("heard")) return say({ talk: [], named: [], threads: [] });
      return say({ on: TYPE, gone: false, lines: TALK, seen: null });
    }
    return says[what] ? say(says[what]) : say({ why: "Made up: nothing is there." }, 503);
  });
}

const stage = (page: Page) => page.locator('[data-region="stage"]');
/** A float by what it shows: one opened from inside another stands beside it. */
const float = (page: Page, of = "") => page.locator(`[data-float^="lines/${of}"]`);
const folded = (page: Page) => page.locator("[data-glance-folded]");
const cards = (page: Page) => page.locator("[data-card]");
/** As Settings writes a person's pick of Spacing. */
const spaced = (page: Page, spacing: (typeof SPACINGS)[number]) => page.evaluate((s) => void (document.documentElement.dataset["spacing"] = s), spacing);
/** Two frames on, so what a change does to the page is drawn. */
const drawn = (page: Page) => page.evaluate(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))));
/**
 * The fonts have come, the page is laid out in them, and nothing on it is still opening. What is read or set before that does not last: a
 * font changes the lines above, and a fold that opens moves what is under it.
 */
const atRest = async (page: Page) => {
  await expect.poll(() => page.evaluate(() => document.fonts.status), { message: "the fonts have come" }).toBe("loaded");
  await drawn(page);
  await expect.poll(() => page.evaluate(() => document.getAnimations().length), { message: "nothing is still opening" }).toBe(0);
};
const open = async (page: Page, layout: "brief" | "canvas") => {
  await page.goto(`/admin.html?layout=${layout}`);
  await expect(layout === "brief" ? cards(page) : page.locator("[data-rule-row]")).toHaveCount(layout === "brief" ? CARDS : RULES.length, { timeout: 15_000 });
  await expect(folded(page).locator("[data-figure]")).toHaveCount(5, { timeout: 15_000 });
};

/**
 * What a person sees wrong in a float: it runs past the stage, or its title, or a row's name or value, breaks though it fits a float as wide
 * as one may be, 56 times the size of its small words. A title has its buttons beside it. A name takes as much as the longest in its list, so
 * the values stand under each other. `narrow` draws it that wide first, to show that a break is seen.
 */
const amiss = (of: Locator, narrow?: number) =>
  of.evaluate((box: HTMLElement, w) => {
    const own = box.style.cssText;
    if (w) box.style.setProperty("width", `${w}px`, "important");
    const wrong: string[] = [];
    const at = box.getBoundingClientRect();
    const layer = document.querySelector("[data-float-layer]")!.getBoundingClientRect();
    if (at.left < layer.left - 1 || at.right > layer.right + 1 || at.top < layer.top - 1 || at.bottom > layer.bottom + 1) wrong.push(`off the stage: ${Math.round(at.left - layer.left)} to ${Math.round(at.right - layer.left)} of ${Math.round(layer.width)}`);
    const probe = document.body.appendChild(document.createElement("i"));
    probe.style.cssText = "position:absolute;width:calc(var(--wx-text-sm) * 56)";
    const most = probe.getBoundingClientRect().width;
    probe.remove();
    const lines = (e: Element) => {
      const range = document.createRange();
      range.selectNodeContents(e);
      return new Set([...range.getClientRects()].filter((r) => r.width > 0).map((r) => Math.round(r.top))).size;
    };
    const whole = (e: HTMLElement) => {
      const was = e.style.cssText;
      e.style.cssText = `${was};position:absolute;width:max-content;max-width:none;white-space:nowrap`;
      const width = e.getBoundingClientRect().width;
      e.style.cssText = was;
      return width;
    };
    const title = box.querySelector<HTMLElement>("h2")!;
    const buttons = [...title.closest("header")!.querySelectorAll("button")].reduce((sum, b) => sum + b.getBoundingClientRect().width, 0);
    // The room between and around them, and for a button whose words grow once it is pressed.
    const beside = Math.ceil(whole(title) + buttons + 80);
    if (lines(title) > 1 && beside < most) wrong.push(`its title breaks at ${Math.round(at.width)} px, and needs ${beside}: ${title.textContent}`);
    let read = 0;
    for (const list of box.querySelectorAll("ul")) {
      const rows = [...list.querySelectorAll<HTMLElement>("button[data-row]")];
      const names = Math.max(0, ...rows.map((r) => whole(r.children[0] as HTMLElement)));
      for (const row of rows) {
        const [name, value] = [...row.children] as [HTMLElement, HTMLElement];
        read += 1;
        const beside = at.width - row.getBoundingClientRect().width + (Number.parseFloat(getComputedStyle(row).columnGap) || 0);
        const needs = Math.ceil(names + whole(value) + beside);
        if ((lines(name) > 1 || lines(value) > 1) && needs < most) wrong.push(`breaks at ${Math.round(at.width)} px, and needs ${needs}: ${name.textContent}: ${value.textContent}`);
      }
    }
    box.style.cssText = own;
    return { read, wrong };
  }, narrow);

test("a float's title and rows are whole where a float has room for them, and it stands on the stage: a rule, an option, a race and the last Brief, and a rule's channel, in both spacings, with the pane shut and open", async ({ page }) => {
  test.setTimeout(120_000);
  await page.setViewportSize(DESK);
  await answers(page);
  const wrong: Record<string, string[]> = {};
  const right: Record<string, string[]> = {};
  await open(page, "canvas");
  for (const pane of ["shut", "open"] as const)
    for (const spacing of SPACINGS) {
      const side = page.locator('[data-region="pane"]');
      if (((await side.getAttribute("data-state")) === "open") !== (pane === "open")) await (pane === "open" ? side.locator("[data-pane-strip]") : side.getByRole("button", { name: "Tuck the pane away" })).click();
      await expect(side).toHaveAttribute("data-state", pane === "open" ? "open" : "tucked");
      await spaced(page, spacing);
      await atRest(page);
      const look = async (what: string, of: Locator, rows = true) => {
        const name = `${what}, ${spacing}, the pane ${pane}`;
        await expect(of).toHaveCount(1);
        await atRest(page);
        const got = await amiss(of);
        wrong[name] = got.wrong;
        right[name] = [];
        await shot(page, `float-${what.replaceAll(" ", "-")}-${spacing}-pane-${pane}`);
        if (!rows) return;
        expect(got.read, `${name}: it has rows to read`).toBeGreaterThan(1);
        expect((await amiss(of, 240)).wrong, `${name}: a break is seen where one is`).not.toEqual([]);
      };
      const shut = async () => {
        while (await float(page).count()) await float(page).last().getByRole("button", { name: "Close", exact: true }).click();
      };
      const rule = float(page, "rule/type");
      const name = page.locator('[data-rule-row="type"] [data-mention]');
      await name.click();
      await look("a rule", rule);
      await rule.locator("[data-row]").first().click();
      await look("an option", float(page, "rule-option/"));
      await shut();
      await name.click();
      await rule.getByRole("button", { name: "Open its channel" }).click();
      await expect(rule.locator("[data-line]")).toHaveCount(TALK.length);
      await look("a channel", rule, false);
      await shut();
      for (const [what, figure, of] of [["a race", 2, "race/"], ["the last Brief", 4, "glance/brief"]] as const) {
        await folded(page).locator("[data-figure]").nth(figure).click();
        await look(what, float(page, of));
        await shut();
      }
    }
  // What was opened is saved a moment later. It is waited for, so nothing is asked once the page and its made-up answers are gone.
  await page.waitForFunction(() => !Object.keys(localStorage).some((k) => k.startsWith("lines.kept-dirty.")));
  expect(wrong).toEqual(right);
});

/** Each comma or period of the folded glance that stands on another line than the word before it, and at which widths from 288 px to 1280. */
const alone = (page: Page, planted = false) =>
  folded(page).evaluate((p: HTMLElement, plant) => {
    const own = p.style.cssText;
    const nodes: Text[] = [];
    const walk = document.createTreeWalker(p, NodeFilter.SHOW_TEXT);
    while (walk.nextNode()) if (walk.currentNode.textContent?.trim()) nodes.push(walk.currentNode as Text);
    const marks = [...p.querySelectorAll("[data-figure]")].flatMap((figure) => {
      const last = nodes.findLastIndex((n) => figure.contains(n));
      const [before, mark] = [nodes[last], nodes[last + 1]];
      return before && mark && /^[,.]/.test(mark.data) ? [{ before, mark }] : [];
    });
    // Planted: a line may end between a figure and its mark.
    if (plant) for (const m of marks) m.mark.before(document.createElement("wbr"));
    const at = (n: Text, from: number, to: number) => {
      const range = document.createRange();
      range.setStart(n, from);
      range.setEnd(n, to);
      return range.getBoundingClientRect();
    };
    const widths = new Map<string, number[]>();
    for (let w = 288; w <= 1280; w += 1) {
      p.style.cssText = `${own};width:${w}px;max-width:none`;
      for (const { before, mark } of marks) {
        if (at(mark, 0, 1).top < at(before, before.length - 1, before.length).bottom - 2) continue;
        const which = `"${mark.data[0]}" after "${before.data.trim()}"`;
        widths.set(which, [...(widths.get(which) ?? []), w]);
      }
    }
    p.style.cssText = own;
    return { marks: marks.length, wrong: [...widths].map(([which, at]) => `${which} at ${at.length} widths, the first ${at[0]} px and the last ${at.at(-1)}`) };
  }, planted);

test("no comma and no period stands alone on a line of the folded glance, at any width from a small phone to a desktop, in both spacings", async ({ page }) => {
  await answers(page);
  const wrong: Record<string, string[]> = {};
  for (const [on, size] of [["a phone", PHONE], ["a desktop", DESK]] as const)
    for (const spacing of SPACINGS) {
      await page.setViewportSize(size);
      await open(page, "brief");
      await spaced(page, spacing);
      await atRest(page);
      if (SHOTS) await page.locator('[data-region="glance"]').screenshot({ path: join(SHOTS, `glance-folded-${spacing}-${size.width}.png`) });
      const got = await alone(page);
      expect(got.marks, "each figure has a mark after it").toBe(5);
      expect((await alone(page, true)).wrong.length, "one that stands alone is seen").toBeGreaterThan(0);
      if (got.wrong.length) wrong[`${on}, ${spacing}`] = got.wrong;
    }
  expect(wrong).toEqual({});
});

for (const [on, size] of [["a desktop", DESK], ["a phone", PHONE]] as const)
  test(`the chat's last answer is in view after more than the chat holds, on ${on}, and one who scrolled back to read stays there until they ask`, async ({ page }) => {
    await page.setViewportSize(size);
    await answers(page);
    await open(page, "brief");
    // A phone's bottom row opens the ask sheet, and the way to the chat is in it.
    if (size === PHONE) await page.locator("[data-ask-open]").click();
    await page.locator("[data-chat-toggle]").click();
    const list = page.locator("[data-chat-lines]");
    await expect(list).toBeVisible();
    const lines = list.locator("[data-chat-line]");
    let said = 0;
    const ask = async (words: string) => {
      const box = page.locator("[data-ask-box]").filter({ visible: true });
      await box.locator("input, textarea").fill(words);
      await box.getByRole("button", { name: "Ask", exact: true }).click();
      said += 2;
      await expect(lines).toHaveCount(said);
      await expect(lines.last()).toContainText(`Answer ${said / 2}.`);
    };
    /** Whether the last line is whole in the list and on the screen, and how much of the list is out of view. */
    const last = () =>
      list.evaluate((ol) => {
        const [l, o] = [ol.lastElementChild!.getBoundingClientRect(), ol.getBoundingClientRect()];
        return { inView: l.top >= o.top - 1 && l.bottom <= Math.min(o.bottom, innerHeight) + 1, over: ol.scrollHeight - ol.clientHeight };
      });
    const unseen: string[] = [];
    for (let i = 1; i <= 10; i++) {
      await ask(`What waits, ${i}?`);
      await drawn(page);
      const { inView, over } = await last();
      if (!inView) unseen.push(`the answer to ask ${i}, with ${over} px of the chat out of view`);
    }
    await shot(page, `chat-${size.width}`);
    expect((await last()).over, "there is more than the chat holds").toBeGreaterThan(100);
    expect(unseen).toEqual([]);
    await list.evaluate((ol) => (ol.scrollTop = 0));
    await drawn(page);
    expect(await list.evaluate((ol) => ol.scrollTop), "nothing takes them back").toBe(0);
    await ask("And now?");
    await expect.poll(last, { message: "after their own next ask" }).toMatchObject({ inView: true });
  });

for (const [on, size] of [["a desktop", DESK], ["a phone", PHONE]] as const)
  test(`Needs you comes back to its place after a reload, on ${on}, before its fonts come and after`, async ({ page }) => {
    test.setTimeout(60_000);
    let bring = () => {};
    let held = Promise.resolve();
    await page.route(/\.woff2/, async (r) => {
      await held;
      await r.continue().catch(() => {});
    });
    await page.setViewportSize(size);
    await answers(page);
    await open(page, "brief");
    await atRest(page);
    const at = () => stage(page).evaluate((el) => el.scrollTop);
    const kept = await stage(page).evaluate((el) => {
      el.scrollTop = 300;
      return el.scrollTop;
    });
    expect(kept, "Needs you is longer than the screen").toBe(300);
    for (let i = 1; i <= 3; i++) {
      held = new Promise((r) => (bring = r));
      await page.reload({ waitUntil: "commit" });
      await expect(cards(page)).toHaveCount(CARDS, { timeout: 15_000 });
      await expect.poll(at, { message: `reload ${i}: it is put back before the fonts come` }).toBeGreaterThan(200);
      expect(await page.evaluate(() => document.fonts.status), "the fonts are still on their way").toBe("loading");
      bring();
      await atRest(page);
      expect(await at(), `reload ${i}: it is where it was`).toBe(kept);
    }
  });
