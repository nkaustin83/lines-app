// What a rule is written in, raced in, labeled in and converted in is read whole, as its row is, rules-lines.spec.ts: a sentence stays on one
// line where it fits one, and where it does not, no word of it stands alone. Each answer of this Lines' server is made up, in lines-at.ts and
// here, with the words the server and the engine really say. No model is asked, and nothing is spent.
import { giveYes } from "@eve-lines/rules";
import { parseRule, wordsFingerprint } from "@eve-lines/shapes";
import { expect, type Page, test } from "@playwright/test";

import type { LabelLook, Race, RaceLook, RacePlan } from "../src/ruleset/race.ts";
import { type Answers, answers, asDraft, at, broken, filesOf, kept, onTwoLines, open, owner, press, row, rules, shot, SHOTS, SPACINGS } from "./lines-at.ts";

const WIDTHS = [360, 390, 412, 768, 1280];
/** The names are long, as real ones are. */
const MODELS = ["made-up-lab/careful-and-slow-1", "made-up-lab/quick-and-small-2"] as const;

/** Looks at what is open now, at every width and in both spacings, and keeps each sentence that is drawn wrong. */
const looker = (page: Page) => {
  const wrong: string[] = [];
  const look = async (what: string, pictured = false) => {
    for (const spacing of SPACINGS)
      for (const width of WIDTHS) {
        await at(page, width, spacing);
        wrong.push(...(await broken(rules(page))).map((w) => `${what}, ${width}, ${spacing}: ${w}`));
        if (!SHOTS || !pictured || spacing !== "comfortable" || (width !== 390 && width !== 1280)) continue;
        for (const colorScheme of ["light", "dark"] as const) {
          await page.emulateMedia({ colorScheme });
          // Tall, so all of it is in one picture. The page writes its own spacing again as it turns dark or light, so it is set after.
          await at(page, width, spacing, width < 600 ? 1700 : 1200);
          await shot(page, `${what.replaceAll(" ", "-")}-${width}-${colorScheme}`);
        }
        await page.emulateMedia({ colorScheme: "light" });
      }
  };
  return { wrong, look };
};

test("New rule, and the form of each type, say each sentence whole where it fits a line, and leave no word alone", async ({ page }) => {
  test.setTimeout(180_000);
  await answers(page, [kept("type")]);
  await open(page, 1);
  const { wrong, look } = looker(page);
  for (const [form, where] of [["sort", "asked"], ["flag", "brief"], ["rate", "brief"]] as const) {
    await press(page, "New rule");
    if (form === "sort") await look("the types", true);
    await page.locator(`[data-type-card="${form}"]`).click();
    if (form === "sort") await look("where it runs");
    await page.locator(`[data-where="${where}"]`).click();
    const write = page.locator("[data-write]");
    await write.locator("[data-rule-id]").fill(`which-team-${form}`);
    // A question that leans on a date, and does not start as a Sort's does, so the form has the most to say of it.
    await write.locator("[data-rule-question]").fill("Which team looks at this GitHub issue once it is 30 days old?");
    if (form === "flag") await page.locator("[data-rule-labels]").getByRole("combobox", { name: "Does", exact: true }).selectOption("label");
    await expect(page.locator("[data-rule-insight]")).toBeVisible();
    await look(`the form of a ${form}`, true);
    if (form === "rate") {
      // What stands beside a button is level with the button's own words.
      const middle = async (words: string | RegExp) => {
        const box = await write.getByText(words).boundingBox();
        return box ? box.y + box.height / 2 : Number.NaN;
      };
      expect(Math.abs((await middle(/^\s*A Rate has/)) - (await middle("Add a level"))), "how far the words are from the button's middle").toBeLessThan(2);
    }
    await press(page.locator("header"), "Back to Rules");
  }
  expect(wrong).toEqual([]);
});

