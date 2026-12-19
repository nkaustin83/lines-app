// A Flag and a Rate on the web, from Convert to a signed line, over the server's own code with a made-up GitHub, database and model: the
// cases another rule was raced on, the report, the sign screen, and what Rules says while Lines updates. Nate's order of Dec 18, Phase H,
// items 8, 13 and 14, and the orchestrator's dec18-h-updating. No model is called, and nothing leaves this machine.
import { existsSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { createServer, type Server } from "node:http";
import { tmpdir } from "node:os";
import { extname, join, normalize } from "node:path";

import { PGlite } from "@electric-sql/pglite";
import { buildHolds, convert, giveYes, readRuleset, type RuleState, saveDraft } from "@eve-lines/rules";
import { githubRepo } from "@eve-lines/rules/github";
import { expect, type Locator, type Page, test } from "@playwright/test";

import { type StandIn, standInGitHub } from "../../../packages/rules/test/stand-in-github.ts";
import { hostedRoutes } from "../server/hosted.ts";
import { poolOver, TOKEN } from "../server/made-up-auth.mjs";
import type { PeoplePool } from "../server/people.ts";
import type { Auth } from "../server/sign-in.ts";
import { yesesFor } from "../src/ruleset/made-up-folder.ts";
import { withPulls, type WithPulls } from "../test/stand-in-pulls.ts";
import { build } from "./build.ts";
import { looksAt } from "./looks-at.ts";

const ROOT = new URL("../../../", import.meta.url);
const text = (path: string) => readFileSync(new URL(path, ROOT), "utf8");
const { github: owner } = JSON.parse(text("config/owner.json")) as { github: string };
const race = (await import(new URL("packages/race/src/index.ts", ROOT).href)) as Record<string, (...a: any[]) => any>;
test.describe.configure({ mode: "serial" });

const MODEL = "made-up/careful-1";
const REPO = "public-org/history";
/** As many as type was measured on, Dec 9: the race Nate sits in front of. */
const N = 750;
const KINDS = ["bug", "enhancement", "registry-request"];
const LEVELS = ["p2", "p1", "p0"];
/** The same number for the same issue, from 0 to 1, so every picture is the same. */
const luck = (n: number, of: number) => ((Math.sin(n * 12.9898 + of * 78.233) * 43758.5453) % 1 + 1) % 1;
/** Each closed issue carries type's label and priority's. Some seem what they are not, so a model is not always right. */
const ISSUES = Array.from({ length: N }, (_, i) => {
  const kind = i % 5 < 2 ? "bug" : i % 5 < 4 ? "enhancement" : "registry-request";
  const level = i % 4 < 2 ? "p2" : i % 4 < 3 ? "p1" : "p0";
  const seems = luck(i, 1) < 0.06 ? KINDS[(KINDS.indexOf(kind) + 1) % 3]! : kind;
  const looks = luck(i, 2) < 0.12 ? LEVELS[(LEVELS.indexOf(level) + (luck(i, 3) < 0.6 ? 1 : 2)) % 3]! : level;
  return { number: i + 1, title: `[${seems}] [${looks}] made up, ${i + 1}`, body: "Made up.", labels: [kind, level] };
});
const caseOf = (i: (typeof ISSUES)[number]) => ({ id: `${REPO}#${i.number}`, title: i.title, body: i.body, labels: i.labels });

/** A made-up model: it reads what the title seems. Where that is wrong it is mostly less sure, as a real one is, and now and then as sure. */
const answers = async (_: unknown, job: { form?: string; list?: readonly { id: string }[]; options: Record<string, string> }, state: { title: string }) => {
  await held;
  const list = job.form === "flag" ? ["yes", "no"] : (job.list?.map((o) => o.id) ?? Object.keys(job.options));
  const seems = state.title.match(/^\[([a-z-]+)\] \[(p\d)\]/)!;
  const pick = job.form === "flag" ? (seems[1] === "bug" ? "yes" : "no") : list.includes(seems[2]!) ? seems[2]! : seems[1]!;
  const n = Number(/(\d+)$/.exec(state.title)![1]);
  const { labels } = ISSUES[n - 1]!;
  const right = job.form === "flag" ? (pick === "yes") === labels.includes("bug") : labels.includes(pick);
  const p = luck(n, 4) < (right ? 0.08 : 0.8) ? 0.5 + luck(n, 5) * 0.25 : 0.8 + luck(n, 6) * 0.19;
  return { reading: { pick, probability: Number(p.toFixed(2)), confidence: null, ranked: list, probabilities: { [pick]: p }, modelId: MODEL, ...(job.form === "rate" ? { place: list.indexOf(pick) } : {}) }, costUsd: 0.00007, inputTokens: 1, outputTokens: 1, ms: 1, error: null };
};
let [dir, address] = ["", ""];
let server: Server;
let db: PGlite;
let gitHub: StandIn;
let signedInAs = owner;
/** What the running build was made with, where this Lines knows. The next deploy makes it again from the repo. */
let running: { ruleFiles: unknown[]; briefRules: string[]; briefLines: { lines: unknown[] } } | null = null;
let gone: number[] = [];
/** How a yes goes into the repo, and its pull requests where it goes by one. */
let via: "commit" | "pr" = "commit";
let pulls: WithPulls;
/** Held, so a race stays on the page for as long as a check looks at it. */
let held: Promise<void> | null = null;
const deploy = async () => {
  const on = (await readRuleset(gitHub.files())).rules.filter((r: RuleState) => r.state !== "draft" && !r.off);
  running = { ruleFiles: on.map((r) => r.rule), briefRules: on.filter((r) => r.inBrief).map((r) => r.id), briefLines: { lines: on.flatMap((r) => r.lines) } };
};

test.beforeAll(async () => {
  test.setTimeout(180_000);
  dir = mkdtempSync(join(tmpdir(), "lines-types-"));
  build(`pnpm exec vite build --mode admin --outDir "${dir}" --emptyOutDir`);
  db = new PGlite();
  await db.exec(text("apps/workbench/server/tables.sql"));
  const auth: Auth = { handler: async () => new Response(null), api: { getSession: async () => ({ session: { id: "s" }, user: { login: signedInAs, githubId: "7" } }), listUserAccounts: async () => [{ id: "a", providerId: "github" }], getAccessToken: async () => ({ accessToken: TOKEN }) } };
  const kit = () => ({
    ...race,
    listModels: async () => [{ id: "made-up/another-1", usdPerInputToken: 2.5e-7, usdPerCall: 0, zeroDataRetention: "all", noTraining: "all" }, { id: MODEL, usdPerInputToken: 2.5e-7, usdPerCall: 0, zeroDataRetention: "all", noTraining: "all" }],
    closedIssues: async () => ({ kind: "lines-cases", from: "public", about: "", cases: ISSUES.map(caseOf) }),
    issuesByNumber: async (ids: string[]) => ({ from: "public", words: new Map(ids.flatMap((id) => {
      const i = ISSUES[Number(id.split("#")[1]) - 1]!;
      return gone.includes(i.number) ? [] : [[id, { title: i.title, body: i.body }]];
    })) }),
    readRuleset,
    pool: () => poolOver(db),
    ask: answers,
    ...(running ? { running: () => running } : {}),
  });
  const rules = { giveYes, convert, saveDraft, buildHolds, githubRepo: (at: Parameters<typeof githubRepo>[0]) => githubRepo({ ...at, send: pulls.send }) };
  const TYPES: Record<string, string> = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".woff2": "font/woff2", ".ico": "image/x-icon" };
  server = createServer(async (req, res) => {
    const url = new URL(req.url ?? "/", address);
    if (url.pathname.startsWith("/eve/")) {
      const env = { BETTER_AUTH_URL: address, LINES_ADMINS: `${owner},made-up-admin`, LINES_RULES_REPO: `${owner}/lines`, LINES_RULES_BRANCH: "main", LINES_RULES_VIA: via, LINES_CASES_REPO: REPO };
      // Made again for each ask, as a new deploy is a new server.
      const route = hostedRoutes(rules as never, { env, auth: () => auth, send: pulls.send, pool: () => poolOver(db) as PeoplePool, race: kit() as never }).find((r) => r.path === url.pathname && r.method === req.method);
      if (!route) return void res.writeHead(404, { "content-type": "application/json" }).end("{}");
      const body: Buffer[] = [];
      for await (const c of req) body.push(c as Buffer);
      const got = await route.handler(new Request(url, { method: req.method ?? "GET", headers: Object.entries(req.headers).flatMap(([k, v]): [string, string][] => (typeof v === "string" ? [[k, v]] : [])), ...(body.length ? { body: Buffer.concat(body) } : {}) }));
      return void res.writeHead(got.status, Object.fromEntries(got.headers)).end(Buffer.from(await got.arrayBuffer()));
    }
    const file = join(dir, normalize(decodeURIComponent(url.pathname)).replace(/^[\\/]+/, ""));
    if (!file.startsWith(dir) || !existsSync(file)) return void res.writeHead(404).end();
    res.writeHead(200, { "content-type": TYPES[extname(file)] ?? "application/octet-stream" }).end(readFileSync(file));
  });
  await new Promise<void>((up) => server.listen(0, "127.0.0.1", up));
  const at = server.address();
  address = `http://localhost:${typeof at === "object" && at ? at.port : 0}`;
});
test.afterAll(async () => {
  server?.close();
  await db?.close();
  if (dir) rmSync(dir, { recursive: true, force: true });
});

