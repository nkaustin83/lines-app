// A Flag and a Rate on the web, from Convert to a signed line, over the server's own code with a made-up GitHub, database and model: the
// cases another rule was raced on, the report, the sign screen, and what Rules says while Lines updates. Nate's order of Dec 18, Phase H,
// items 8, 13 and 14, and the orchestrator's dec18-h-updating. No model is called, and nothing leaves this machine.
import { existsSync, readFileSync } from "node:fs";
import { createServer, type Server } from "node:http";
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
import { lineOf, TRACKS } from "../src/ruleset/lap-tracks.ts";
import { yesesFor } from "../src/ruleset/made-up-folder.ts";
import { withPulls, type WithPulls } from "../test/stand-in-pulls.ts";
import { build } from "./build.ts";
import { dropFolder, tempFolder } from "../test/temp-folder.ts";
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
/** The rules' two routes, each held until a check lets its answer go, so a check says when a step answers. */
const holds: Partial<Record<"GET" | "POST", Promise<void>>> = {};
const holdOn = (method: "GET" | "POST"): (() => void) => {
  let go = () => {};
  const until = new Promise<void>((r) => (go = r));
  holds[method] = until;
  return () => {
    if (holds[method] === until) delete holds[method];
    go();
  };
};
/** GitHub takes no commit: what it answers when the App may not write to the repo. */
let noWrites = false;
/** GitHub takes the commit, and its answer is cut off on the way back. */
let lost = false;
/** Held, so a race stays on the page for as long as a check looks at it. */
let held: Promise<void> | null = null;
/** The commit the running build was made from, as Vercel says it. */
let builtFrom = "before-any-press";
const deploy = async () => {
  builtFrom = (await githubRepo({ token: TOKEN, owner, repo: "lines", branch: "main", send: gitHub.send }).read()).at;
  const on = (await readRuleset(gitHub.files())).rules.filter((r: RuleState) => r.state !== "draft" && !r.off);
  running = { ruleFiles: on.map((r) => r.rule), briefRules: on.filter((r) => r.inBrief).map((r) => r.id), briefLines: { lines: on.flatMap((r) => r.lines) } };
};