test("what eve says of a draft it wrote is read whole too, and an address in it is no link", async ({ page }) => {
  test.setTimeout(120_000);
  await answers(page, [kept("type")]);
  await open(page, 1);
  await press(page, "New rule");
  await page.locator('[data-type-card="sort"]').click();
  await page.locator('[data-where="asked"]').click();
  await page.locator("[data-write] [data-rule-id]").fill("which-team");
  // eve's words are kept with the draft on this device. These are made up, and no model was asked.
  const advice = ["Two of these teams look at old issues, so a model may pick either. Say which one goes first.", "Thirty days is a date. Code can count days, as in https://github.com/public-org/history/issues/41.", "Say what a person does when no team fits."];
  const drafts = await page.evaluate((said) => {
    const keys = Object.keys(localStorage).filter((k) => k.startsWith("wx.lines.ruleset-drafts."));
    for (const k of keys) localStorage.setItem(k, JSON.stringify((JSON.parse(localStorage.getItem(k)!) as object[]).map((d) => ({ ...d, advice: said }))));
    return keys.length;
  }, advice);
  expect(drafts, "the drafts kept on this device").toBe(1);
  await page.reload();
  const says = page.locator("[data-eve-says]");
  await expect(says.getByRole("listitem")).toHaveText(advice);
  await expect(says.getByRole("link")).toHaveCount(0);
  const { wrong, look } = looker(page);
  await says.scrollIntoViewIfNeeded();
  await look("what eve says", true);
  expect(wrong).toEqual([]);
});

const line = (call: number, file: number | null, cases: number, right: number) => ({ call, file, evidence: { aboveCall: { cases, right }, aboveFile: file === null ? null : { cases: cases - 20, right: right - 18 } } });
const side = (cases: number, right: number, l: ReturnType<typeof line> | null, why: string | null = null) => ({ cases, right, rightRate: right / cases, lowestRate: right / cases - 0.1, line: l, why, callWants: l ? null : 14, fileWants: l?.file === null ? 23 : null });
/** What each made-up race found: a Flag's with one side signed for asking alone, a Rate's with its misses, and a Sort's stopped at its cap. */
const FOUND: Record<string, Race["run"]> = {
  "is-bug": {
    form: "flag", spentUsd: 0.0231, capUsd: 1, stopped: null, cases: { yes: 70, no: 50 },
    models: [
      { id: MODELS[0], asked: 120, failed: 0, right: 109, rightRate: 0.91, lowestRate: 0.84, spentUsd: 0.02, line: null, why: null, letPast: 3, sides: { yes: side(70, 64, line(0.62, null, 66, 62)), no: side(50, 45, line(0.5, 0.91, 48, 45)) } },
      { id: MODELS[1], asked: 120, failed: 0, right: 88, rightRate: 0.73, lowestRate: 0.65, spentUsd: 0.0031, line: null, why: null, letPast: 0, sides: { yes: side(80, 60, line(0.7, 0.95, 50, 46)), no: side(40, 28, null, "No line reaches 90 percent right with enough cases above it.") } },
    ],
    sameAs: { rule: "type", ranAt: "2026-12-09T22:00:00.000Z", left: 2, models: [{ id: MODELS[0], cases: 118, right: 107, wasRight: 101 }] },
  },
  urgency: {
    form: "rate", levels: ["later", "soon", "now"], askOnly: ["now"], spentUsd: 0.011, capUsd: 1, stopped: null, cases: { later: 40, soon: 40, now: 40 },
    models: [{ id: MODELS[0], asked: 120, failed: 0, right: 101, rightRate: 0.84, lowestRate: 0.76, spentUsd: 0.011, line: line(0.71, 0.93, 90, 84), why: null, misses: { oneLow: 9, oneHigh: 7, moreLow: 1, moreHigh: 2 } }],
  },
  type: {
    spentUsd: 0.05, capUsd: 0.05, stopped: "It stopped at its cap, with 31 cases not asked.", cases: { bug: 60, enhancement: 40, question: 20 },
    models: [{ id: MODELS[0], asked: 89, failed: 0, right: 70, rightRate: 0.78, lowestRate: 0.68, spentUsd: 0.05, line: null, why: "No line reaches 90 percent right with enough cases above it." }],
  },
};
const PLANS: Record<string, Partial<RacePlan>> = {
  "is-bug": { form: "flag", options: ["yes", "no"], byOption: { yes: 70, no: 21 }, leftOut: 2 },
  urgency: { form: "rate", options: ["later", "soon", "now"], byOption: { later: 40, soon: 40, now: 40 } },
  type: { options: ["bug", "enhancement", "question"], byOption: { bug: 12, enhancement: 9, question: 4 }, cases: 25 },
};