/** A press, as the page makes it, for what a check needs to be there already. */
const press = async (path: string, body: object) => {
  const res = await fetch(`${address}/eve/v1/lines/${path}`, { method: "POST", headers: { "content-type": "application/json", origin: address, "sec-fetch-site": "same-origin" }, body: JSON.stringify(body) });
  const got = (await res.json()) as any;
  expect(res.status, got.why).toBe(200);
  return got;
};
/** A race of a rule that is there already, with its rows, as the ones of Dec 9 are: put in the database, since none was run here. */
const racedBefore = async (rule: string, cases = ISSUES) => {
  const set = await readRuleset(gitHub.files());
  const state = set.rules.find((r) => r.id === rule)!;
  const planned = race["planRace"]!({ rule: state.rule, cases: race["casesFor"]!({ cases: cases.map(caseOf) }, state.rule, null), from: "public", models: [{ id: MODEL, usdPerInputToken: 2.5e-7, usdPerCall: 0, zeroDataRetention: "all", noTraining: "all" }] });
  const { run } = await race["runRace"]!(planned.plan, { capUsd: 1, ask: answers, report: "made up", now: () => new Date("2026-12-09T22:00:00.000Z") });
  await db.query("insert into lines_races (id, rule, by, cap_usd, started_at, ended_at, run) values ($1, $2, $3, 1, $4, $4, $5)", [crypto.randomUUID(), rule, owner, "2026-12-09T22:00:00Z", JSON.stringify({ ...run, models: run.models.map((m: object) => ({ ...m, line: null, why: "It was raced on a laptop." })) })]);
};
/** Says yes to the cost, which is past this Lines' own cap of 5 cents, as a person types it. */
const yes = async (panel: Locator) => {
  await expect(panel).toContainText("own cap of 5 cents. Type yes to let it.");
  await panel.getByLabel(/Type yes to let it/).fill("yes");
};

