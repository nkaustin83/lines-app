// Until the server has said the rules, no place on the signed-in page says anything of one. Each says that Lines reads them, or that it could
// not, or says nothing. What the page was built with may be old, and a rule it shows as signed may no longer be. The page is the dev server's
// own, and each answer of this Lines' server is made up here, so nothing leaves this machine. The server's rule asks another question than
// the build's, so every frame that is drawn tells which of the two it came from.
import { expect, type Locator, type Page, test } from "@playwright/test";

import { type Answers, answers, at, broken, type Kept, kept, PHONES, shot, SPACINGS } from "./lines-at.ts";

const READING = "Lines is reading your rules.";
const NOT_READ = "Made up: no database. Lines could not read your rules, so none of them shows here yet.";
const NO_ANSWER = "This Lines did not answer. Check that you are online, and try again. Lines could not read your rules, so none of them shows here yet.";
const FLOAT_NOT_READ = "Lines could not read your rules just now. Reload the page to look again.";

const [ID, BUILT, LABELS] = kept("type");
const OLD = (JSON.parse(BUILT) as { question: string }).question;
const NOW = "Which type is this issue, as the server has it now?";
const ON_SERVER: Kept = [ID, JSON.stringify({ ...JSON.parse(BUILT), question: NOW }), LABELS];
const OPTION = (JSON.parse(BUILT) as { options: { id: string }[] }).options[0]!.id;
const pageOf = (of: string) => `/admin.html?layout=record&of=lines/${of}`;
const PAGE = pageOf(`rule/${ID}`);
const DAY = "2026-12-22T08:00:00.000Z";
const RACE = { id: "r1", rule: ID, by: "7", startedAt: DAY, endedAt: DAY, why: null, run: { spentUsd: 0.06, capUsd: 1, stopped: null, cases: {}, models: [{ id: "made-up/swift-1", asked: 750, failed: 0, right: 700, rightRate: 0.93, lowestRate: 0.91, spentUsd: 0.02, line: { call: 0.7, file: 0.92 }, why: null }] } };

const stage = (page: Page) => page.locator('[data-region="stage"]');
const waits = (page: Page) => page.locator("[data-rules-wait]");
const title = (page: Page) => stage(page).locator('article[data-frame-layout="record"] h1');
const float = (page: Page) => page.locator(`[data-float="lines/rule/${ID}"]`);
const find = (page: Page) => page.locator("dialog").filter({ has: page.locator("[data-find-box]") });
const glance = (page: Page) => page.locator('[data-region="glance"]').first();
const figure = (page: Page) => glance(page).locator("[data-figure]").filter({ hasText: /rules? signed/i });
const pin = (page: Page) => page.getByRole("region", { name: "Pinned" }).locator("[data-rail-go]");
/** What "About the rule" says, a line each, on its own page or in its float. */
const facts = (of: Locator) => of.locator("section").filter({ hasText: /^About the rule/ }).locator("li");
const LAST_READ = /^Last read\s*When this page was built, [A-Z][a-z]{2}\s\d{1,2}\sat\s\d{1,2}:\d{2}\s[AP]M/;
const pane = (page: Page) => page.locator("[data-work-pane]");

/** Looks at every frame that is drawn, in Rules' own root too, and keeps each place the build's words stood in. */
const watched = (page: Page) =>
  page.addInitScript((old) => {
    const seen = ((window as unknown as { seenOld: string[] }).seenOld = [] as string[]);
    const look = () => {
      const roots: (Document | ShadowRoot)[] = [document];
      for (const root of roots) for (const e of root.querySelectorAll("*")) if (e.shadowRoot) roots.push(e.shadowRoot);
      for (const root of roots) {
        const words = root instanceof Document ? (root.body?.innerText ?? "") : [...root.children].map((e) => (e as HTMLElement).innerText ?? "").join(" ");
        const i = words.indexOf(old);
        if (i >= 0 && seen.length < 5) seen.push(words.slice(Math.max(0, i - 60), i + old.length));
      }
      requestAnimationFrame(look);
    };
    requestAnimationFrame(look);
  }, OLD);