/** A race, from the panel opened to what it found, with each of its waits held until it is looked at. */
async function race(page: Page, { says, posts }: Answers, rule: string, look: (what: string, pictured?: boolean) => Promise<void>, pictured = false): Promise<void> {
  const of = { id: `made-up-${rule}`, rule, by: owner, startedAt: "2026-12-23T19:00:00.000Z", why: null };
  const track = { calls: 240, back: 131, spentUsd: 0.012, capUsd: 1, left: [{ id: "made-up-lab/trains-3", why: "made-up-lab/trains-3 has no provider that agrees not to train on what it is sent. Pick another model." }], models: MODELS.map((id, i) => ({ id, calls: 120, back: 70 - i * 9, right: 60 - i * 20, failed: 0, spentUsd: 0.006, dropped: false })) };
  let races: Race[] = [];
  const base: RaceLook = { models: [...MODELS.map((id) => ({ id, usdPerInputToken: 1e-7, usdPerCall: 0, zeroDataRetention: "all" as const })), { id: "made-up-lab/keeps-it-3", usdPerInputToken: 1e-7, usdPerCall: 0, zeroDataRetention: "none" }], capUsd: 0.05, mostUsd: 5, repo: "public-org/history", taps: true, can: false, may: true, owner: true, others: [{ rule: "area", cases: 118, ranAt: "2026-12-09T22:00:00.000Z", models: [MODELS[0]] }], races };
  says["race"] = () => ({ ...base, races });
  let [seen, ran] = [() => {}, () => {}];
  const [toSee, toRun] = [new Promise<void>((r) => (seen = r)), new Promise<void>((r) => (ran = r))];
  posts["race"] = async (asked: { do: string }) => {
    if (asked.do === "plan") {
      await toSee;
      const plan: RacePlan = { cases: 91, calls: 182, estimateUsd: 0.081, capUsd: 0.05, read: "Read the newest 1,000 of 4,212 closed issues. GitHub lets someone who is not signed in to it search only so much in a minute. In about a minute, look again.", byOption: {}, models: MODELS.map((id) => ({ id, calls: 91, usd: 0.04 })), dropped: track.left, plan: "made-up", ...PLANS[rule] };
      return { body: plan };
    }
    if (asked.do !== "run") return { status: 409, body: { why: "The lines for this model changed since the race. Race it again. Nothing changed." } };
    races = [{ ...of, endedAt: null, progress: track, run: null }];
    await toRun;
    races = [{ ...of, endedAt: "2026-12-23T19:04:00.000Z", progress: { ...track, back: 240, ...(rule === "is-bug" ? { read: { bug: "yes", enhancement: "no", question: "no" } } : {}) }, run: FOUND[rule]! }];
    return { body: races[0]! };
  };
  await press(row(page, rule), "Race");
  const panel = row(page, rule).locator("[data-race-panel]");
  await panel.getByRole("combobox", { name: "Cases", exact: true }).selectOption("race:area");
  for (const id of MODELS) await panel.getByRole("checkbox", { name: new RegExp(id) }).check();
  await look(`a race of ${rule}, to pick`, pictured);
  await press(panel, "See the cost");
  await expect(panel.locator("[data-cost-wait]")).toBeVisible();
  await look(`a race of ${rule}, its cost read`);
  seen();
  await expect(panel.locator("[data-race-cost]")).toBeVisible();
  await panel.getByLabel(/^Spend no more than/).fill("0.02");
  await look(`a race of ${rule}, a cap too low`);
  await panel.getByLabel(/^Spend no more than/).fill("1");
  await panel.getByLabel(/Type yes to let it/).fill("no");
  await expect(panel.locator("[data-not-yes]")).toBeVisible();
  await look(`a race of ${rule}, its cost`, pictured);
  await panel.getByLabel(/Type yes to let it/).fill("yes");
  await press(panel, "Race");
  await expect(panel.locator("[data-race-status]")).toContainText("of 240 calls back.");
  await expect(panel.locator("[data-race-track]")).toHaveAttribute("data-lights-out", /./);
  await look(`a race of ${rule}, going`, pictured);
  ran();
  await expect(panel.locator("[data-race-status]")).toContainText("Finished:");
  await look(`a race of ${rule}, found`, pictured);
  if (rule === "type") return press(panel, "Close");
  await panel.getByRole("button", { name: "Sign these lines", exact: true }).first().click();
  const sign = panel.locator("[data-sign]");
  // One side left out, where there are two, so it says what that means.
  if (rule === "is-bug") await sign.locator('[data-sign-side="no"]').getByRole("checkbox").uncheck();
  await sign.getByRole("textbox").fill(rule);
  await press(sign, "Sign");
  await expect(sign).toContainText("changed since the race");
  await look(`a race of ${rule}, to sign`, pictured);
  await press(panel, "Close");
}