test.beforeAll(async () => {
  test.setTimeout(180_000);
  dir = tempFolder("lines-types-");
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
  const rules = { giveYes, convert, saveDraft, buildHolds, githubRepo: (at: Parameters<typeof githubRepo>[0]) => githubRepo({ ...at, send: async (i, init) => {
    if (noWrites && new Request(i, init).method !== "GET") return Response.json({ message: "Resource not accessible by integration" }, { status: 403 });
    const got = await pulls.send(i, init);
    return lost && init?.method === "PATCH" ? new Response(new ReadableStream({ pull: (c) => c.error(Object.assign(new Error("cut off"), { code: "ECONNRESET" })) })) : got;
  } }) };
  const TYPES: Record<string, string> = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".woff2": "font/woff2", ".ico": "image/x-icon" };
  server = createServer(async (req, res) => {
    const url = new URL(req.url ?? "/", address);
    if (url.pathname.startsWith("/eve/")) {
      const env = { BETTER_AUTH_URL: address, LINES_ADMINS: `${owner}:7,made-up-admin:7`, LINES_RULES_REPO: `${owner}/lines`, LINES_RULES_BRANCH: "main", LINES_RULES_VIA: via, LINES_CASES_REPO: REPO, VERCEL_GIT_COMMIT_SHA: builtFrom };
      if (url.pathname.endsWith("/lines/rules")) await holds[req.method as "GET" | "POST"];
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
  if (dir) dropFolder(dir);
});

/** A press, as the page makes it, for what a check needs to be there already. */
const press = async (path: string, body: object) => {
  const res = await fetch(`${address}/eve/v1/lines/${path}`, { method: "POST", headers: { "content-type": "application/json", origin: address, "sec-fetch-site": "same-origin" }, body: JSON.stringify(body) });
  const got = (await res.json()) as any;
  expect(res.status, got.why).toBe(200);
  return got;
};
/** A race of a rule that is there already, with its rows, as the ones of Dec 9 are: put in the database, since none was run here. */
/** `lines`: as one raced here is, with the lines it proposes. */
const racedBefore = async (rule: string, cases = ISSUES, { lines = false } = {}) => {
  const set = await readRuleset(gitHub.files());
  const state = set.rules.find((r) => r.id === rule)!;
  const planned = race["planRace"]!({ rule: state.rule, cases: race["casesFor"]!({ cases: cases.map(caseOf) }, state.rule, null), from: "public", models: [{ id: MODEL, usdPerInputToken: 2.5e-7, usdPerCall: 0, zeroDataRetention: "all", noTraining: "all" }] });
  const { run } = await race["runRace"]!(planned.plan, { capUsd: 1, ask: answers, report: "made up", now: () => new Date("2026-12-09T22:00:00.000Z") });
  await db.query("insert into lines_races (id, rule, by, cap_usd, started_at, ended_at, run) values ($1, $2, $3, 1, $4, $4, $5)", [crypto.randomUUID(), rule, owner, "2026-12-09T22:00:00Z", JSON.stringify({ ...run, models: lines ? run.models : run.models.map((m: object) => ({ ...m, line: null, why: "It was raced on a laptop." })) })]);
};
/** Says yes to the cost, which is past this Lines' own cap of 5 cents, as a person types it. */
const yes = async (panel: Locator) => {
  await expect(panel).toContainText("own cap of 5 cents. Type yes to let it.");
  await panel.getByLabel(/Type yes to let it/).fill("yes");
};

test.beforeEach(async () => {
  signedInAs = owner;
  running = null;
  [gone, via, held, builtFrom, noWrites, lost] = [[], "commit", null, "before-any-press", false, false];
  for (const m of ["GET", "POST"] as const) delete holds[m];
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
/** The lap of a Convert, on its rule's row. */
const lapOf = (page: Page, id: string) => row(page, id).locator(`[data-convert-lap="${id}"]`);
const lapSays = (page: Page, id: string) => lapOf(page, id).locator("[data-lap-words]");
const LIVE_ASK_LATER = /^Live\. Lap 0:\d\d(\.\d)?\. Your coding agent can ask it once you sign its lines\.$/;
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
  // What it did is said on that row, in view, and nowhere else, by the lap alone.
  await expect(lapSays(page, "is-bug")).toHaveText("Deploy. The rule is in Rules, and Vercel is building it. You can keep working. The commit");
  await expect(lapSays(page, "is-bug")).toBeInViewport();
  await expect(page.locator("[data-said], [data-rule-live]")).toHaveCount(0);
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
  await expect(lapSays(page, "is-bug")).toHaveText(LIVE_ASK_LATER, { timeout: 15_000 });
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
  await expect(sign.locator('[data-left-out="no"]')).toHaveText("This signature leaves the no side out, so when it would say no, it says a person decides.");
  await looksAt(page, "12-flag-sign-one", found);
  await expect(button(sign, "Sign")).toBeDisabled();
  await sign.getByRole("textbox").fill("is-bug");
  await button(sign, "Sign").click();
  await expect(page.getByRole("status").filter({ hasText: "is-bug's lines are signed" })).toBeVisible();
  await expect(row(page, "is-bug")).toContainText("Signed");
  await expect(row(page, "is-bug").locator("[data-one-sided]")).toHaveText("Only its yes side is signed, so when it would say no, it says a person decides.");
  await expect(row(page, "is-bug").locator('[data-about-lines="worked-out"]')).toHaveText(/^An application that is left to a person can (often )?tell that the rule leaned no\.$/);
  await looksAt(page, "12b-what-it-tells", row(page, "is-bug"));
  // The lap was the Convert's. Signing says its own.
  await expect(lapOf(page, "is-bug")).toHaveCount(0);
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
  // Where a server cannot say what its build holds, the row says nothing of it, and nothing waits.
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
  await expect(found.locator('[data-left-out="yes"]')).toHaveText("This signature leaves the yes side out, so when it would say yes, it says a person decides.");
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
  await expect(lapSays(page, "urgency")).toContainText("Deploy.");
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
  await expect(lapSays(page, "is-bug")).toContainText("Waits for your merge.");
  await expect(open, "said once").toHaveCount(0);
  await page.reload();
  await expect(open).toHaveText(`Its accept waits in a pull request. Merge it on GitHub with a merge commit, not squashed, and it counts: ${url}`);
  await expect(open.getByRole("link")).toHaveAttribute("href", url);
  await expect(row(page, "is-bug")).toContainText("Draft");
  await expect(button(row(page, "is-bug"), "Convert")).toBeDisabled();
  await looksAt(page, "19-pull-open", row(page, "is-bug"));

  await button(row(page, "urgency"), "Convert").click();
  const clash = `is-bug's pull request is still open, and a second one would clash with it. Merge that one first, or close it: ${url}. Nothing changed.`;
  await expect(row(page, "urgency")).toContainText(clash);
  await looksAt(page, "20-pull-held", row(page, "urgency"));
  // Turn off is held too, and answers in the panel that asked. Read as the owner's proof reads it: whole, once Close is there, with its link.
  const asks = row(page, "priority").locator("[data-change-panel]");
  await button(row(page, "priority"), "Turn off").click();
  await button(asks, "Turn it off").waitFor();
  // A yes within half a second of its question is none.
  await page.waitForTimeout(600);
  await button(asks, "Turn it off").click();
  await button(asks, "Close").waitFor();
  expect(await asks.locator("p").textContent()).toBe(clash);
  expect(await asks.getByRole("link").evaluateAll((all) => all.map((a) => a.getAttribute("href")))).toEqual([url]);
  await button(asks, "Close").click();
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

// Convert as a lap, by Nate's words of Dec 18 and planning's order of that day. Each step answers only when the check lets it.

/** Where the car is on the way round, from 0 to 1. */
const car = async (lap: Locator) => Number(await lap.locator("[data-lap-car]").getAttribute("data-at"));
const sector = (lap: Locator, n: number) => lap.locator(`[data-lap-sector="${n}"]`);
const split = (lap: Locator, n: number) => sector(lap, n).locator("[data-lap-split]");
/** How many times the car is looked at while a step has not answered. */
const LOOKS = 12;
/** While a step has not answered: the car moves, and is not past that step's gate, and the sector is drawn, and is not solid. */
const runsShortOf = async (lap: Locator, n: number, of = 4) => {
  await expect(sector(lap, n)).toHaveAttribute("data-lap-sector-at", "runs");
  const before = await car(lap);
  const seen = new Set<number>();
  let [from, to] = [0, 0];
  for (let i = 0; i < LOOKS; i++) {
    await lap.page().waitForTimeout(120);
    from ||= performance.now();
    const now = await car(lap);
    to = performance.now();
    seen.add(now);
    expect(now).toBeGreaterThanOrEqual((n - 1) / of);
    expect(now).toBeLessThan(n / of);
  }
  expect([...seen].at(-1), `it moves in sector ${n}`).toBeGreaterThan(before);
  // A place for each whole half second between the first look and the last, and one at each end. On a full processor the looks take longer, so
  // the time is measured and not taken as known. A page that draws at every frame shows a new place at each look, so with room for as many
  // places as looks nothing is told, and that is a failure of its own.
  const places = Math.floor((to - from) / 500) + 2;
  expect(places, `the looks came too slowly to tell: ${LOOKS} in ${Math.round(to - from)} ms`).toBeLessThan(LOOKS);
  expect(seen.size, `twice a second, and not at every frame, in ${Math.round(to - from)} ms`).toBeLessThanOrEqual(places);
  const [solid, dithered] = (await sector(lap, n).locator("[data-lap-cells]").getAttribute("data-lap-cells"))!.split(" ").map(Number);
  expect([solid, dithered! > 0 && dithered! < 16]).toEqual([0, true]);
  // Drawn as it is meant to be: the cells have their height, and the clock is at the map's top left and not on the board.
  const drawn = await lap.evaluate((el) => {
    const box = (s: string) => el.querySelector(s)!.getBoundingClientRect();
    const [map, clock, cells] = [box("[data-lap-circuit]"), box("[data-lap-clock]"), box("[data-lap-cells]")];
    return { cells: cells.height, down: clock.top - map.top, right: clock.left - map.left, bottom: clock.bottom < map.top + map.height / 3 };
  });
  expect(drawn).toEqual({ cells: 14, down: 6, right: 8, bottom: true });
  await expect(lap.locator(`[data-lap-sector-line="${n}"]`)).toHaveAttribute("stroke", /^url\(#.*-dither\)$/);
};

test("Convert is a lap: the car crosses a gate only when that step answers, the splits are real, and at the flag it folds to one line", async ({ page }) => {
  test.setTimeout(120_000);
  await deploy();
  await inRules(page);
  const lap = lapOf(page, "is-bug");
  let read = holdOn("GET");
  await button(row(page, "is-bug"), "Convert").click();
  await expect(lapSays(page, "is-bug")).toHaveText(/^(Still: )?Read your rules\. $/);
  await runsShortOf(lap, 1);
  await looksAt(page, "30-lap-s1", row(page, "is-bug"), { moving: true });

  const commit = holdOn("POST");
  read();
  await expect(sector(lap, 1)).toHaveAttribute("data-lap-sector-at", "done");
  await expect(sector(lap, 1).locator("[data-lap-cells]")).toHaveAttribute("data-lap-cells", "16 0");
  await runsShortOf(lap, 2);
  await expect(lap.locator("[data-lap-parts]"), "the server's own times are not shown before they are real").toHaveCount(0);
  await looksAt(page, "31-lap-s2", row(page, "is-bug"), { moving: true });

  read = holdOn("GET");
  commit();
  await expect(sector(lap, 2)).toHaveAttribute("data-lap-sector-at", "done");
  await expect(lap.locator("[data-lap-parts]")).toHaveText(/^Read \d:\d\d\.\d · Accept \d:\d\d\.\d · Commit \d:\d\d\.\d$/);
  await runsShortOf(lap, 3);
  await looksAt(page, "32-lap-s3", row(page, "is-bug"), { moving: true });

  // In Rules, and the lap goes on there: on the rule's own row, in view, with what it says in focus.
  read();
  await expect(row(page, "is-bug")).toContainText("Accepted");
  await expect(lapSays(page, "is-bug")).toBeFocused();
  await runsShortOf(lap, 4);
  await expect(lapSays(page, "is-bug").getByRole("link", { name: "The commit" })).toHaveAttribute("href", new RegExp(`^https://github\\.com/${owner}/lines/commit/`));
  await expect(page.locator("[data-rule-live], [data-said]"), "one thing says it").toHaveCount(0);
  await expect(page.locator("[data-rules-bar]")).toContainText("Deploying");
  await looksAt(page, "33-lap-s4", row(page, "is-bug"), { moving: true });

  await deploy();
  await expect(lapSays(page, "is-bug")).toHaveText(LIVE_ASK_LATER, { timeout: 15_000 });
  await expect(page.locator("[data-rules-bar]")).toContainText("Live");
  await expect(lap.locator("[data-lap-circuit], [data-lap-board], [data-lap-clock]")).toHaveCount(0);
  await looksAt(page, "34-lap-folded", row(page, "is-bug"));
  await lap.locator("[data-lap-fold]").click();
  for (const n of [1, 2, 3, 4]) await expect(split(lap, n)).toHaveText(/^\d:\d\d\.\d$/);
  await looksAt(page, "35-lap-opened", row(page, "is-bug"));
  // Of a lap, its splits alone are kept, and the lap itself goes with the page.
  const kept = await page.evaluate(() => Object.entries(localStorage).filter(([k]) => /convert-laps\.repo\.[^.]+$/.test(k) || /convert-laps\.repo$/.test(k)).map(([, v]) => JSON.parse(v)));
  expect(kept).toEqual([[[expect.any(Number), expect.any(Number), expect.any(Number), expect.any(Number)]]]);
  await page.reload();
  await expect(row(page, "is-bug")).toContainText("Accepted");
  await expect(page.locator("[data-convert-lap]")).toHaveCount(0);
});

test("a Convert GitHub refuses stops the car in its sector, with the reason, and the next press starts a new lap", async ({ page }) => {
  await deploy();
  await inRules(page);
  noWrites = true;
  await button(row(page, "is-bug"), "Convert").click();
  const lap = lapOf(page, "is-bug");
  await expect(lap).toHaveAttribute("data-lap-at", "stopped");
  await expect(lapSays(page, "is-bug")).toContainText(/^Stopped in sector 2\. /);
  await expect(split(lap, 2)).toHaveText("STOP");
  await expect(lap.locator("[data-lap-car]")).toHaveAttribute("opacity", "0.4");
  const at = await car(lap);
  expect(at).toBeGreaterThanOrEqual(0.25);
  expect(at).toBeLessThan(0.5);
  await page.waitForTimeout(1100);
  expect(await car(lap), "it stands still").toBe(at);
  await expect(row(page, "is-bug")).toContainText("Draft");
  await looksAt(page, "36-lap-stopped", row(page, "is-bug"), { moving: true });
  noWrites = false;
  await button(row(page, "is-bug"), "Convert").click();
  await expect(row(page, "is-bug")).toContainText("Accepted");
  await expect(lap).toHaveAttribute("data-lap-at", "runs");
});

test("a commit whose answer is lost is there: the page says to look in Rules, and never that nothing changed or to check a GitHub App", async ({ page }) => {
  await deploy();
  await inRules(page);
  lost = true;
  const logged: string[] = [];
  const error = console.error;
  console.error = (...said: unknown[]) => void logged.push(said.join(" "));
  try {
    await button(row(page, "is-bug"), "Convert").click();
    await expect(lapSays(page, "is-bug")).toHaveText("Stopped in sector 2. It could not be written: GitHub did not answer. Look in Rules before you press Convert again.");
  } finally {
    console.error = error;
  }
  expect(logged).toEqual(["POST /eve/v1/lines/rules failed at commit, asking GitHub: Error ECONNRESET"]);
  // It is, and Rules has it at the next read.
  expect(gitHub.messages()).toHaveLength(2);
  await page.evaluate(() => dispatchEvent(new Event("focus")));
  await expect(row(page, "is-bug").filter({ hasText: "Accepted" })).toHaveCount(1);
});

test("rules that cannot be read stop it in the first sector, and nothing is written", async ({ page }) => {
  await deploy();
  await inRules(page);
  await page.route("**/eve/v1/lines/rules", (r) => (r.request().method() === "GET" ? r.fulfill({ status: 502, json: { why: "GitHub answered 502." } }) : r.continue()));
  await button(row(page, "is-bug"), "Convert").click();
  await expect(lapSays(page, "is-bug")).toHaveText("Stopped in sector 1. GitHub could not be read just now. Nothing changed. Press Convert again.");
  // GitHub is named only where the server names it.
  await page.route("**/eve/v1/lines/rules", (r) => (r.request().method() === "GET" ? r.fulfill({ status: 503, json: { why: "This Lines could not reach its database. Read again in a minute." } }) : r.continue()));
  await button(row(page, "is-bug"), "Convert").click();
  await expect(lapSays(page, "is-bug")).toHaveText("Stopped in sector 1. Your rules could not be read just now. Nothing changed. Press Convert again.");
  expect(gitHub.messages()).toHaveLength(1);
});

test("by pull request the lap is held at the fourth sector with the link, its clock too, and goes once it is merged", async ({ page }) => {
  via = "pr";
  await deploy();
  await inRules(page);
  await button(row(page, "is-bug"), "Convert").click();
  const lap = lapOf(page, "is-bug");
  await expect(lap).toHaveAttribute("data-lap-at", "held");
  await expect(lapSays(page, "is-bug")).toHaveText("Waits for your merge. Merge it on GitHub with a merge commit, not squashed, and it counts. The pull request");
  await expect(lapSays(page, "is-bug").getByRole("link")).toHaveAttribute("href", `https://github.com/${owner}/lines/pull/1`);
  await expect(split(lap, 4)).toHaveText("MERGE");
  const clock = await lap.locator("[data-lap-clock]").textContent();
  await page.waitForTimeout(1100);
  expect(await lap.locator("[data-lap-clock]").textContent()).toBe(clock);
  expect(await car(lap)).toBe(0.75);
  await looksAt(page, "37-lap-held", row(page, "is-bug"), { moving: true });
  await pulls.merge(1);
  await page.evaluate(() => dispatchEvent(new Event("focus")));
  await expect(lap).toHaveCount(0);
  await expect(live(page, "is-bug")).toContainText("Lines is updating");
});

test("asked for less motion, nothing flashes and the car waits at the last gate crossed, and the words, the cells and the clock still change", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await deploy();
  await inRules(page);
  const read = holdOn("GET");
  await button(row(page, "is-bug"), "Convert").click();
  const lap = lapOf(page, "is-bug");
  const clock = lap.locator("[data-lap-clock]");
  await expect(clock).toHaveText(/^0:0[2-9]\./);
  expect(Number((await sector(lap, 1).locator("[data-lap-cells]").getAttribute("data-lap-cells"))!.split(" ")[1])).toBeGreaterThan(5);
  expect(await car(lap)).toBe(0);
  const commit = holdOn("POST");
  read();
  await expect(lapSays(page, "is-bug")).toContainText("Accept and commit.");
  await page.waitForTimeout(1200);
  expect(await car(lap)).toBe(0.25);
  await looksAt(page, "38-lap-less-motion", row(page, "is-bug"));
  // The pictures leave motion on again.
  await page.emulateMedia({ reducedMotion: "reduce" });
  commit();
  await expect(lapSays(page, "is-bug")).toContainText("Deploy.");
  expect(await car(lap)).toBe(0.75);
  expect(await lap.getAttribute("class")).not.toContain("lines-flash");
});

test("from the form, the lap starts under it, and goes on in Rules on the rule's own row", async ({ page }) => {
  await deploy();
  await inRules(page);
  await button(row(page, "urgency"), "Keep writing").click();
  const commit = holdOn("POST");
  await button(page, "Convert").click();
  const form = page.locator("[data-write]");
  await expect(form.locator('[data-convert-lap="urgency"]')).toBeInViewport();
  await runsShortOf(form.locator("[data-convert-lap]"), 2);
  await looksAt(page, "39-lap-in-the-form", form.locator("[data-convert-lap]"), { moving: true });
  commit();
  await expect(form).toHaveCount(0);
  await expect(lapSays(page, "urgency")).toContainText("Deploy.");
  await expect(lapOf(page, "urgency")).toBeInViewport();
  await expect(page.locator("[data-convert-lap]")).toHaveCount(1);
});

test("each Convert is driven on the next track, and the flag says its name, by pointer, by keyboard, and to a screen reader", async ({ page }) => {
  await deploy();
  await inRules(page);
  noWrites = true;
  const lap = lapOf(page, "is-bug");
  const names: string[] = [];
  for (let i = 0; i < 3; i++) {
    // The third is after a reload: whose turn it is, is kept.
    if (i === 2) await page.reload();
    await button(row(page, "is-bug"), "Convert").click();
    await expect(lap).toHaveAttribute("data-lap-at", "stopped");
    names.push((await lap.locator("[data-lap-circuit]").getAttribute("data-lap-circuit"))!);
    await expect(button(row(page, "is-bug"), "Convert")).toBeEnabled();
  }
  expect(names).toEqual(TRACKS.slice(0, 3).map((t) => t.name));
  const { name, place } = TRACKS[2]!;
  const flag = lap.getByRole("button", { name: `${name}, ${place}`, exact: true });
  const popup = lap.locator("[data-lap-track-name]");
  await expect(popup).toHaveCount(0);
  await flag.hover();
  await expect(popup).toHaveText(`${name}, ${place}`);
  await page.mouse.move(0, 0);
  await expect(popup).toHaveCount(0);
  await button(row(page, "is-bug"), "Convert").focus();
  for (let i = 0; i < 12 && !(await flag.evaluate((el) => (el.getRootNode() as ShadowRoot).activeElement === el)); i++) await page.keyboard.press("Shift+Tab");
  await expect(flag).toBeFocused();
  await expect(popup).toHaveText(`${name}, ${place}`);
  await looksAt(page, "42-flag-popup", row(page, "is-bug"), { moving: true });
  await page.keyboard.press("Escape");
  await expect(popup).toHaveCount(0);
  await expect(lap, "and Escape closed nothing else").toBeVisible();
  // No word on the page is another's mark.
  expect(await page.locator("[data-ruleset]").innerText()).not.toMatch(/\bF1\b|Formula/);
});

test("the board is inverted once as a sector closes, and the drawing stops while the page is hidden", async ({ page }) => {
  await deploy();
  await inRules(page);
  const read = holdOn("GET");
  await button(row(page, "is-bug"), "Convert").click();
  const lap = lapOf(page, "is-bug");
  await expect(sector(lap, 1)).toHaveAttribute("data-lap-sector-at", "runs");
  await lap.evaluate((el) => {
    (window as any).flashes = 0;
    el.addEventListener("animationstart", (e) => void ((e as AnimationEvent).animationName.startsWith("lines-flash") && (window as any).flashes++));
  });
  const clock = lap.locator("[data-lap-clock]");
  const hide = (on: boolean) =>
    page.evaluate((h) => {
      Object.defineProperty(document, "hidden", { configurable: true, get: () => h });
      document.dispatchEvent(new Event("visibilitychange"));
    }, on);
  await hide(true);
  const was = await clock.textContent();
  await page.waitForTimeout(1300);
  expect(await clock.textContent()).toBe(was);
  await hide(false);
  await expect(clock).not.toHaveText(was!);
  const commit = holdOn("POST");
  read();
  await expect(sector(lap, 2)).toHaveAttribute("data-lap-sector-at", "runs");
  await expect.poll(() => page.evaluate(() => (window as any).flashes)).toBe(1);
  await page.waitForTimeout(700);
  expect(await page.evaluate(() => (window as any).flashes), "once").toBe(1);
  commit();
});

test("every track draws whole: its sectors, its gates, its names and its flag", async ({ page }) => {
  test.setTimeout(240_000);
  await deploy();
  await inRules(page);
  noWrites = true;
  const lap = lapOf(page, "is-bug");
  for (const [i, track] of TRACKS.entries()) {
    await button(row(page, "is-bug"), "Convert").click();
    await expect(lap.locator("[data-lap-circuit]")).toHaveAttribute("data-lap-circuit", track.name);
    await expect(lap).toHaveAttribute("data-lap-at", "stopped");
    await expect(button(row(page, "is-bug"), "Convert")).toBeEnabled();
    // The line this page measures by is the browser's own, and no part of the track is past its box.
    const { length, out } = await lap.evaluate((el) => {
      const svg = el.querySelector("svg")!;
      const box = svg.getBoundingClientRect();
      return {
        length: svg.querySelector<SVGPathElement>("path[stroke-width='3']")!.getTotalLength(),
        out: [...svg.querySelectorAll("text, circle, [data-lap-flag] line, [data-lap-flag] rect:nth-of-type(2)")].filter((e) => {
          const r = e.getBoundingClientRect();
          return r.left < box.left - 1 || r.right > box.right + 1 || r.top < box.top - 1 || r.bottom > box.bottom + 1;
        }).map((e) => e.outerHTML.slice(0, 80)),
      };
    });
    expect(Math.abs(length - lineOf(track.path).length), track.name).toBeLessThan(0.5);
    expect(out, `${track.name}: nothing past the map`).toEqual([]);
    // As drawn, wide and on a phone: no sector's name is on another, or on the clock, and each has an edge in the panel's own color.
    const names = () =>
      lap.evaluate((el) => {
        const boxes = [...el.querySelectorAll("[data-lap-name]")].map((e) => [e.textContent!, e.getBoundingClientRect()] as const);
        const words = document.createRange();
        words.selectNodeContents(el.querySelector("[data-lap-clock]")!);
        boxes.push(["the clock", words.getBoundingClientRect()]);
        const on = boxes.flatMap(([a, r], i) => boxes.slice(i + 1).flatMap(([b, s]) => (r.left < s.right && s.left < r.right && r.top < s.bottom && s.top < r.bottom ? [`${a} on ${b}`] : [])));
        const panel = getComputedStyle(el).backgroundColor;
        const edges = [...el.querySelectorAll("[data-lap-name]")].map((e) => getComputedStyle(e)).every((s) => s.stroke === panel && s.paintOrder.startsWith("stroke"));
        return { on, edges, clock: getComputedStyle(el.querySelector("[data-lap-clock]")!).textShadow.includes(panel) };
      });
    const readable = { on: [], edges: true, clock: true };
    expect(await names(), track.name).toEqual(readable);
    // Its name fits beside the flag, however long it is, on a phone too.
    await page.setViewportSize({ width: 390, height: 900 });
    expect(await names(), `${track.name}, on a phone`).toEqual(readable);
    await lap.locator("[data-lap-flag]").focus();
    const name = await lap.evaluate((el) => [el.querySelector("[data-lap-track-name]")!, el.querySelector("[data-lap-circuit]")!].map((e) => e.getBoundingClientRect().toJSON() as DOMRect));
    expect([name[0]!.left >= name[1]!.left - 1, name[0]!.right <= name[1]!.right + 1, name[0]!.top >= name[1]!.top - 1, name[0]!.bottom <= name[1]!.bottom + 1], `${track.name}: its name is inside the map`).toEqual([true, true, true, true]);
    await lap.locator("[data-lap-flag]").blur();
    await page.setViewportSize({ width: 1280, height: 900 });
    if (["Circuit de Monaco", "Suzuka International Racing Course"].includes(track.name)) await looksAt(page, `47-${track.place.toLowerCase()}`, lap, { moving: true });
    if (process.env["LINES_PHASE_H"]) await lap.locator("[data-lap-circuit]").screenshot({ path: join(process.env["LINES_PHASE_H"], `track-${String(i + 1).padStart(2, "0")}.png`) });
  }
});

test("a race that stopped part way says why once, in the engine's own sentence", async ({ page }) => {
  await racedBefore("type");
  await db.query("update lines_races set run = jsonb_set(run::jsonb, '{stopped}', '\"Stopped when its time was up.\"')");
  await inRules(page);
  await button(row(page, "type"), "Race").click();
  const panel = row(page, "type").locator("[data-race-panel]");
  await expect(panel).toContainText(/^.*Raced .*, for .*\. Stopped when its time was up\./s);
  await expect(panel).not.toContainText("It stopped before the end");
});

// "/admin.html?sign=<rule>", by the orchestrator's word of Dec 20: the terminal app opens it, and the yes is given here.
const opened = (page: Page, query: string) => page.goto(`${address}/admin.html${query}`);
const boxOf = (page: Page, id: string) => row(page, id).locator("[data-race-panel] [data-sign]");
const signs = () => (JSON.parse(gitHub.files()["rules/yeses.json"]!).yeses as { kind: string }[]).filter((y) => y.kind === "sign").length;

test("an address opens a rule at its sign box, in view, with the name not typed; it presses nothing, and is out of the address", async ({ page }) => {
  test.setTimeout(90_000);
  await racedBefore("type", ISSUES, { lines: true });
  await deploy();
  const before = gitHub.messages().length;
  const posts: string[] = [];
  page.on("request", (r) => void (r.method() === "POST" && posts.push(new URL(r.url()).pathname)));
  await opened(page, "?sign=type");
  const box = boxOf(page, "type");
  await expect(box).toBeInViewport({ timeout: 15_000 });
  await expect(box.getByRole("textbox")).toHaveValue("");
  await expect(button(box, "Sign")).toBeDisabled();
  expect(new URL(page.url()).search).not.toContain("sign");
  expect([signs(), gitHub.messages().length, posts.filter((p) => /rules|race/.test(p))]).toEqual([0, before, []]);
  await looksAt(page, "sign-at-1-box", row(page, "type"));
  // The yes is the owner's own typed press, as before. Then the same address says it is done.
  await box.getByRole("textbox").fill("type");
  await button(box, "Sign").click();
  await expect(row(page, "type")).toContainText("Signed");
  expect(signs()).toBe(1);
  await opened(page, "?sign=type");
  await expect(row(page, "type").locator("[data-to-sign]")).toHaveText("The lines of this race are signed already.", { timeout: 15_000 });
  await expect(boxOf(page, "type")).toHaveCount(0);
  // A reload is not asked to sign again.
  await page.reload();
  await expect(page.locator("[data-ruleset]:not([data-reading])")).toBeVisible();
  await expect(page.locator("[data-race-panel]")).toHaveCount(0);
});

test("an address opens nothing until the rules are read, so a race that is signed never shows a box to sign it again", async ({ page }) => {
  await racedBefore("type", ISSUES, { lines: true });
  await opened(page, "?sign=type");
  await boxOf(page, "type").getByRole("textbox").fill("type");
  await button(boxOf(page, "type"), "Sign").click();
  await expect(row(page, "type")).toContainText("Signed");
  // The rules' answer is held, so the page knows no rule yet. What it was built with has not this signature, and is not shown.
  const letGo = holdOn("GET");
  await opened(page, "?sign=type");
  await expect(page.locator("[data-ruleset][data-reading]")).toBeVisible({ timeout: 15_000 });
  await expect(page.locator("[data-rules-wait]")).toHaveText("Lines is reading your rules.");
  await page.waitForTimeout(1_500);
  await expect(row(page, "type")).toHaveCount(0);
  await expect(page.locator("[data-race-panel]")).toHaveCount(0);
  letGo();
  await expect(row(page, "type").locator("[data-to-sign]")).toHaveText("The lines of this race are signed already.", { timeout: 15_000 });
  await expect(page.locator("[data-sign]")).toHaveCount(0);
});

test("an address finds its rule past a filter and a shut section, and neither is changed for good", async ({ page }) => {
  await racedBefore("type", ISSUES, { lines: true });
  await inRules(page);
  await page.locator("[data-rules-section] h3 button").first().click();
  await expect(row(page, "type")).toHaveCount(0);
  await opened(page, "?sign=type");
  await expect(boxOf(page, "type")).toBeInViewport({ timeout: 15_000 });
  await page.reload();
  await expect(page.locator("[data-ruleset]:not([data-reading])")).toBeVisible();
  await expect(row(page, "type")).toHaveCount(0);
  await page.locator("[data-rules-section] h3 button").first().click();
  await button(page, "Filter").click();
  await page.getByRole("combobox", { name: "Type", exact: true }).selectOption({ label: "Rate" }).catch(() => undefined);
  if ((await row(page, "type").count()) === 0) {
    await opened(page, "?sign=type");
    await expect(boxOf(page, "type")).toBeInViewport({ timeout: 15_000 });
  }
});

test("an address that cannot open a sign box says why: no race, a draft, no such rule, no rule at all; and one that carries more opens nothing", async ({ page }) => {
  test.setTimeout(90_000);
  const says = async (query: string, words: string) => {
    await opened(page, query);
    await expect(page.locator("[data-ruleset]").getByRole("status").filter({ hasText: words })).toBeVisible({ timeout: 15_000 });
    await expect(page.locator("[data-sign]")).toHaveCount(0);
  };
  await says("?sign=priority", "No race of priority has run here, so there is nothing to sign yet. Race it first.");
  await looksAt(page, "sign-at-2-no-race", row(page, "priority"));
  // Nothing was done, so each is in a warning's frame, and not in the green one.
  const warned = page.locator('[data-said="no"] [data-wx-never-folded="warning"]');
  await says("?sign=is-bug", "is-bug is a draft, so it has no lines to sign. Accept it first, then race it.");
  await expect(warned).toHaveCount(1);
  await says("?sign=no-such-rule", "There is no rule named no-such-rule here.");
  await expect(warned).toHaveCount(1);
  await says("?sign=%3Cb%3Ehello", "That address names no rule.");
  await expect(warned).toHaveCount(1);
  await racedBefore("type", ISSUES, { lines: true });
  // With anything more in it the address is no errand: the page opens where it does for anyone, and Rules opens nothing after.
  await opened(page, "?sign=type&typed=type");
  await expect(page.getByText("Nothing needs you right now.").or(page.getByText(/needs? a decision/)).first()).toBeVisible({ timeout: 15_000 });
  await page.locator('[data-region="rail"]').getByRole("button", { name: "Rules" }).first().click();
  await expect(row(page, "type")).toBeVisible();
  await expect(page.locator("[data-race-panel]")).toHaveCount(0);
});

test("an admin who is not the owner opens the address, reads the race, and is told that only the owner signs", async ({ page }) => {
  await racedBefore("type", ISSUES, { lines: true });
  signedInAs = "made-up-admin";
  await opened(page, "?sign=type");
  await expect(row(page, "type").locator("[data-to-sign]")).toHaveText("Only this Lines' owner signs a rule's lines.", { timeout: 15_000 });
  await expect(row(page, "type").locator(`[data-raced="${MODEL}"]`)).toBeVisible();
  await expect(page.locator("[data-sign]")).toHaveCount(0);
});

test("a rule's row and its float say what its lines come to: none in use, one that did not open and why, and what an application can work out", async ({ page }) => {
  test.setTimeout(90_000);
  await racedBefore("type", ISSUES, { lines: true });
  await inRules(page);
  const about = (id: string) => row(page, id).locator("[data-about-lines]");
  await expect(about("type")).toHaveText(["type has no signed line, so the Brief asks about every case, and an application cannot ask it. To give it one, race it and sign the lines the race finds."]);
  await expect(about("is-bug"), "a draft is not on").toHaveCount(0);
  await looksAt(page, "lines-1-none-open", row(page, "type"));
  // has-proof as it is on the owner's own Lines: accepted, on, in the Brief, and never raced. It only marks, so the Brief adds nothing.
  await expect(about("has-proof")).toHaveText(["has-proof has no signed line, so the Brief adds nothing to an issue, and an application cannot ask it. To give it one, race it and sign the lines the race finds."]);
  await looksAt(page, "lines-0-has-proof", row(page, "has-proof"));
  // Signed by the owner's own press, then one case short in its file: the lane would not open it, and the row says so and why.
  await button(row(page, "type"), "Race").click();
  await button(row(page, "type"), "Sign these lines").click();
  await boxOf(page, "type").getByRole("textbox").fill("type");
  await button(boxOf(page, "type"), "Sign").click();
  await expect(row(page, "type")).toContainText("Signed");
  await expect(about("type"), "a Sort tells an application nothing").toHaveCount(0);
  const file = JSON.parse(gitHub.files()["rules/type/lines.json"]!);
  file.lines[0].evidence.aboveCall = { cases: 29, right: 29 };
  gitHub.someoneElse("rules/type/lines.json", JSON.stringify(file));
  await inRules(page);
  await expect(row(page, "type")).toContainText("Accepted");
  await expect(about("type")).toHaveText([/^Its signed line is not in use: fewer than 30 cases stand above it\. The signature is kept on record\. To put a line to work again, race the rule and sign the lines the race finds\.$/, /^type has no signed line in use/]);
  await looksAt(page, "lines-2-not-in-use", row(page, "type"));
  await row(page, "type").getByText("type", { exact: true }).first().click();
  await expect(page.getByText(/^Its signed line is not in use: fewer than 30 cases stand above it\./).first()).toBeVisible();
});

test("Open it on a race's proposed lines opens the race panel at its sign box, and again after it was closed; it signs nothing", async ({ page }) => {
  test.setTimeout(90_000);
  await racedBefore("type", ISSUES, { lines: true });
  const before = signs();
  for (const _ of ["first", "again"]) {
    await opened(page, "?layout=brief");
    await page.locator('[data-card^="lines-"] [data-open-it]').first().click();
    await expect(boxOf(page, "type")).toBeInViewport({ timeout: 15_000 });
    await expect(boxOf(page, "type").getByRole("textbox")).toHaveValue("");
    await expect(page.getByRole("dialog")).toHaveCount(0);
  }
  expect(signs()).toBe(before);
  // Back is Needs you, and Rules by its own row opens no panel.
  await page.goBack();
  await expect(page.locator('[data-card^="lines-"]').first()).toBeVisible();
  await inRules(page);
  await expect(page.locator("[data-race-panel]")).toHaveCount(0);
});

test("a race's card by the keyboard, and through a slow read of Rules: Enter opens its sign box and signs nothing, and its Done stays", async ({ page }) => {
  test.setTimeout(90_000);
  await racedBefore("type", ISSUES, { lines: true });
  const before = signs();
  const card = page.locator('[data-card^="lines-"]').first();
  await opened(page, "?layout=brief");
  const press = card.locator("[data-open-it]");
  await expect(press).toBeVisible();
  for (let i = 0; i < 80 && !(await press.evaluate((e) => e === document.activeElement)); i++) await page.keyboard.press("Tab");
  await expect(press).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(boxOf(page, "type")).toBeInViewport({ timeout: 15_000 });
  await expect(boxOf(page, "type").getByRole("textbox")).toHaveValue("");
  await expect(page.getByRole("dialog")).toHaveCount(0);
  expect(signs()).toBe(before);
  // Marked Done, then a load where Rules takes longer than the cards wait.
  await opened(page, "?layout=brief");
  await card.getByRole("button", { name: "Done", exact: true }).click();
  await expect(card).toHaveAttribute("data-receipt", "");
  const notRead = page.getByText("Lines could not read the lines your races propose just now. Reload the page to look again.");
  const answer = holdOn("GET");
  await opened(page, "?layout=brief");
  await expect(notRead).toBeVisible({ timeout: 15_000 });
  answer();
  await page.reload();
  await expect(card).toHaveAttribute("data-receipt", "");
  await expect(page.getByText("Changed since you marked it done.")).toHaveCount(0);
  await expect(notRead).toHaveCount(0);
});