test.beforeEach(async () => {
  signedInAs = owner;
  running = null;
  [gone, via, held] = [[], "commit", null];
  await db.query("delete from lines_races");
  const files: Record<string, string> = { "config/owner.json": text("config/owner.json") };
  for (const f of ["lists", "brief", "order"]) files[`rules/${f}.json`] = text(`rules/${f}.json`);
  for (const id of ["type", "priority", "has-proof"]) for (const f of ["rule.json", "labels.json"]) files[`rules/${id}/${f}`] = text(`rules/${id}/${f}`);
  // The two proofs' rules, as drafts, whatever they are in the repo by now.
  for (const id of ["is-bug", "urgency"]) {
    files[`rules/${id}/rule.json`] = JSON.stringify({ ...JSON.parse(text(`rules/${id}/rule.json`)), acceptedBy: null, acceptedAt: null });
    files[`rules/${id}/labels.json`] = text(`rules/${id}/labels.json`);
  }
  files["rules/is-bug/cases.json"] = text("rules/is-bug/cases.json");
  Object.assign(files, await yesesFor(...["type", "priority", "has-proof"].map((id) => files[`rules/${id}/rule.json`]!)));
  gitHub = standInGitHub(files, { token: TOKEN, owner, repo: "lines" });
  pulls = withPulls(gitHub, { token: TOKEN, owner, repo: "lines" });
});