const oldSeen = (page: Page) => page.evaluate(() => (window as unknown as { seenOld: string[] }).seenOld);
/** Everything the page says now, in Rules' own root too, as a person reads it. */
const allWords = (page: Page) =>
  page.evaluate(() => {
    const roots: (Document | ShadowRoot)[] = [document];
    for (const root of roots) for (const e of root.querySelectorAll("*")) if (e.shadowRoot) roots.push(e.shadowRoot);
    return roots.map((root) => (root instanceof Document ? root.body.innerText : [...root.children].map((e) => (e as HTMLElement).innerText ?? "").join("\n"))).join("\n");
  });

type Server = "answers" | "holds" | "fails" | "is gone";
type Served = { says: Answers["says"]; /** What it does from now on. A call that is held is let go, unless it is to hang still. */ now: (how: Server, hangs?: boolean) => void };
/** This Lines' server, made up: its answer for the rules is held, is a failure, or never comes, until it is told to answer. */
async function served(page: Page, first: Server): Promise<Served> {
  const { says, posts } = await answers(page, [ON_SERVER]);
  says["race"] = () => ({ models: [], capUsd: 1, mostUsd: 1, repo: null, taps: false, can: false, races: [RACE] });
  // What a person keeps here, a pin among it, is the server's to keep, and a reload takes it from there.
  const keeps: Record<string, unknown> = {};
  says["kept"] = () => ({ kept: keeps });
  posts["kept"] = (asked: { do: string; kind: string; value: unknown }) => {
    if (asked.do === "keep") keeps[asked.kind] = asked.value;
    return { body: { ok: true } };
  };
  posts["chat"] = () => ({ status: 503, body: { why: "Made up: no model is asked here." } });
  let how = first;
  let letGo = () => {};
  let held = new Promise<void>((done) => (letGo = done));
  await page.route("**/eve/v1/lines/rules", async (r) => {
    if (how === "holds") await held;
    if (how === "fails") return r.fulfill({ status: 503, contentType: "application/json", body: JSON.stringify({ why: "Made up: no database." }) }).catch(() => {});
    if (how === "is gone") return r.abort().catch(() => {});
    await r.fallback().catch(() => {});
  });
  await watched(page);
  return {
    says,
    now(next, hangs = false) {
      how = next;
      if (hangs) return;
      if (next === "holds") held = new Promise<void>((done) => (letGo = done));
      else letGo();
    },
  };
}
/** Longer than a page takes to draw what it has at hand. */
const aWhile = (page: Page) => page.waitForTimeout(1_200);

/**
 * Every place that says something of a rule: how it is come to, where it says it, and its words while the server is held, where the rules could
 * not be read, and once they are. A place that is new is added here, and the last check below fails until it is.
 */