test("a race says each sentence whole where it fits a line, and leaves no word alone, from the pick to the signing: a Flag's", async ({ page }) => {
  test.setTimeout(180_000);
  const given = await answers(page, [kept("is-bug")]);
  await open(page, 1);
  const { wrong, look } = looker(page);
  await race(page, given, "is-bug", look, true);
  expect(wrong).toEqual([]);
});

test("and a Rate's, and a Sort's", async ({ page }) => {
  test.setTimeout(240_000);
  const given = await answers(page, [kept("type"), kept("urgency")]);
  await open(page, 2);
  const { wrong, look } = looker(page);
  await race(page, given, "urgency", look);
  await race(page, given, "type", look);
  expect(wrong).toEqual([]);
});

test("a race that may not be kept shows what it found and signs nothing; one with nothing to show says what it cost; one whose answer was lost is found", async ({ page }) => {
  test.setTimeout(180_000);
  const { says, posts } = await answers(page, [kept("is-bug")]);
  const asked: string[] = [];
  const day = "2026-12-23T19:00:00.000Z";
  const track = (back: number) => ({ calls: 120, back, spentUsd: 0.02, capUsd: 1, models: [{ id: MODELS[0]!, calls: 120, back, right: back - 9, failed: 2, spentUsd: 0.02, dropped: false }] });
  let [plans, races] = [0, [] as Race[]];
  const nextId = () => `made-up-${plans}`;
  const as = (more: Partial<Race>): Race => ({ id: nextId(), rule: "is-bug", by: owner, startedAt: day, endedAt: "2026-12-23T19:04:00.000Z", why: null, progress: track(120), run: null, ...more });
  const found = { ...FOUND["is-bug"]!, unbilled: 2, models: [FOUND["is-bug"]!.models[0]!] };
  let runs: () => { status?: number; body: object } = () => ({ body: {} });
  says["race"] = () => ({ models: MODELS.map((id) => ({ id, usdPerInputToken: 1e-7, usdPerCall: 0, zeroDataRetention: "all" })), capUsd: 1, mostUsd: 25, repo: "public-org/history", taps: false, can: true, may: true, owner: true, labeled: {}, others: [], races });
  posts["race"] = async ({ do: what }: { do: string }) => {
    asked.push(what);
    if (what === "run") return runs();
    plans++;
    return { body: { cases: 120, calls: 120, estimateUsd: 0.02, capUsd: 1, byOption: { yes: 70, no: 50 }, options: ["yes", "no"], form: "flag", models: [{ id: MODELS[0]!, calls: 120, usd: 0.02 }], dropped: [], plan: nextId() } };
  };
  await open(page, 1);
  const { wrong, look } = looker(page);
  await press(row(page, "is-bug"), "Race");
  const panel = row(page, "is-bug").locator("[data-race-panel]");
  const box = panel.getByRole("checkbox", { name: new RegExp(MODELS[0]!) });
  await panel.getByRole("combobox", { name: "At most", exact: true }).selectOption("300");
  await box.check();
  const race = async () => {
    await press(panel, "See the cost");
    await expect(panel.locator("[data-race-cost]")).toContainText("Nothing has been called yet.");
    await press(panel, "Race");
  };

  // The database was silent as it ended.
  runs = () => ({ body: { ...as({ run: found }), notKept: "This Lines could not reach its database. This race may not be kept. What it found is here until you close it. Its lines cannot be signed. Open it again in a minute to see." } });
  await race();
  await expect(panel.locator("[data-not-kept]")).toContainText("This race may not be kept.");
  // Its cars are still driving home, and leaving now would lose it.
  await expect(panel.locator("[data-race-status]")).toHaveText(/^Racing: \d+ of 120 calls back\.$/);
  await expect(panel).toContainText("for 2.3 cents or more.");
  await expect(panel.locator("[data-raced]")).toHaveCount(1);
  await expect(panel.getByRole("button", { name: "Sign these lines", exact: true })).toHaveCount(0);
  // Each on its own line on a phone. What it cost goes under the time, which never breaks.
  expect(await onTwoLines(page, panel.locator("[data-not-kept]"))).toEqual([]);
  for (const lines of await onTwoLines(page, panel.getByText(/^Raced /))) expect(lines).toMatch(/^Raced \w+ \d+, \d{4}, \d+:\d\d [AP]M, \/ for 2\.3 cents or more\.$/);
  await look("a race that may not be kept", true);

  // One that was cut off: why, what it spent as far as that is known, and what was picked is picked still.
  await press(panel, "Race again");
  await panel.getByRole("combobox", { name: "At most", exact: true }).selectOption("300");
  await box.check();
  runs = () => ({ body: as({ why: "It was cut off.", progress: track(70) }) });
  await race();
  await expect(panel).toContainText("It was cut off. What it found is not kept. It spent 2 cents or more. Racing again costs again.");
  await expect(panel.locator("[data-race-cost]")).toHaveCount(0);
  await expect(box).toBeChecked();
  await expect(panel.getByRole("combobox", { name: "At most", exact: true })).toHaveValue("300");
  await look("a race with nothing to show", true);

  // Its answer was lost, and it is not there: the cost stands, and no words say that nothing was called.
  runs = () => ({ status: 500, body: {} });
  await race();
  await expect(panel.getByRole("button", { name: "Race", exact: true })).toBeVisible();
  await expect(panel.locator("[data-race-cost]")).toHaveText(/ 120 calls, for about 2 cents\.$/);
  await look("a race whose answer was lost");
  // Pressed again for the same cost, it is there by then: found by its plan's own id, though the answer is lost once more.
  runs = () => ((races = [as({ run: found })]), { status: 500, body: {} });
  await press(panel, "Race");
  await expect(panel.locator("[data-raced]")).toHaveCount(1);
  await expect(panel.locator("[data-not-kept]")).toHaveCount(0);
  await expect(panel.getByRole("button", { name: "Sign these lines", exact: true })).toHaveCount(1);
  // One still going when its answer was lost is watched to its end.
  await press(panel, "Race again");
  await box.check();
  runs = () => ((races = [as({ endedAt: null, progress: track(40) })]), { status: 500, body: {} });
  await race();
  await expect(panel.locator("[data-race-status]")).toContainText("Racing: 40 of 120 calls back.");
  races = [as({ why: "It was cut off.", progress: track(40) }), as({ id: "older", run: found })];
  await expect(panel).toContainText("It was cut off. What it found is not kept.");
  expect(asked.filter((a) => a === "run")).toHaveLength(5);
  expect(wrong).toEqual([]);
});