const row = (page: Page, id: string) => page.locator(`[data-rule-row="${id}"]`);
const button = (of: Page | Locator, name: string | RegExp) => of.getByRole("button", { name, exact: true });
const live = (page: Page, id: string) => row(page, id).locator("[data-rule-live]");
const inRules = async (page: Page) => {
  await page.goto(`${address}/admin.html?layout=canvas`);
  await expect(page.locator("[data-rules-bar]")).toBeVisible();
  await expect(page.locator("[data-ruleset]:not([data-reading])")).toBeVisible();
};
/** From a rule's row to what a race on another rule's cases would cost. */
const costOn = async (page: Page, id: string, of: string, n: number, shoot?: string) => {
  await button(row(page, id), "Race").click();
  const panel = row(page, id).locator("[data-race-panel]");
  await panel.getByRole("combobox", { name: "Cases", exact: true }).selectOption({ label: `The ${n} cases ${of} was measured on` });
  await expect(panel.getByRole("combobox", { name: "At most", exact: true })).toHaveCount(0);
  // The one that rule was measured on comes first and says so, and is not ticked for anyone.
  await expect(panel.locator("fieldset label").first()).toContainText(`${of} was measured on this one, so the two can be set side by side`);
  await expect(panel.locator("fieldset label").first()).toContainText(MODEL);
  await expect(panel.getByRole("checkbox", { checked: true })).toHaveCount(0);
  if (shoot) await looksAt(page, shoot, panel);
  await panel.getByRole("checkbox", { name: new RegExp(MODEL) }).check();
  await button(panel, "See the cost").click();
  await expect(panel.locator("[data-race-cost]")).toBeVisible();
  return panel;
};