type Place = { name: string; go: (page: Page, load: () => Promise<void>) => Promise<void>; where: (page: Page) => Locator; /** Null where a person cannot come to it before the server has answered. */ held: string | RegExp | null; failed: string | RegExp; read: string | RegExp };
const to = (address: string) => async (page: Page, load: () => Promise<void>) => {
  await page.goto(address);
  await load();
};
const pins = async (page: Page) => {
  await page.goto("/admin.html?layout=canvas");
  await page.locator(`[data-rule-row="${ID}"]`).click({ button: "right", timeout: 15_000 });
  await page.getByRole("menuitem", { name: "Pin to the rail", exact: true }).click();
  await expect(page.getByRole("region", { name: "Pinned" })).toContainText(ID);
  await page.waitForFunction(() => !Object.keys(localStorage).some((k) => k.startsWith("lines.kept-dirty.")));
};
const PLACES: Place[] = [
  { name: "a rule's own page", go: to(PAGE), where: stage, held: READING, failed: NOT_READ, read: NOW },
  { name: "its history", go: to(PAGE), where: stage, held: READING, failed: NOT_READ, read: `Accepted ${ID}.` },
  { name: "an option's own page", go: to(pageOf(`rule-option/${ID}/${OPTION}`)), where: stage, held: READING, failed: NOT_READ, read: NOW },
  { name: "the page of every rule", go: to(pageOf("rules/all")), where: stage, held: READING, failed: NOT_READ, read: "Accepted by" },
  { name: "Rules", go: to("/admin.html?layout=canvas"), where: (page) => page.locator("[data-ruleset]"), held: READING, failed: NOT_READ, read: NOW },
  {
    name: "a float that comes back with the page",
    async go(page, load) {
      await page.goto("/admin.html?layout=canvas");
      await page.locator(`[data-rule-row="${ID}"] [data-mention]`).click({ timeout: 15_000 });
      await expect(float(page)).toContainText(NOW);
      await load();
    },
    where: float,
    held: "Opening.",
    failed: FLOAT_NOT_READ,
    read: NOW,
  },
  {
    name: "a pinned rule, and the page it opens",
    async go(page, load) {
      await pins(page);
      await page.goto("/admin.html?layout=brief");
      await load();
      await pin(page).first().click({ timeout: 15_000 });
    },
    where: stage,
    held: READING,
    failed: NOT_READ,
    read: NOW,
  },
  {
    name: "a right click's preview",
    async go(page, load) {
      await page.goto("/admin.html?layout=brief");
      await load();
      await figure(page).click({ button: "right", timeout: 15_000 });
      await page.getByRole("menuitem", { name: "Preview", exact: true }).click();
    },
    where: (page) => page.locator("[data-wx-preview]"),
    // A menu offers it on what names a rule, and while the server is held nothing does.
    held: null,
    failed: "Lines could not read its rules just now",
    read: NOW,
  },
  {
    name: "Find",
    async go(page, load) {
      await page.goto("/admin.html?layout=brief");
      await load();
      await page.locator("[data-find-open]").first().click({ timeout: 15_000 });
      await page.locator("[data-find-box]").fill(ID);
    },
    where: find,
    held: /[Ll]ooking in Lines/,
    failed: "Lines could not be searched just now.",
    read: NOW,
  },
  { name: "the glance", go: to("/admin.html?layout=brief"), where: glance, held: /^(?![\s\S]*\d\s+rules? signed)/, failed: "Not read rules signed", read: "0 rules signed" },
  {
    name: "eve's count of drafts",
    async go(page, load) {
      await page.goto("/admin.html?layout=brief");
      await load();
      await page.locator("[data-chat-toggle]").click({ timeout: 15_000 });
      const box = page.locator("[data-ask-box]").filter({ visible: true });
      await box.locator("input, textarea").fill("accept all drafts");
      await box.getByRole("button", { name: "Ask", exact: true }).click();
    },
    where: (page) => page.locator("[data-chat-line]").last(),
    held: /so I cannot\.\s*$/,
    failed: /so I cannot\.\s*$/,
    // What was said is not said over: the next ask counts them.
    read: /so I cannot\.\s*$/,
  },
  {
    name: "what a race's lines do, in Runs",
    async go(page, load) {
      await page.goto("/admin.html?layout=brief");
      await load();
      await expect(glance(page)).toBeVisible({ timeout: 15_000 });
      await aWhile(page);
      await page.getByRole("region", { name: "Places" }).getByRole("button", { name: "Runs", exact: true }).click();
      await page.locator("[data-run]").filter({ hasText: `Racing models on ${ID}.` }).getByRole("button", { name: "Show it in the pane" }).click({ timeout: 15_000 });
      await pane(page).getByRole("region", { name: "Outputs" }).getByRole("button").first().click();
    },
    where: (page) => page.locator("[data-output-float]").or(pane(page)).last(),
    held: "What they would do shows here once your rules have been read.",
    failed: "What they would do shows here once your rules have been read.",
    read: /.*/,
  },
];
/** What no place says of rules it has not read. */
const NEVER = /not yet signed|\b\d+\s+rules? signed|No rules yet|\b0 rules|Nothing found|record is gone|cannot open it|Nothing has happened to it yet|as the page was built|Accepted\b|Signed by|files by itself|it asks you|Rules holds/;

