// Runs, opened by its own address or reloaded: until the server has said the runs, it says that Lines reads them, or that it could not, with
// one press to try again. "No runs yet." is said only once the server has said that there are none. The page is the dev server's own, and
// each answer of this Lines' server is made up here, so nothing leaves this machine.
import { expect, type Page, test } from "@playwright/test";

import { type Answers, answers, at, kept, pressAfter, shot, SPACINGS, watchStands, wholeAt } from "./lines-at.ts";

const READING = "Lines is reading its runs.";
const NEVER = "Lines could not read its runs. None of them shows here yet.";
const NONE = "No runs yet. Ask for something in the dock, or act on a card.";
const RUNS = "/admin.html?layout=run";
const DAY = "2026-12-22T08:00:00.000Z";
const RACE = { id: "r1", rule: "type", by: "7", startedAt: DAY, endedAt: DAY, why: "Made up.", run: null, progress: null };
const BRIEF = { at: "2026-12-23T14:00:00.000Z", filed: 1, asked: 0, items: [{ subject: "made-up/repo#1", rule: "type", pick: "bug", filed: true }] };

const stage = (page: Page) => page.locator('[data-region="stage"]');
const waits = (page: Page) => page.locator("[data-runs-wait]");
const cards = (page: Page) => page.locator("[data-frame-layout='run'] [data-run]");
const again = (page: Page) => waits(page).getByRole("button", { name: "Read them again" }).click();
/** Longer than a page takes to draw what it has at hand. */
const aWhile = (page: Page) => page.waitForTimeout(1_200);
/** Looks at every frame that is drawn, and counts those that said there are no runs. */
const watched = (page: Page) =>
  page.addInitScript(() => {
    const w = window as unknown as { saidNone: number };
    w.saidNone = 0;
    const look = () => {
      if (document.querySelector<HTMLElement>("[data-frame-layout='run']")?.checkVisibility() && document.body.innerText.includes("No runs yet")) w.saidNone++;
      requestAnimationFrame(look);
    };
    requestAnimationFrame(look);
  });
const saidNone = (page: Page) => page.evaluate(() => (window as unknown as { saidNone: number }).saidNone);

type Server = "answers" | "holds" | "fails" | "is gone";
type Read = "race" | "brief-today";
/** This Lines' server, made up: each of its two answers is held, is a failure, or never comes, until it is told to answer. */
async function served(page: Page, first: Server): Promise<{ says: Answers["says"]; now: (how: Server, what?: readonly Read[], hangs?: boolean) => void; some: (yes: boolean) => void }> {
  const { says } = await answers(page, [kept("type")]);
  let some = true;
  says["race"] = () => ({ models: [], capUsd: 1, mostUsd: 1, repo: null, taps: false, can: false, races: some ? [RACE] : [] });
  says["brief-today"] = () => (some ? BRIEF : { at: null, filed: 0, asked: 0, items: [] });
  const how: Record<Read, Server> = { race: first, "brief-today": first };
  // Each read is held by itself, so that one may be let go and the other not.
  const held: Record<Read, (() => void)[]> = { race: [], "brief-today": [] };
  for (const what of ["race", "brief-today"] as const)
    await page.route(`**/eve/v1/lines/${what}`, async (r) => {
      if (how[what] === "holds") await new Promise<void>((go) => held[what].push(go));
      if (how[what] === "fails") return r.fulfill({ status: 503, contentType: "application/json", body: JSON.stringify({ why: what === "race" ? "Made up: no database." : "Lines could not read the last Brief." }) }).catch(() => {});
      if (how[what] === "is gone") return r.abort().catch(() => {});
      await r.fallback().catch(() => {});
    });
  await watched(page);
  return {
    says,
    some: (yes) => void (some = yes),
    now(next, what = ["race", "brief-today"], hangs = false) {
      for (const w of what) how[w] = next;
      if (next === "holds" || hangs) return;
      for (const w of what) for (const go of held[w].splice(0)) go();
    },
  };
}