test("a draft sent again since the page read it says so, whole, on its row, and so does one that is still here after no answer", async ({ page }) => {
  test.setTimeout(90_000);
  const { says, posts } = await answers(page, [kept("type")]);
  const rule = (question: string) => ({ id: "stale", question, options: [{ id: "stale", sentence: "Nothing new in a year." }, { id: "not-stale", sentence: "Something new." }] });
  const draft = { id: "0b7e1c52-94d3-4f0a-8c61-5d2f7a90e3b4", by: "bo", labels: { project: "eve", workflow: "new-issues", type: "mark", tags: [] } };
  let drafts = [{ ...draft, rule: rule("Is it stale?"), sentAt: "2026-12-24T09:00:00.000Z" }];
  says["drafts"] = () => ({ drafts });
  const meets = {
    "a draft sent again": () => ((drafts = [{ ...draft, rule: rule("Has it had nothing new in a year?"), sentAt: "2026-12-24T09:05:00.000Z" }]), { body: { id: draft.id, taken: false, newer: true } }),
    "a draft still here": () => ({ status: 503, body: { why: "Made up: no database." } }),
  };
  await open(page, 2);
  const { wrong, look } = looker(page);
  for (const [what, meet] of Object.entries(meets)) {
    posts["drafts"] = meet;
    await press(row(page, "stale"), "Keep writing");
    await expect(row(page, "stale")).toContainText(what === "a draft still here" ? "The draft is still here, so try again." : "Read it as it is now, and press again.");
    await expect(row(page, "stale")).toContainText("Has it had nothing new in a year?");
    // Its words, each sentence on its own line on a phone, as far under the buttons as one line of them is under another.
    const told = row(page, "stale").locator("[data-told]");
    expect(await onTwoLines(page, told)).toEqual([]);
    for (const width of [390, 1280]) {
      await at(page, width, "comfortable");
      const [buttons, box] = [await row(page, "stale").locator("[data-row-buttons]").boundingBox(), await told.boundingBox()];
      expect(Math.round(box!.y - buttons!.y - buttons!.height), `${what}, how far the box is under the buttons at ${width}`).toBe(8);
    }
    await look(what, true);
  }
  expect(wrong).toEqual([]);
});