for (const [how, named] of [["holds", "the server held back"], ["fails", "a server that fails"], ["is gone", "no server at all"]] as const)
  test(`every place that says something of a rule, with ${named}: it says nothing the page was built with, and then what the server says`, async ({ browser }) => {
    test.setTimeout(240_000);
    const wrong: string[] = [];
    for (const place of PLACES)
      await test.step(place.name, async () => {
        const says = how === "holds" ? place.held : how === "is gone" && place.failed === NOT_READ ? NO_ANSWER : place.failed;
        if (says === null) return;
        // A browser of its own, so nothing that one place opened or pinned stands in the way of the next.
        const context = await browser.newContext({ viewport: { width: 1280, height: 800 } });
        const page = await context.newPage();
        page.setDefaultTimeout(15_000);
        const server = await served(page, "answers");
        const there = await place
          .go(page, async () => {
            server.now(how);
            await page.reload();
          })
          .then(() => true, (e: Error) => (wrong.push(`${place.name}, ${how}, could not be come to: ${e.message.split("\n").slice(0, 4).join(" ")}`), false));
        if (!there) return context.close();
        const soft = async (what: string, check: () => Promise<void>) => check().catch((e: Error) => void wrong.push(`${place.name}, ${what}: ${e.message.split("\n").slice(0, 6).join(" ").slice(0, 400)}`));
        await soft(how, () => expect(place.where(page)).toContainText(says, { useInnerText: true, timeout: 10_000 }));
        await aWhile(page);
        await soft(`${how}, a while on`, () => expect(place.where(page)).toContainText(says, { useInnerText: true, timeout: 1_000 }));
        const said = NEVER.exec(await allWords(page));
        if (said) wrong.push(`${place.name}, ${how}: the page says "${said[0]}"`);
        await shot(page, `first-read-${how.replace(" ", "-")}-${place.name.replace(/\W+/g, "-")}`);
        if (how === "holds") {
          server.now("answers");
          await soft("once the server answers", () => expect(place.where(page)).toContainText(place.read, { useInnerText: true, timeout: 10_000 }));
        }
        for (const old of await oldSeen(page)) wrong.push(`${place.name}, ${how}: a frame had the build's words: ${old.replace(/\s+/g, " ")}`);
        await context.close();
      });
    expect(wrong).toEqual([]);
  });

test("the places in the rail are the ones the checks above go over, so one that is new is added there", async ({ page }) => {
  await served(page, "answers");
  await page.goto("/admin.html?layout=brief");
  const places = page.locator("[data-rail-go]:not([data-settings-row])");
  await expect(places.first()).toBeVisible({ timeout: 15_000 });
  const named = (await places.allInnerTexts()).map((t) => t.split("\n").map((w) => w.trim()).filter((w) => /[a-z]{2}/i.test(w)).join(" ").replace(/ \d+ things? needs? you$/, ""));
  // Needs you has the glance, eve's chat and Find over it. Its cards are not of a rule's words, but for a race's lines: needs.ts, not read.
  expect(named).toEqual(["Needs you", "Rules", "Runs"]);
});

const whole = async (page: Page, name: string) => {
  for (const spacing of SPACINGS)
    for (const width of [...PHONES, 1280]) {
      await at(page, width, spacing);
      expect(await broken(waits(page).first()), `${name}, ${spacing} at ${width}`).toEqual([]);
    }
  await at(page, 1280, "comfortable");
};