test("a Flag, in one sitting: accepted, raced on type's cases once Lines holds it, read side by side, and signed on one side or both", async ({ page }) => {
  test.setTimeout(120_000);
  await racedBefore("type");
  await deploy();
  gone = [750, 749];
  await inRules(page);
  await expect(row(page, "is-bug").locator("[data-rule-type]")).toHaveText("Flag");
  // What Convert accepts is all on the row: the question, and each answer's sentence. The press is still one.
  await expect(row(page, "is-bug").locator("[data-row-answers] > div")).toHaveText([/^yes: Something is broken/, /^no: Nothing is broken/]);
  await looksAt(page, "5-draft-row", row(page, "is-bug"));
  await button(row(page, "is-bug"), "Convert").click();
  await expect(live(page, "is-bug")).toHaveText("Lines is updating with this change. You can keep working.");
  // What it did is said on that row, in view, and not above the list.
  await expect(row(page, "is-bug").locator("[data-said]")).toContainText("is-bug is in Rules, accepted, and saved in");
  await expect(row(page, "is-bug").locator("[data-said]")).toBeInViewport();
  await expect(page.locator("[data-said]")).toHaveCount(1);
  await looksAt(page, "6-updating", row(page, "is-bug"));

  // The cost never waits. The race does, and says why.
  const panel = await costOn(page, "is-bug", "type", N, "7-cases-box");
  await expect(panel.locator("[data-race-cost]")).toContainText(`${N - 2} cases, one model: ${N - 2} calls`);
  await expect(panel.locator("[data-left-out-cases]")).toHaveText("2 cases of that race are left out: the issue is gone, moved, or could not be read.");
  await expect(panel).toContainText("yes 300, no 448");
  await expect(panel.locator("[data-race-waits]")).toContainText("Lines is updating with a change to is-bug.");
  await panel.getByLabel(/Type yes to let it/).fill("yep");
  await expect(panel.locator("[data-not-yes]")).toHaveText("That box does not say yes, so Race stays shut.");
  await looksAt(page, "8a-not-a-yes", panel);
  await panel.getByLabel(/Type yes to let it/).fill(" YES ");
  await expect(panel.locator("[data-not-yes]")).toHaveCount(0);
  await expect(button(panel, "Race")).toBeDisabled();
  await looksAt(page, "8-cost-and-held-start", panel);
  await deploy();
  await expect(live(page, "is-bug")).toHaveText("is-bug is live. Your coding agent can ask it once you sign its lines.", { timeout: 15_000 });
  await expect(panel.locator("[data-race-waits]")).toHaveCount(0);
  await looksAt(page, "9-cost-ready", panel);
  await button(panel, "Race").click();

  const found = panel.locator(`[data-raced="${MODEL}"]`);
  await expect(found).toBeVisible({ timeout: 30_000 });
  for (const s of ["yes", "no"]) await expect(found.locator(`[data-side="${s}"]`)).toContainText(new RegExp(`^When it said ${s}Right on \\d+ of \\d+ cases, 9\\d%\\. Surely \\d\\d% or more\\.On ${s}: (below|from)`));
  await expect(found.locator("[data-let-past]")).toContainText(/a sure no would have let \d+ real yeses? past\./);
  await expect(panel.locator('[data-beside="type"]')).toContainText("is-bug beside type, on the same cases");
  await expect(panel.locator("[data-read-as]")).toHaveText("type's answers are read as yes or no here: bug is yes, the rest are no.");
  await expect(panel.locator('[data-beside="type"]')).toContainText("The right answers are the ones type's race recorded on");
  await looksAt(page, "10-flag-report", panel);

  // Which issues, for the owner alone, each a link to GitHub.
  const n = Number(await found.locator("[data-let-past]").getAttribute("data-let-past"));
  expect(n).toBeGreaterThan(0);
  await button(found, "Show me which").click();
  await expect(found.locator("[data-missed] a")).toHaveCount(n);
  await expect(found.locator("[data-missed] a").first()).toHaveAttribute("href", /^https:\/\/github\.com\/public-org\/history\/issues\/\d+$/);

  // Both sides, ticked, each with what it rests on. One left out is said, and one typing signs.
  await button(found, "Sign these lines").click();
  const sign = found.locator("[data-sign]");
  for (const s of ["yes", "no"]) {
    await expect(sign.locator(`[data-sign-side="${s}"]`).getByRole("checkbox")).toBeChecked();
    await expect(sign.locator(`[data-sign-side="${s}"]`)).toContainText(/At 0\.\d+ or above: \d+ right of \d+ cases\./);
  }
  await looksAt(page, "11-flag-sign-both", found);
  await sign.locator('[data-sign-side="no"]').getByRole("checkbox").uncheck();
  await expect(sign.locator('[data-left-out="no"]')).toHaveText("The no side is not signed, so when it would say no, it says a person decides.");
  await looksAt(page, "12-flag-sign-one", found);
  await expect(button(sign, "Sign")).toBeDisabled();
  await sign.getByRole("textbox").fill("is-bug");
  await button(sign, "Sign").click();
  await expect(page.getByRole("status").filter({ hasText: "is-bug's lines are signed" })).toBeVisible();
  await expect(row(page, "is-bug")).toContainText("Signed");
  await expect(row(page, "is-bug").locator("[data-one-sided]")).toHaveText("Only its yes side is signed, so when it would say no, it says a person decides.");
  await expect(live(page, "is-bug")).toContainText("Lines is updating");
  await deploy();
  await expect(live(page, "is-bug")).toHaveText("is-bug is live. Your coding agent can ask it now.", { timeout: 15_000 });
  await looksAt(page, "13-live", row(page, "is-bug"));
  const lines = () => JSON.parse(gitHub.files()["rules/is-bug/lines.json"]!).lines.map((l: { answer: string }) => l.answer);
  expect(lines()).toEqual(["yes"]);

  // Signed again from the same race, with both.
  await button(row(page, "is-bug"), "Race").click();
  await button(found, "Sign these lines").click();
  await sign.getByRole("textbox").fill("is-bug");
  await button(sign, "Sign").click();
  await expect(row(page, "is-bug").locator("[data-one-sided]")).toHaveCount(0);
  expect(lines()).toEqual(["yes", "no"]);
});