test("Runs, opened by its address and then reloaded, is one sentence until the server has said the runs, and says that there are none only when there are none", async ({ page }) => {
  test.setTimeout(90_000);
  const server = await served(page, "holds");
  for (const [how, go, some] of [["by its address", () => page.goto(RUNS), true], ["reloaded", () => page.reload(), true], ["reloaded, with none", () => page.reload(), false]] as const) {
    server.now("holds");
    server.some(some);
    await go();
    await expect(stage(page), how).toHaveText(`Runs ${READING}`, { useInnerText: true, timeout: 15_000 });
    await aWhile(page);
    await expect(stage(page), how).toHaveText(`Runs ${READING}`, { useInnerText: true });
    if (how === "reloaded") {
      await wholeAt(page, waits(page), READING);
      await shot(page, "runs-reading");
    }
    // One of the two is not enough: the other may hold a run.
    server.now("answers", ["race"]);
    await aWhile(page);
    if (!some) await expect(waits(page), `${how}, the races alone`).toHaveText(READING);
    expect(await saidNone(page), `${how}, frames that said there are none before it was known`).toBe(0);
    server.now("answers");
    if (some) await expect(cards(page), how).toContainText(["The morning Brief.", "Racing models on type."]);
    else await expect(stage(page), how).toHaveText(`Runs ${NONE}`, { useInnerText: true });
    await expect(waits(page), how).toHaveCount(0);
    if (some) expect(await saidNone(page), `${how}, frames that said there are none`).toBe(0);
  }
});

for (const [how, what, says] of [
  ["fails", ["race", "brief-today"], `Made up: no database. ${NEVER}`],
  ["fails for the last Brief alone", ["brief-today"], `Lines could not read the last Brief. ${NEVER}`],
  ["is gone", ["race", "brief-today"], `This Lines did not answer. Check that you are online, and try again. ${NEVER}`],
] as const)
  test(`Runs, where the server ${how}, says that the runs could not be read, and one press reads them once it answers`, async ({ page }) => {
    test.setTimeout(90_000);
    const server = await served(page, "answers");
    const down = how === "is gone" ? "is gone" : "fails";
    server.now(down, what);
    await page.goto(RUNS);
    await expect(stage(page).locator("p").filter({ visible: true })).toHaveText([says], { timeout: 15_000 });
    expect(await pressAfter(page, waits(page)), says).toEqual([]);
    await shot(page, `runs-${how.replace(/\W+/g, "-")}`);
    // Pressed too soon, it says so again.
    await again(page);
    await expect(waits(page).locator("p")).toHaveText(says);
    server.now("answers");
    await again(page);
    await expect(cards(page)).toContainText(["The morning Brief.", "Racing models on type."]);
    expect(await saidNone(page), "frames that said there are none").toBe(0);
    // What was read stays, when a later read fails.
    server.now(down, what);
    await page.evaluate(() => void dispatchEvent(new Event("focus")));
    await aWhile(page);
    await expect(waits(page)).toHaveCount(0);
    await expect(cards(page)).toHaveCount(2);
  });

test("Runs, where the server takes the call and never answers: after 15 seconds it says that the runs could not be read, and one press reads them", async ({ page }) => {
  test.setTimeout(60_000);
  const late = `This Lines did not answer within 15 seconds. ${NEVER}`;
  const server = await served(page, "holds");
  await page.goto(RUNS);
  await expect(stage(page).locator("p").filter({ visible: true })).toHaveText([READING], { timeout: 15_000 });
  await expect(waits(page).locator("p")).toHaveText(late, { timeout: 20_000 });
  expect(await pressAfter(page, waits(page)), late).toEqual([]);
  // The calls that hung hang still, and the next ones do not wait behind them.
  server.now("answers", undefined, true);
  await again(page);
  await expect(cards(page)).toHaveCount(2);
  expect(await saidNone(page), "frames that said there are none").toBe(0);
});

test("Runs does not jump when the server's answer comes, in any frame, on a phone and a desktop, in both spacings", async ({ page }) => {
  test.setTimeout(90_000);
  const server = await served(page, "holds");
  const jumps: string[] = [];
  for (const spacing of SPACINGS)
    for (const width of [390, 1280]) {
      server.now("holds");
      await page.goto(RUNS);
      await expect(waits(page)).toHaveText(READING, { timeout: 15_000 });
      await at(page, width, spacing);
      expect((await watchStands(page)).length, "there is something to stand still").toBeGreaterThan(3);
      server.now("answers");
      await expect(cards(page)).toHaveCount(2);
      await aWhile(page);
      const moved = await page.evaluate(() => (window as unknown as { moved: Record<string, string> }).moved);
      for (const [part, how] of Object.entries(moved)) jumps.push(`${spacing} at ${width}, ${part}: ${how}`);
    }
  expect(jumps).toEqual([]);
});