test("a rule's own page, opened by its address and then reloaded, is one sentence until the server has said the rules", async ({ page }) => {
  test.setTimeout(90_000);
  const server = await served(page, "holds");
  for (const [how, go] of [["by its address", () => page.goto(PAGE)], ["reloaded", () => page.reload()]] as const) {
    server.now("holds");
    await go();
    await expect(waits(page), how).toHaveText(READING, { timeout: 15_000 });
    await aWhile(page);
    // Its name is from the address, for a screen reader alone.
    await expect(stage(page), how).toHaveText(`${ID} ${READING}`, { useInnerText: true });
    if (how === "reloaded") {
      await whole(page, READING);
      // On a phone it stands right under the page's name, not adrift in the empty page.
      await at(page, 390, "comfortable");
      const under = (await waits(page).boundingBox())!.y - (await stage(page).locator("[data-page-heading]").boundingBox().then((b) => b!.y + b!.height));
      expect(under).toBeGreaterThanOrEqual(0);
      expect(under).toBeLessThan(24);
      await at(page, 1280, "comfortable");
    }
    server.now("answers");
    await expect(title(page), how).toHaveText(NOW);
    await expect(waits(page), how).toHaveCount(0);
    expect(await oldSeen(page), `${how}, the build's words in no frame`).toEqual([]);
  }
});

for (const [how, says] of [["fails", NOT_READ], ["is gone", NO_ANSWER]] as const)
  test(`a rule's own page, where the server ${how}, says that the rules could not be read, and one press reads them once it answers`, async ({ page }) => {
    test.setTimeout(90_000);
    const server = await served(page, how);
    const again = () => waits(page).getByRole("button", { name: "Read them again" }).click();
    await page.goto(PAGE);
    await expect(waits(page).locator("p")).toHaveText(says, { timeout: 15_000 });
    await whole(page, says);
    // Pressed too soon, it says so again.
    await again();
    await expect(waits(page).locator("p")).toHaveText(says);
    server.now("answers");
    await again();
    await expect(title(page)).toHaveText(NOW);
    await expect(stage(page).locator("[data-history-line]")).toContainText([`Accepted ${ID}.`]);
    expect(await oldSeen(page), "the build's words in no frame").toEqual([]);
  });

test("Rules takes up again once the server answers, and keeps what it has read when a later read fails", async ({ page }) => {
  test.setTimeout(90_000);
  const server = await served(page, "fails");
  const folder = page.locator("[data-rules-folder]");
  await page.goto("/admin.html?layout=canvas");
  await expect(folder.locator("p")).toHaveText(NOT_READ, { timeout: 15_000 });
  await expect(page.locator("[data-rule-row], [data-rules-count]")).toHaveCount(0);
  await expect(page.getByRole("button", { name: "New rule" })).toBeDisabled();
  server.now("answers");
  await folder.getByRole("button", { name: "Read them again" }).click();
  await expect(page.locator(`[data-rule-row="${ID}"]`)).toContainText(NOW);
  await expect(page.locator("[data-rules-count]")).toHaveText("1 rule, by project, then what it does");
  await expect(page.getByRole("button", { name: "New rule" })).toBeEnabled();
  server.now("fails");
  await page.evaluate(() => void dispatchEvent(new Event("focus")));
  await expect(folder.locator("p")).toHaveText("Made up: no database. These are your rules as last read.");
  await expect(page.locator(`[data-rule-row="${ID}"]`)).toContainText(NOW);
});

test("a server that takes the call and never answers: after 15 seconds each place says that the rules could not be read, and one press reads them", async ({ page, context }) => {
  test.setTimeout(90_000);
  const late = "This Lines did not answer within 15 seconds. Lines could not read your rules, so none of them shows here yet.";
  const rules = await context.newPage();
  const [one, two] = [await served(page, "holds"), await served(rules, "answers")];
  // Rules, with a float that comes back with it.
  await rules.goto("/admin.html?layout=canvas");
  await rules.locator(`[data-rule-row="${ID}"] [data-mention]`).click({ timeout: 15_000 });
  await expect(float(rules)).toContainText(NOW);
  two.now("holds");
  await Promise.all([page.goto(PAGE), rules.reload()]);
  for (const p of [page, rules]) await expect(waits(p)).toHaveText(READING, { timeout: 15_000 });
  await expect(float(rules)).toContainText("Opening.");
  await expect(waits(page).locator("p")).toHaveText(late, { timeout: 20_000 });
  await expect(rules.locator("[data-rules-folder] p")).toHaveText(late, { timeout: 20_000 });
  await expect(float(rules)).toContainText(FLOAT_NOT_READ);
  await whole(page, late);
  // The call that hung hangs still, and the next one does not wait behind it.
  for (const [p, server] of [[page, one], [rules, two]] as const) {
    server.now("answers", true);
    await p.getByRole("button", { name: "Read them again" }).click();
  }
  await expect(title(page)).toHaveText(NOW);
  await expect(rules.locator(`[data-rule-row="${ID}"]`)).toContainText(NOW);
});