test("a Rate: raced on priority's cases, only the exact level right, its misses by how far and which way, and signed as a Sort is", async ({ page }) => {
  test.setTimeout(90_000);
  await racedBefore("priority");
  await inRules(page);
  await expect(row(page, "urgency").locator("[data-rule-type]")).toHaveText("Rate");
  await button(row(page, "urgency"), "Convert").click();
  await expect(row(page, "urgency")).toContainText("Accepted");
  // Where a server cannot say what it runs, nothing is said and nothing waits.
  await expect(live(page, "urgency")).toHaveCount(0);
  const panel = await costOn(page, "urgency", "priority", N);
  await expect(panel).toContainText("p2 376, p1 187, p0 187, lowest first");
  await yes(panel);
  await button(panel, "Race").click();
  const found = panel.locator(`[data-raced="${MODEL}"]`);
  await expect(found).toBeVisible({ timeout: 30_000 });
  const misses = found.locator("[data-misses]");
  await expect(misses).toContainText("Only the exact level counts as right. It was off on");
  await expect(misses.locator("dt")).toHaveText(["Two or more levels too low", "One level too low", "One level too high", "Two or more levels too high"]);
  await expect(panel.locator('[data-beside="priority"]')).toContainText("urgency beside priority, on the same cases");
  await expect(panel.locator("[data-read-as]")).toHaveCount(0);
  await expect(found.locator("[data-never-sure]")).toHaveText("It is never sure of p0, at any score. At most, it answers p0 as likely.");
  await looksAt(page, "15-rate-report", panel);
  await expect(found.locator("[data-side]")).toHaveCount(0);
  // Its lines read as what they do for a rule that is only asked: it files nothing, and asks no one.
  await expect(found).toContainText(/Below 0\.\d+, it says a person decides\. From 0\.\d+ up, it answers, as likely\./);
  await button(found, "Sign these lines").click();
  await found.locator("[data-sign]").getByRole("textbox").fill("urgency");
  await looksAt(page, "16-rate-sign", found);
  await button(found.locator("[data-sign]"), "Sign").click();
  await expect(row(page, "urgency")).toContainText("Signed");
});