/** An owner who is made up, by a Lines account, as one who came by the setup page is. */
const ANA = "lines:madeUp1 Ana";
/** A Flag with a line signed on each side a moment ago by that owner, through Lines' own code. It is in these answers alone. */
async function signedToday(id: string) {
  const at = new Date().toISOString();
  const rule = { ...parseRule(JSON.parse(kept(id)[1])), acceptedBy: ANA, acceptedAt: at };
  const words = await wordsFingerprint(rule);
  const files = { ...(await filesOf([[id, JSON.stringify(rule), kept(id)[2]]])), "config/owner.json": JSON.stringify({ about: "Made up.", github: null, lines: ANA }) };
  const lines = (["yes", "no"] as const).map((answer) => ({
    rule: id, answer, model: MODELS[0], call: 0.7, file: 0.9, zeroDataRetention: true,
    evidence: { model: MODELS[0], questionFingerprint: words, cases: 200, rightRate: 0.95, aboveCall: { cases: 180, right: 175 }, aboveFile: { cases: 150, right: 148 }, askedWith: [], askedAs: "boolean" as const, report: "made up", measuredAt: at },
  }));
  const got = await giveYes(files, { kind: "sign", rule: id, lines }, { by: ANA, at, typed: id });
  if (!got.ok) throw new Error(got.why);
  return { ...files, ...(got.files as Record<string, string>) };
}

test("so do a race that waits for an update of Lines, and a signature that ends a side signed today", async ({ page }) => {
  test.setTimeout(120_000);
  const given = await answers(page, [kept("is-bug")]);
  Object.assign(given.files, await signedToday("is-bug"));
  const [who, read] = [given.says["who"]!() as object, given.says["rules"]!];
  given.says["who"] = () => ({ ...who, handle: ANA, name: "Ana", github: null, by: { way: "email", as: "ana@example.com" } });
  // The running Lines does not have the rule's last change yet, until the race has been seen to wait for it.
  let behind = ["is-bug"];
  given.says["rules"] = () => ({ ...read(), behind });
  given.says["running"] = () => ({ behind });
  await open(page, 1);
  await expect(page.locator("[data-glance-folded]")).toContainText("1 rule signed");
  const panel = row(page, "is-bug").locator("[data-race-panel]");
  const { wrong, look } = looker(page);
  await race(page, given, "is-bug", async (what) => {
    if (what.endsWith("its cost")) {
      await expect(panel.locator("[data-race-waits]")).toContainText("Lines is updating with a change to is-bug.");
      await look("a race that waits", true);
      behind = [];
    }
    if (what.endsWith("to sign")) {
      await expect(panel.locator('[data-left-out="no"]')).toHaveText("This signature leaves the no side out, so when it would say no, it says a person decides. It is signed today, and this signature ends that.");
      await look("a side signed today", true);
    }
  });
  expect(wrong).toEqual([]);
});