test("a member's page shows the rules it was built with, and says so on a rule's own page, in its float, on Rules and in Find; the owner's says so in none", async ({ page }) => {
  test.setTimeout(90_000);
  const server = await served(page, "holds");
  const who = server.says["who"]!();
  server.says["who"] = () => ({ ...who, handle: "made-up-member", name: "Made up", github: "made-up-member", role: "member", by: { way: "github", as: "made-up-member" } });
  const from = `From: rules/${ID}/rule.json, as the page was built`;
  await page.goto(PAGE);
  await expect(title(page)).toHaveText(OLD, { timeout: 15_000 });
  await expect(facts(stage(page)).first()).toHaveText(LAST_READ);
  await page.goto("/admin.html?layout=canvas");
  await page.locator(`[data-rule-row="${ID}"] [data-mention]`).click({ timeout: 15_000 });
  await expect(float(page)).toContainText(from);
  await expect(facts(float(page)).first()).toHaveText(LAST_READ);
  const told = page.locator("[data-rules-folder] p");
  await expect(told).toHaveText(/^These are the rules as this page was built, [A-Z][a-z]{2} \d{1,2} at \d{1,2}:\d{2}\s[AP]M\.$/);
  for (const spacing of SPACINGS)
    for (const width of [...PHONES, 1280]) {
      await at(page, width, spacing);
      expect(await broken(told), `${spacing} at ${width}`).toEqual([]);
    }
  await at(page, 1280, "comfortable");
  const heads = async () => {
    await page.goto("/admin.html?layout=brief");
    await page.locator("[data-find-open]").first().click({ timeout: 15_000 });
    await page.locator("[data-find-box]").fill(ID);
    await expect(find(page).locator("[data-find-row]").filter({ hasText: ID }).first()).toBeVisible({ timeout: 10_000 });
    return find(page).locator("[data-find-group] h3").allTextContents();
  };
  expect(await heads()).toContain("Rules, as the page was built");
  // The owner's page, with the server's rules on it.
  server.says["who"] = () => who;
  server.now("answers");
  const owners = await heads();
  expect(owners).toContain("Rules");
  expect(owners.join()).not.toContain("built");
  await page.goto("/admin.html?layout=canvas");
  await expect(page.locator(`[data-rule-row="${ID}"]`)).toContainText(NOW, { timeout: 15_000 });
  await expect(told).toHaveCount(0);
  // Its float comes back with the page.
  await expect(float(page)).toContainText(`From: rules/${ID}/rule.json, on GitHub`);
  await expect(facts(float(page)).first()).toHaveText(/^Type/);
  expect(await allWords(page)).not.toMatch(/page was built|Last read/);
  await page.goto(PAGE);
  await expect(title(page)).toHaveText(NOW);
  await expect(facts(stage(page)).first()).toHaveText(/^Type/);
  expect(await allWords(page)).not.toMatch(/page was built|Last read/);
});

test("an admin who is not the owner: the glance waits for the rules too, and counts the server's", async ({ page }) => {
  const server = await served(page, "holds");
  const who = server.says["who"]!();
  server.says["who"] = () => ({ ...who, handle: "made-up-admin", name: "Made up", github: "made-up-admin", role: "admin", by: { way: "github", as: "made-up-admin" } });
  await page.goto("/admin.html?layout=brief");
  await expect(page.locator("[data-rail-go]").first()).toBeVisible({ timeout: 15_000 });
  await aWhile(page);
  await expect(figure(page)).toHaveCount(0);
  server.now("answers");
  await expect(figure(page)).toHaveAccessibleName(/^Rules signed, 0,/, { timeout: 15_000 });
  server.now("fails");
  await page.reload();
  await expect(figure(page)).toHaveAccessibleName(/^Rules signed, Not read, Reload to look again\./, { timeout: 15_000 });
});