test("a Flag with too few cases on one side proposes no line there, says about how many more it needs, and only the other can be signed", async ({ page }) => {
  // Twenty bugs among four hundred: enough noes, and too few yeses.
  let bugs = 0;
  await racedBefore("type", ISSUES.filter((i) => !i.labels.includes("bug") || bugs++ < 20).slice(0, 400));
  await inRules(page);
  await button(row(page, "is-bug"), "Convert").click();
  await expect(row(page, "is-bug")).toContainText("Accepted");
  await button(row(page, "is-bug"), "Race").click();
  const panel = row(page, "is-bug").locator("[data-race-panel]");
  await panel.getByRole("combobox", { name: "Cases", exact: true }).selectOption("race:type");
  await panel.getByRole("checkbox", { name: new RegExp(MODEL) }).check();
  await button(panel, "See the cost").click();
  await expect(panel).toContainText("Few of them are yes. A line on either side needs about 35 cases answered that way, so this race may find none there.");
  await yes(panel);
  await button(panel, "Race").click();
  const found = panel.locator(`[data-raced="${MODEL}"]`);
  await expect(found.locator('[data-side="yes"]')).toContainText(/A line needs about \d+ more cases it answers yes|not right often enough/, { timeout: 30_000 });
  await expect(found.locator('[data-side="no"]')).toContainText(/On no: (below|from) 0\.\d+/);
  await looksAt(page, "14-flag-report-one-side-few", panel);
  await button(found, "Sign these lines").click();
  await expect(found.locator('[data-sign-side="yes"]').getByRole("checkbox")).toBeDisabled();
  await expect(found.locator('[data-sign-side="no"]').getByRole("checkbox")).toBeChecked();
  await expect(found.locator('[data-left-out="yes"]')).toHaveText("The yes side is not signed, so when it would say yes, it says a person decides.");
});

test("a race waits three minutes at most, then opens by itself, though the update never comes", async ({ page }) => {
  await racedBefore("type");
  await deploy();
  await page.clock.install();
  await inRules(page);
  await button(row(page, "is-bug"), "Convert").click();
  const panel = await costOn(page, "is-bug", "type", N);
  await yes(panel);
  await expect(button(panel, "Race")).toBeDisabled();
  await page.clock.fastForward("02:30");
  await expect(button(panel, "Race")).toBeDisabled();
  await page.clock.fastForward("00:40");
  await expect(button(panel, "Race")).toBeEnabled();
  await expect(panel.locator("[data-race-waits]")).toHaveCount(0);
});

test("an admin who is not the owner reads the report and its count, and is never shown which issues, nor where a rule runs to change", async ({ page }) => {
  await racedBefore("type");
  await press("rules", { do: "convert", rule: JSON.parse(gitHub.files()["rules/is-bug/rule.json"]!), labels: JSON.parse(gitHub.files()["rules/is-bug/labels.json"]!) });
  const want = { rule: "is-bug", models: [MODEL], from: "race", of: "type" };
  const plan = await press("race", { do: "plan", ...want });
  await press("race", { do: "run", ...want, estimateUsd: plan.estimateUsd, capUsd: 0.15, typed: "yes", plan: plan.plan });
  signedInAs = "made-up-admin";
  const asked: string[] = [];
  page.on("request", (r) => void (r.url().includes("/missed") && asked.push(r.url())));
  await inRules(page);
  await button(row(page, "is-bug"), "Race").click();
  const found = row(page, "is-bug").locator(`[data-raced="${MODEL}"]`);
  await expect(found.locator("[data-let-past]")).toContainText(/a sure no would have let \d+ real yeses? past\./);
  await expect(button(found, "Show me which")).toHaveCount(0);
  await expect(button(row(page, "type"), "Where it runs")).toHaveCount(0);
  expect(await page.locator("body").textContent()).not.toContain(`${REPO}#`);
  expect(asked).toEqual([]);
});