test("the case labels say each sentence whole where it fits a line, and leave no word alone", async ({ page }) => {
  test.setTimeout(120_000);
  const { says } = await answers(page, [kept("is-bug"), kept("type")]);
  const of = (id: string): LabelLook => {
    const rule = JSON.parse(kept(id)[1]) as { question: string; options: LabelLook["options"]; wayOut: string | null };
    return { rule: id, ...(id === "is-bug" ? { form: "flag" as const } : {}), question: rule.question, options: rule.options, wayOut: rule.wayOut, repo: "public-org/history", labeled: 31, byOption: Object.fromEntries(rule.options.map((o, i) => [o.id, 11 - i])), next: [{ id: "public-org/history#41", title: "A made-up issue", body: "Words." }] };
  };
  const { wrong, look } = looker(page);
  await open(page, 2);
  for (const id of ["is-bug", "type"]) {
    says["labels"] = () => of(id);
    await press(row(page, id), "Label cases");
    const panel = row(page, id).locator("[data-label-panel]");
    await expect(panel.locator("[data-label-count]")).toBeVisible();
    await look(`the labels of ${id}`, true);
    says["labels"] = () => ({ ...of(id), next: [] });
    await press(panel, "Skip");
    await press(panel, "Look again");
    await expect(panel).toContainText("Every closed issue there has a label of this rule.");
    await look(`the labels of ${id}, all given`);
    await press(panel, "Close");
  }
  expect(wrong).toEqual([]);
});

test("the lap of a Convert says each sentence whole where it fits a line, and leaves no word alone: stopped, waiting for a merge, building, and live", async ({ page }) => {
  test.setTimeout(180_000);
  const url = `https://github.com/${owner}/lines`;
  const { wrong, look } = looker(page);
  const words = page.locator("[data-lap-words]");
  // Stopped: nothing is written that is not said.
  const draft = asDraft(kept("is-bug"));
  const first = await answers(page, [draft]);
  await open(page, 1);
  first.posts["rules"] = () => ({ status: 409, body: { why: `type's pull request is still open, and a second one would clash with it. Merge that one first, or close it: ${url}/pull/1. Nothing changed.` } });
  await press(row(page, "is-bug"), "Convert");
  await expect(words).toContainText("Stopped in sector");
  await look("a lap stopped", true);
  // By pull request: it waits for a person.
  const second = await answers(page, [draft]);
  await open(page, 1);
  second.posts["rules"] = () => ({ body: { at: "made-up-commit", url: `${url}/pull/1`, via: "pr" } });
  await press(row(page, "is-bug"), "Convert");
  await expect(words).toContainText("Waits for your merge.");
  await look("a lap waiting", true);
  // By a commit: Vercel builds it, and then it is live.
  const third = await answers(page, [draft]);
  await open(page, 1);
  third.posts["rules"] = async () => {
    Object.assign(third.files, await filesOf([kept("is-bug")]));
    return { body: { at: "made-up-commit", url: `${url}/commit/made-up`, via: "commit" } };
  };
  await press(row(page, "is-bug"), "Convert");
  await expect(words).toContainText("The rule is in Rules, and Vercel is building it.");
  await look("a lap building", true);
  third.says["who"] = () => ({ ...(first.says["who"]!() as object), running: "made-up-commit" });
  await expect(words).toContainText("Live.", { timeout: 15_000 });
  await look("a lap over", true);
  expect(wrong).toEqual([]);
});