/**
 * Looks at every frame from now on, and keeps each part that is not where it stood in the first, in whole pixels. What is under the glance is
 * counted from the glance's lower edge: on a phone its sentence takes a second line once its figures are read, and that room is the base's.
 */
const watchStands = (page: Page) =>
  page.evaluate(() => {
    const stands = () => {
      const out: Record<string, [number, number]> = {};
      const under = document.querySelector('[data-region="glance"]')?.getBoundingClientRect();
      const mark = (name: string, e: Element | null | undefined) => {
        const r = e?.getBoundingClientRect();
        if (r?.width) out[name] = [Math.round(r.left), Math.round(r.top - (under && r.top >= under.bottom - 1 && !e?.closest('[data-region="dock"]') ? under.bottom : 0))];
      };
      for (const e of document.querySelectorAll("[data-region]")) mark(`the ${e.getAttribute("data-region")}`, e);
      for (const e of document.querySelectorAll("[data-find-open], [data-ask-open], [data-ask-box], [data-strip-room], [data-strip-sections]")) mark(e.hasAttribute("data-strip-sections") || e.hasAttribute("data-strip-room") ? "the strip" : [...e.getAttributeNames()].find((n) => n.startsWith("data-"))!, e);
      const rules = [...document.querySelectorAll("*")].find((e) => e.shadowRoot?.querySelector("[data-ruleset]"))?.shadowRoot;
      mark("Rules' title", rules?.querySelector("header h2"));
      mark("the line under it", rules?.querySelector("[data-rules-wait], [data-rules-count]"));
      for (const b of rules?.querySelectorAll("header button") ?? []) mark(`the button ${b.textContent}`, b);
      return out;
    };
    const first = stands();
    const moved: Record<string, string> = {};
    (window as unknown as { moved: typeof moved }).moved = moved;
    const look = () => {
      const now = stands();
      for (const [part, [x, y]] of Object.entries(first)) {
        const at = now[part];
        if (at && (at[0] !== x || at[1] !== y)) moved[part] = `from ${x}, ${y} to ${at[0]}, ${at[1]}`;
      }
      requestAnimationFrame(look);
    };
    requestAnimationFrame(look);
    return Object.keys(first);
  });

for (const [name, address] of [["a rule's own page", PAGE], ["Rules", "/admin.html?layout=canvas"]] as const)
  test(`${name} does not jump when the server's answer comes, in any frame, on a phone and a desktop, in both spacings`, async ({ page }) => {
    test.setTimeout(120_000);
    const server = await served(page, "holds");
    const jumps: string[] = [];
    for (const spacing of SPACINGS)
      for (const width of [390, 1280]) {
        server.now("holds");
        await page.goto(address);
        await expect(waits(page)).toHaveText(READING, { timeout: 15_000 });
        await at(page, width, spacing);
        const parts = await watchStands(page);
        expect(parts.length, "there is something to stand still").toBeGreaterThan(3);
        // A person who writes in the ask box as the answer comes keeps the cursor.
        const box = page.locator("[data-ask-box] :is(input, textarea)").filter({ visible: true }).first();
        if (width === 1280) await box.focus();
        if (name === "Rules") expect(parts).toContain("Rules' title");
        server.now("answers");
        await expect(name === "Rules" ? page.locator(`[data-rule-row="${ID}"]`) : title(page)).toBeVisible();
        await aWhile(page);
        if (width === 1280) await expect(box).toBeFocused();
        const moved = await page.evaluate(() => (window as unknown as { moved: Record<string, string> }).moved);
        for (const [part, how] of Object.entries(moved)) jumps.push(`${spacing} at ${width}, ${part}: ${how}`);
      }
    expect(jumps).toEqual([]);
  });