test("a race waits for another rule's change too, and says whose; and beside Convert a race that goes is named, since an update could cut it off", async ({ page }) => {
  test.setTimeout(90_000);
  await racedBefore("type");
  await press("rules", { do: "convert", rule: JSON.parse(gitHub.files()["rules/is-bug/rule.json"]!), labels: JSON.parse(gitHub.files()["rules/is-bug/labels.json"]!) });
  await deploy();
  await inRules(page);
  const panel = await costOn(page, "is-bug", "type", N);
  await yes(panel);
  await expect(button(panel, "Race")).toBeEnabled();
  let go = () => {};
  held = new Promise((r) => void (go = r));
  await button(panel, "Race").click();
  await expect(row(page, "urgency").locator('[data-race-goes="is-bug"]')).toHaveText("A race of is-bug is going. Convert starts an update of Lines, which could cut it off. Wait for it to end first.");
  await looksAt(page, "17-race-goes-beside-convert", row(page, "urgency"));
  go();
  await expect(panel.locator(`[data-raced="${MODEL}"]`)).toBeVisible({ timeout: 30_000 });
  await expect(page.locator("[data-race-goes]")).toHaveCount(0);

  // The second rule is accepted, and the first one's next race waits for that update, by name.
  await button(row(page, "urgency"), "Convert").click();
  await expect(live(page, "urgency")).toContainText("Lines is updating");
  await button(panel, "Race again").click();
  await panel.getByRole("combobox", { name: "Cases", exact: true }).selectOption("race:type");
  await panel.getByRole("checkbox", { name: new RegExp(MODEL) }).check();
  await button(panel, "See the cost").click();
  await yes(panel);
  await expect(panel.locator("[data-race-waits]")).toContainText("Lines is updating with a change to urgency.");
  await expect(button(panel, "Race")).toBeDisabled();
  await looksAt(page, "18-waits-for-another-rule", panel);
  await deploy();
  await expect(button(panel, "Race")).toBeEnabled({ timeout: 15_000 });
});

test("by pull request: the row says one is open, with its link, after a reload too; a press that would clash is held; and an update counts from the merge", async ({ page }) => {
  test.setTimeout(90_000);
  via = "pr";
  await racedBefore("type");
  await deploy();
  await inRules(page);
  await button(row(page, "is-bug"), "Convert").click();
  const open = row(page, "is-bug").locator("[data-pull-open]");
  const url = `https://github.com/${owner}/lines/pull/1`;
  await expect(open).toHaveText(`Its accept waits in a pull request. Merge it on GitHub with a merge commit, not squashed, and it counts: ${url}`);
  await expect(open.getByRole("link")).toHaveAttribute("href", url);
  await page.reload();
  await expect(open).toBeVisible();
  await expect(row(page, "is-bug")).toContainText("Draft");
  await expect(button(row(page, "is-bug"), "Convert")).toBeDisabled();
  await looksAt(page, "19-pull-open", row(page, "is-bug"));

  await button(row(page, "urgency"), "Convert").click();
  await expect(row(page, "urgency")).toContainText(`is-bug's pull request is still open, and a second one would clash with it. Merge that one first, or close it: ${url} .`);
  await looksAt(page, "20-pull-held", row(page, "urgency"));
  expect(gitHub.pulls.length).toBe(1);

  // Merged in another tab. This page reads it as it is looked at again, and only then is an update on its way.
  await expect(live(page, "is-bug")).toHaveCount(0);
  await pulls.merge(1);
  await page.evaluate(() => dispatchEvent(new Event("focus")));
  await expect(row(page, "is-bug")).toContainText("Accepted");
  await expect(open).toHaveCount(0);
  await expect(live(page, "is-bug")).toContainText("Lines is updating");
  await looksAt(page, "21-pull-merged", row(page, "is-bug"));
  const panel = await costOn(page, "is-bug", "type", N);
  await yes(panel);
  await expect(button(panel, "Race")).toBeDisabled();
  await deploy();
  await expect(button(panel, "Race")).toBeEnabled({ timeout: 15_000 });
  await button(panel, "Race").click();
  const found = panel.locator(`[data-raced="${MODEL}"]`);
  await button(found, "Sign these lines").click({ timeout: 30_000 });
  await found.locator("[data-sign]").getByRole("textbox").fill("is-bug");
  await button(found.locator("[data-sign]"), "Sign").click();
  await expect(open).toContainText("Its signed lines wait in a pull request.");
  await looksAt(page, "22-pull-signed", row(page, "is-bug"));
  await pulls.merge(2);
  await page.evaluate(() => dispatchEvent(new Event("focus")));
  await expect(row(page, "is-bug").getByText("Signed", { exact: true })).toBeVisible();
  await expect(open).toHaveCount(0);
  await deploy();
  await expect(live(page, "is-bug")).toHaveText("is-bug is live. Your coding agent can ask it now.", { timeout: 15_000 });
});
