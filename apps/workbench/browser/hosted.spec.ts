// The hosted workbench, from a visitor's first look, to an account that waits, to an admin's commit: the built pages, this Lines' own routes, and a
// browser. GitHub is made up, at both ends: its sign-in page, and the repo the rules are in.
import { spawnSync } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { createServer, type Server } from "node:http";
import { tmpdir } from "node:os";
import { extname, join, normalize } from "node:path";
import { fileURLToPath } from "node:url";

import { expect, type Page, test } from "@playwright/test";

import { build } from "./build.ts";
import { betterAuth } from "better-auth";
import { getMigrations } from "better-auth/db/migration";

import { PGlite } from "@electric-sql/pglite";
import { convert, giveYes, readRuleset } from "@eve-lines/rules";
import { githubRepo } from "@eve-lines/rules/github";

import { type StandIn, standInGitHub } from "../../../packages/rules/test/stand-in-github.ts";
import { yesesFor } from "../src/ruleset/made-up-folder.ts";
import { hostedRoutes } from "../server/hosted.ts";
import { madeUpAuth, madeUpGitHub, TOKEN, CLIENT_SECRET } from "../server/made-up-auth.mjs";
import type { PeoplePool } from "../server/people.ts";
import type { RaceKit } from "../server/race.ts";
import { type Auth, member, signInOptions } from "../server/sign-in.ts";

const ROOT = new URL("../../../", import.meta.url);
const text = (path: string) => readFileSync(new URL(path, ROOT), "utf8");
const { github: owner } = JSON.parse(text("config/owner.json")) as { github: string };

test.describe.configure({ mode: "serial" });
let dir = "";
let server: Server;
let address = "";
// What each check sets: who GitHub says is signing in, how a yes is saved, and the repo.
const signsIn = madeUpGitHub();
const realFetch = globalThis.fetch;
let auth: Auth | null = null;
const signsInAs = (login: string, id: number) => void (signsIn.says = { login, id, name: login, email: `${login}@example.com`, verified: true, expires: 28800 });
let via = "commit";
let deployed = "old";
let gitHub: StandIn;
// The runs lane's chat, made up: what it was asked, and what it answers.
let chats: { turns: { by: string; text: string }[]; draft: { id: string } | null }[] = [];
let says: { status?: number; body: unknown } = { body: {} };
let made: Awaited<ReturnType<typeof madeUpAuth>>;
const file = (path: string) => gitHub.files()[path] ?? "null";
const env: Record<string, string> = {};

test.beforeAll(async () => {
  test.setTimeout(120_000);
  dir = mkdtempSync(join(tmpdir(), "lines-hosted-"));
  const run = (command: string) => {
    const r = spawnSync(command, { cwd: fileURLToPath(new URL("..", import.meta.url)), shell: true, encoding: "utf8" });
    expect(r.status, `${r.stdout}${r.stderr}`).toBe(0);
  };
  build(`pnpm exec vite build --outDir "${dir}" --emptyOutDir`);
  build(`pnpm exec vite build --mode admin --outDir "${dir}" --emptyOutDir=false`);
  build(`pnpm exec vite build --mode setup --outDir "${dir}" --emptyOutDir=false`);
  run(`node scripts/check-hosted.mjs "${dir}"`);

  const rules = { giveYes, convert, githubRepo: (at: Parameters<typeof githubRepo>[0]) => githubRepo({ ...at, send: gitHub.send }) };
  globalThis.fetch = signsIn.fetch;
  // A race kit with made-up closed issues and no model, for labeling, wb-14. A race itself is walk.spec.ts's.
  const race = {
    listModels: async () => [],
    closedIssues: async (repo: string) => ({ kind: "lines-cases", from: "public", about: "", cases: [1, 2, 3].map((n) => ({ id: `${repo}#${n}`, title: `Issue ${n}`, body: `Steps for issue ${n}.`, labels: [] })) }),
    readRuleset,
    ask: null,
    pool: () => made.pool,
  } as unknown as RaceKit;
  const routes = hostedRoutes(rules, { env, auth: () => auth, pool: () => made.pool as PeoplePool, race });
  routes.push({
    method: "POST",
    path: "/eve/v1/lines/chat",
    handler: member(async (r) => (chats.push((await r.json()) as (typeof chats)[number]), Response.json(says.body, { status: says.status ?? 200 })), { env, auth: () => auth }),
  });
  const TYPES: Record<string, string> = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".woff2": "font/woff2", ".ico": "image/x-icon" };
  server = createServer(async (req, res) => {
    const url = new URL(req.url ?? "/", address);
    const route = routes.find((r) => r.path === url.pathname && r.method === req.method);
    if (route) {
      env["LINES_RULES_VIA"] = via;
      env["VERCEL_GIT_COMMIT_SHA"] = deployed;
      const body: Buffer[] = [];
      for await (const c of req) body.push(c as Buffer);
      const got = await route.handler(new Request(url, { method: req.method ?? "GET", headers: Object.entries(req.headers).flatMap(([k, v]): [string, string][] => (typeof v === "string" ? [[k, v]] : [])), ...(body.length ? { body: Buffer.concat(body) } : {}) }));
      // Where it would send the browser to GitHub's own page, which says yes at once. A browser follows a redirect with no
      // one able to stop it, so it is turned here, and nothing ever reaches GitHub.
      const to = got.headers.get("location");
      if (to?.startsWith("https://github.com/")) {
        const q = new URL(to).searchParams;
        signsIn.challenge = q.get("code_challenge") ?? "";
        got.headers.set("location", `${q.get("redirect_uri")}?code=good&state=${q.get("state")}`);
      }
      return void res.writeHead(got.status, { ...Object.fromEntries(got.headers), ...(got.headers.getSetCookie().length ? { "set-cookie": got.headers.getSetCookie() } : {}) }).end(Buffer.from(await got.arrayBuffer()));
    }
    const path = normalize(decodeURIComponent(url.pathname)).replace(/^[\\/]+/, "");
    const file = join(dir, path || "index.html");
    if (!file.startsWith(dir) || !existsSync(file)) return void res.writeHead(404).end();
    res.writeHead(200, { "content-type": TYPES[extname(file)] ?? "application/octet-stream" }).end(readFileSync(file));
  });
  await new Promise<void>((up) => server.listen(0, "127.0.0.1", up));
  const at = server.address();
  address = `http://localhost:${typeof at === "object" && at ? at.port : 0}`;
  Object.assign(env, { BETTER_AUTH_URL: address, BETTER_AUTH_SECRET: "a made-up Secret 4 the tests, long enough", LINES_GITHUB_CLIENT_ID: "Iv23made", LINES_GITHUB_CLIENT_SECRET: CLIENT_SECRET, LINES_ADMINS: `${owner},ana`, LINES_RULES_REPO: `${owner}/lines`, LINES_RULES_BRANCH: "main", LINES_CASES_REPO: "public-org/history" });
  made = await madeUpAuth({ betterAuth, getMigrations, PGlite, signInOptions }, env);
  auth = made.auth;
  // tables.sql's own words for the drafts a member sends.
  for (const table of ["lines_drafts", "lines_labels", "lines_races"]) await made.db.query(new RegExp(`create table if not exists "${table}"[^;]*;`).exec(text("apps/workbench/server/tables.sql"))![0]);
});
test.afterAll(() => {
  globalThis.fetch = realFetch;
  server?.close();
  if (dir) rmSync(dir, { recursive: true, force: true });
});
test.beforeEach(async () => {
  signsInAs(owner, 7);
  via = "commit";
  deployed = "old";
  chats = [];
  for (const t of ["lines_drafts", "lines_labels", "lines_user", "lines_rate_limit"]) await made.db.query(`delete from "${t}"`);
  const files: Record<string, string> = { "rules/lists.json": text("rules/lists.json"), "config/owner.json": text("config/owner.json"), "README.md": "not a rule" };
  for (const id of ["area", "has-proof", "priority", "type"]) for (const f of ["rule.json", "labels.json"]) files[`rules/${id}/${f}`] = text(`rules/${id}/${f}`);
  Object.assign(files, await yesesFor(...["area", "has-proof", "priority", "type"].map((id) => text(`rules/${id}/rule.json`))));
  gitHub = standInGitHub(files, { token: TOKEN, owner, repo: "lines" });
});

const row = (page: Page, id: string) => page.locator(`[data-rule-row="${id}"]`);
const button = (page: Page, name: string) => page.getByRole("button", { name, exact: true });
/** The slim bar at the top of Rules, as a person reads it: its tags, in order. */
const bar = (page: Page) => page.locator("[data-rules-bar]");
const tags = (page: Page) => bar(page).locator("span[title] > :last-child");
const signIn = async (page: Page) => {
  await page.goto(`${address}/admin.html`);
  await button(page, "Sign in with GitHub").click();
};
const write = async (page: Page, id = "stale") => {
  await button(page, "New rule").click();
  const labels = page.locator("[data-rule-labels]");
  await labels.getByLabel("Project").selectOption("eve");
  await labels.getByLabel("Workflow").selectOption("new-issues");
  await labels.getByLabel("Rule type").selectOption("flag");
  await page.locator("[data-rule-id]").fill(id);
  await page.locator("[data-rule-question]").fill("Pick whether this GitHub issue is stale.");
  for (const [k, [o, s]] of [["stale", "Nothing new in a year."], ["not-stale", "Something new."]].entries()) {
    await page.locator(`[data-rule-option="${k}"]`).getByLabel("Id", { exact: true }).fill(o ?? "");
    await page.locator(`[data-rule-option="${k}"]`).getByLabel("Sentence").fill(s ?? "");
  }
};
/** Rules on the canvas, once an admin is in. */
const inRules = async (page: Page) => {
  await expect(page).toHaveURL(/\/admin\.html/);
  await page.goto(`${address}/admin.html?layout=canvas`);
  await expect(bar(page)).toBeVisible();
};

test("before anyone signs in, the admin's page is the one to sign in on, and no press of it gets past the server", async ({ page }) => {
  await page.goto(`${address}/admin.html?layout=canvas`);
  await expect(page.getByRole("heading", { name: "Sign in to Lines" })).toBeVisible();
  await expect(page.locator("[data-ruleset]")).toHaveCount(0);
  // The mark is drawn, at its size, and in Lines' look.
  expect(await page.locator("[data-mark]").evaluate((e) => [e.getBoundingClientRect().width, e.getBoundingClientRect().height, getComputedStyle(e).maskImage.startsWith("url(")])).toEqual([40, 40, true]);
  await expect(page.locator("html")).toHaveAttribute("data-look", "lines");
  const got = await page.evaluate(async () => [(await fetch("/eve/v1/lines/rules")).status, (await fetch("/eve/v1/lines/rules", { method: "POST", body: JSON.stringify({ do: "off", rule: "type" }) })).status]);
  expect(got).toEqual([401, 401]);
  expect(gitHub.calls).toEqual([]);
});

test("the owner signs in, writes a rule, converts it, and it is a commit in their repo", async ({ page }) => {
  await signIn(page);
  await inRules(page);
  await expect(tags(page)).toHaveText([owner, `${owner}/lines`, "main"]);
  await expect(row(page, "type").getByRole("button", { name: "Race", exact: true })).toBeVisible();
  await write(page);
  await button(page, "Convert").click();
  await expect(row(page, "stale")).toContainText("Accepted");
  await expect(page.getByRole("status")).toContainText("stale is in Rules, accepted, and saved in");
  await expect(page.getByRole("link", { name: /github\.com/ })).toHaveAttribute("href", new RegExp(`^https://github\\.com/${owner}/lines/commit/[a-f0-9]{40}$`));
  await expect(tags(page)).toHaveText([owner, `${owner}/lines`, "main", "Deploying"]);
  expect(gitHub.messages()).toHaveLength(2);
  expect(JSON.parse(file("rules/yeses.json")).yeses.slice(4).map((y: any) => [y.kind, y.rule, y.by])).toEqual([["accept", "stale", owner]]);
  expect(JSON.parse(file("rules/stale/rule.json")).acceptedBy).toBe(owner);
  // It is there for the next visit too, read from the repo.
  await page.reload();
  await expect(row(page, "stale")).toContainText("Accepted");
});

// The runs lane's D8 walk, with C12, asked it: on a stranger's copy, the rules that came with it were accepted by someone else, so to
// its owner each is a draft. One Convert accepts it, its folder as it is.
test("a rule someone else accepted is a draft to this owner, and one Convert accepts it, its folder as it was", async ({ page }) => {
  const files: Record<string, string> = { "rules/lists.json": text("rules/lists.json"), "config/owner.json": text("config/owner.json") };
  for (const id of ["area", "has-proof", "priority", "type"]) for (const f of ["rule.json", "labels.json"]) files[`rules/${id}/${f}`] = text(`rules/${id}/${f}`);
  files["rules/type/rule.json"] = `${JSON.stringify({ ...JSON.parse(files["rules/type/rule.json"]!), acceptedBy: "someone-else" }, null, 2)}\n`;
  Object.assign(files, await yesesFor(...["area", "has-proof", "priority"].map((id) => text(`rules/${id}/rule.json`))));
  gitHub = standInGitHub(files, { token: TOKEN, owner, repo: "lines" });
  await signIn(page);
  await inRules(page);
  await expect(row(page, "type")).not.toContainText("Accepted");
  await expect(row(page, "type").getByRole("button", { name: "Race", exact: true })).toHaveCount(0);
  await row(page, "type").getByRole("button", { name: "Convert", exact: true }).click();
  await expect(row(page, "type")).toContainText("Accepted");
  const rule = JSON.parse(file("rules/type/rule.json")) as Record<string, unknown>;
  const before = JSON.parse(text("rules/type/rule.json")) as Record<string, unknown>;
  expect(rule["acceptedBy"]).toBe(owner);
  // Its words as they were: only who accepted it, and when, changed.
  expect({ ...rule, acceptedBy: null, acceptedAt: null }).toEqual({ ...before, acceptedBy: null, acceptedAt: null });
  expect(JSON.parse(file("rules/yeses.json")).yeses.at(-1)).toMatchObject({ kind: "accept", rule: "type", by: owner });
  // And now it may be raced.
  await expect(row(page, "type").getByRole("button", { name: "Race", exact: true })).toBeVisible();
});

test("off and on are commits, and another admin may look and change nothing", async ({ page }) => {
  await signIn(page);
  await inRules(page);
  await row(page, "type").getByRole("button", { name: /Turn off/ }).first().click();
  await page.waitForTimeout(600);
  await button(page, "Turn it off").click();
  await expect(row(page, "type")).toContainText(/\bOff\b/);
  expect(JSON.parse(file("rules/yeses.json")).yeses.at(-1)).toMatchObject({ kind: "off", rule: "type", by: owner });
  const writes = gitHub.messages().length;
  await button(page, "Sign out").click();
  await expect(page).toHaveURL(`${address}/`);
  signsInAs("ana", 8);
  await signIn(page);
  await inRules(page);
  await expect(tags(page).first()).toHaveText("ana");
  await expect(row(page, "type")).toContainText(/\bOff\b/);
  // An admin who is not the owner accepts nothing: their draft goes to the owner by Send to owner.
  await write(page);
  await expect(button(page, "Convert")).toHaveCount(0);
  await button(page, "Send to owner").click();
  await expect(page.getByRole("status")).toContainText("stale is sent to the owner");
  expect(gitHub.messages().length).toBe(writes);
  expect((await made.db.query(`select "by" from "lines_drafts"`)).rows).toEqual([{ by: "ana" }]);
});

test("someone with no account is told so, and is not let in", async ({ page }) => {
  signsInAs("mallory", 9);
  await signIn(page);
  // By any way that is on, not GitHub alone, since Nate's order of Dec 16, C9.
  await expect(page.getByText("You have no account here yet. Create one, and this Lines' owner says yes or no.")).toBeVisible();
  await expect(page.getByText("You came from GitHub as mallory")).toBeVisible();
  // Nor does it say who could.
  await expect(page.getByText(new RegExp(`${owner}|ana`, "i"))).toHaveCount(0);
  // As the right account, they are in.
  signsInAs(owner, 7);
  await button(page, "Try another account").click();
  await expect(bar(page)).toBeVisible();
  await button(page, "Sign out").click();
  await expect(page).toHaveURL(`${address}/`);
  await page.goto(`${address}/admin.html?refused`);
  await button(page, "Back to Lines").click();
  await expect(page).toHaveURL(`${address}/`);
  await page.goto(`${address}/admin.html`);
  await expect(button(page, "Sign in with GitHub")).toBeVisible();
  expect(await page.evaluate(async () => (await fetch("/eve/v1/lines/rules")).status)).toBe(401);
});

test("with pull requests, a yes says it counts once merged, and the draft stays", async ({ page }) => {
  via = "pr";
  await signIn(page);
  await inRules(page);
  await expect(tags(page)).toHaveText([owner, `${owner}/lines`, "main", "by pull request"]);
  await write(page);
  await button(page, "Convert").click();
  await expect(page.getByText("It counts once that is merged, and not squashed.").first()).toBeVisible();
  expect([gitHub.pulls.map((p) => [p.base, p.title.split(":")[0]]), gitHub.messages().length]).toEqual([[["main", "rules/stale"]], 1]);
  await page.goto(`${address}/admin.html?layout=canvas`);
  await expect(row(page, "stale")).toContainText("Draft");
});

test("no cookie can be read by the page's code, and the token is nowhere in it", async ({ page, context }) => {
  await signIn(page);
  await inRules(page);
  expect(await page.evaluate(() => document.cookie)).toBe("");
  const kept = await context.cookies();
  // On this machine it is plain http, so Better Auth leaves Secure off. sign-in.test.ts holds it on, over https.
  expect(kept.map((c) => c.name)).toEqual(["lines.session_token"]);
  expect(kept.every((c) => c.httpOnly && c.sameSite === "Lax")).toBe(true);
  expect(`${await page.content()}${JSON.stringify(kept)}${await page.evaluate(() => JSON.stringify({ ...localStorage, ...sessionStorage }))}`).not.toContain(TOKEN);
});

test("a write whose sign-in was lost says so, and changes nothing", async ({ page, context }) => {
  await signIn(page);
  await inRules(page);
  await write(page);
  await context.clearCookies();
  await button(page, "Convert").click();
  await expect(page.getByText(/Sign in first/).first()).toBeVisible();
  expect(gitHub.messages()).toHaveLength(1);
});

test("a press over rules that moved since is refused, and what moved is kept", async ({ page }) => {
  await signIn(page);
  await inRules(page);
  await row(page, "type").getByRole("button", { name: /Turn off/ }).first().click();
  await page.waitForTimeout(600);
  // Between the server's read and its write, someone else commits.
  const send = gitHub.send;
  const moves: StandIn = { ...gitHub, send: async (input, init) => {
    const got = await send(input, init);
    if (String(input).includes("/git/blobs/")) gitHub.someoneElse("rules/order.json", "{}");
    return got;
  } };
  gitHub = moves;
  await button(page, "Turn it off").click();
  await expect(page.getByText(/rules changed since this page read them/).first()).toBeVisible();
  expect(gitHub.messages()[0]).toBe("Someone else's");
});

// Accounts and the chat. Nate's words, Dec 11: "The user needs to have the ability to chat about what's going on in Lines and
// iterate with the agent to craft the rules they want. I also noticed we don't have a create account portal or method".
const SHOTS = process.env["LINES_SHOTS"];
const shot = async (page: Page, name: string) => void (SHOTS && (await page.screenshot({ path: join(SHOTS, `${name}.png`) })));
const ask = async (page: Page, words: string) => {
  await page.getByLabel("Ask or direct the work").fill(words);
  await page.getByLabel("Ask or direct the work").press("Enter");
};
const DRAFT = { kind: "lines-rule", version: 1, id: "has-steps", question: "Pick whether this GitHub issue says how to make the problem happen again.", options: [{ id: "has-steps", sentence: "It gives steps." }, { id: "no-steps", sentence: "It gives none." }], wayOut: null, floor: "ask", undo: true, outsideEffect: false, askOnly: [], draftedBy: "x", acceptedBy: null, acceptedAt: null };
const COSTS = { costUsd: 0.0004, todayUsd: 0.002 };

test("a person creates an account and waits, the owner says yes, and they are in as a member", async ({ browser }) => {
  const theirs = await (await browser.newContext()).newPage();
  signsInAs("mallory", 9);
  await theirs.goto(`${address}/admin.html`);
  await shot(theirs, "accounts-1-sign-in");
  await button(theirs, "Create an account").click();
  await expect(theirs.getByRole("heading", { name: "Your account is made" })).toBeVisible();
  await expect(theirs.getByText("Signed in as mallory")).toBeVisible();
  await shot(theirs, "accounts-2-waiting");
  await expect(theirs.locator("[data-ruleset]")).toHaveCount(0);
  expect(await theirs.evaluate(async () => [(await fetch("/eve/v1/lines/rules")).status, (await fetch("/eve/v1/lines/people")).status, (await fetch("/eve/v1/lines/chat", { method: "POST", body: "{}" })).status])).toEqual([403, 403, 403]);

  const page = await (await browser.newContext()).newPage();
  signsInAs(owner, 7);
  await signIn(page);
  await inRules(page);
  await expect(tags(page)).toHaveText([owner, `${owner}/lines`, "main"]);
  await page.getByRole("button", { name: "People 1 waiting" }).click();
  const people = page.locator("[data-people]");
  await expect(people.getByRole("region", { name: "Waiting for your yes: 1" })).toContainText("mallory");
  await shot(page, "accounts-3-people");
  // The owner's own row holds no way to lock themself out.
  await expect(people.locator(`[data-person="${owner}"]`).getByRole("button")).toHaveCount(0);
  await people.getByRole("button", { name: "Member: mallory" }).click();
  await expect(people.getByRole("status")).toHaveText("mallory is a member.");
  await expect(people.getByRole("region", { name: "In: 2" })).toContainText("mallory");

  await button(theirs, "Look again").click();
  await expect(bar(theirs)).toBeVisible();
  await expect(tags(theirs)).toHaveText(["mallory", "member"]);
  await expect(row(theirs, "type")).toBeVisible();
  await expect(theirs.getByRole("button", { name: /^People/ })).toHaveCount(0);
  await shot(theirs, "accounts-4-member");
  // They write a draft, and send it to the owner: the orchestrator's call, Dec 11, B. Their own copy stays.
  await write(theirs);
  await expect(button(theirs, "Convert")).toHaveCount(0);
  await button(theirs, "Send to owner").click();
  await expect(theirs.getByRole("status")).toContainText("stale is sent to the owner, who may change it and convert it. Your copy stays here.");
  await expect(row(theirs, "stale")).toContainText("Sent to the owner");
  expect(gitHub.messages()).toHaveLength(1);
  // The owner sees it, with who sent it, takes it as a draft of their own, and converts it by the one press.
  await page.reload();
  await expect(row(page, "stale")).toContainText("Sent by mallory");
  await shot(page, "accounts-5-sent");
  await row(page, "stale").getByRole("button", { name: "Keep writing" }).click();
  await page.locator("[data-rule-question]").fill("Pick whether this GitHub issue is stale, a year with nothing new.");
  await button(page, "Convert").click();
  await expect(row(page, "stale")).toContainText("Accepted");
  expect(JSON.parse(file("rules/stale/rule.json")).acceptedBy).toBe(owner);
  expect((await made.db.query(`select * from "lines_drafts"`)).rows).toEqual([]);
  await expect(row(theirs, "stale")).toContainText("Draft");
  await page.getByRole("button", { name: /^People/ }).click();

  await people.getByRole("button", { name: "Remove: mallory" }).click();
  await people.getByRole("button", { name: "Remove them: mallory" }).click();
  await expect(people.locator('[data-person="mallory"]')).toHaveCount(0);
  await theirs.reload();
  await expect(theirs.getByRole("heading", { name: "Sign in to Lines" })).toBeVisible();
  await theirs.context().close();
  await page.context().close();
});

test("a no leaves nothing of them", async ({ browser, page }) => {
  const theirs = await (await browser.newContext()).newPage();
  signsInAs("mallory", 9);
  await theirs.goto(`${address}/admin.html?refused`);
  await button(theirs, "Create an account").click();
  await expect(theirs.getByRole("heading", { name: "Your account is made" })).toBeVisible();
  signsInAs(owner, 7);
  await signIn(page);
  await inRules(page);
  await page.getByRole("button", { name: /^People/ }).click();
  await page.getByRole("button", { name: "No: mallory" }).click();
  await expect(page.locator("[data-people]").getByRole("status")).toContainText("You said no to mallory");
  expect((await made.rows("lines_user")).map((u) => u["login"])).toEqual([owner]);
  await button(theirs, "Look again").click();
  await expect(button(theirs, "Create an account")).toBeVisible();
  await theirs.context().close();
});

test("a person chats, a draft lands in Rules, the next ask changes it, and each answer says its cost", async ({ page }) => {
  await signIn(page);
  await inRules(page);
  says = { body: { says: "priority has no signed line above 0.9.", draft: null, changes: false, advice: [], note: null, ...COSTS } };
  await ask(page, "Why does priority ask so often?");
  await expect(page.getByText("priority has no signed line above 0.9. This ask cost 0.04 cents. Today: 0.2 cents.").first()).toBeVisible();
  says = { body: { says: "Here is one.", draft: DRAFT, changes: false, advice: [], note: null, ...COSTS } };
  await ask(page, "Draft a rule for issues with no steps");
  await expect(row(page, "has-steps")).toContainText("Draft");
  await button(page, "Chat").click();
  // Door 17, taken at 0.6.6: the chat's own words.
  await expect(page.locator("[data-chat]")).toHaveAttribute("aria-label", "Chat with eve");
  await shot(page, "chat-1-draft");
  // The form is open on it, and changes under the person's eye.
  await row(page, "has-steps").getByRole("button", { name: /has-steps|Edit|Open/ }).first().click();
  says = { body: { says: "Plainer now.", draft: { ...DRAFT, options: [DRAFT.options[0], { id: "no-steps", sentence: "It does not say how." }] }, changes: true, advice: [], note: null, ...COSTS } };
  await ask(page, "Make option 2 plainer");
  await expect(page.locator('[data-rule-option="1"]').getByLabel("Sentence")).toHaveValue("It does not say how.");
  await shot(page, "chat-2-changed");
  // The first two were asked with the chat closed, so they are not talk to carry: what is sent is what the chat shows.
  expect(chats.map((c) => [c.turns.length, c.draft?.id ?? null])).toEqual([[1, null], [1, null], [1, "has-steps"]]);
  // Nothing was accepted, and nothing was written.
  expect(gitHub.messages()).toHaveLength(1);
  await ask(page, "accept it");
  await expect(page.getByText("Only your press of Convert accepts a rule, so I cannot.").first()).toBeVisible();
  expect(chats).toHaveLength(3);
  // In the open chat, the talk so far goes with the next ask, eve's own words without Lines' around them.
  says = { body: { says: "It is a draft.", draft: null, changes: false, advice: [], note: null, ...COSTS } };
  await ask(page, "What is it now?");
  await expect(page.getByText("It is a draft.").first()).toBeVisible();
  expect(chats.at(-1)!.turns.slice(0, 2)).toEqual([{ by: "person", text: "Make option 2 plainer" }, { by: "agent", text: "Plainer now." }]);
  expect(chats.at(-1)!.turns.at(-1)).toEqual({ by: "person", text: "What is it now?" });
  // Dec 11: New chat cleared the pane, and the next ask still carried what was said before it.
  await page.locator("[data-chat-new]").click();
  const clear = page.locator("[data-chat]").getByRole("button", { name: "Clear", exact: true });
  if (await clear.count()) await clear.click();
  says = { body: { says: "Fresh.", draft: null, changes: false, advice: [], note: null, ...COSTS } };
  await ask(page, "What is here?");
  await expect(page.getByText("Fresh.").first()).toBeVisible();
  expect(chats.at(-1)!.turns).toEqual([{ by: "person", text: "What is here?" }]);
  expect(chats).toHaveLength(5);
  says = { status: 409, body: { why: "This Lines may not call a model here." } };
  await ask(page, "One more");
  await expect(page.getByText("This Lines may not call a model here.").first()).toBeVisible();
});

// wb-14: labeled cases, one closed issue at a time, kept in Lines' own store.
test("the owner labels a rule's cases one issue at a time, and the labels are Lines' own", async ({ page }) => {
  await signIn(page);
  await inRules(page);
  const writes = gitHub.messages().length;
  await row(page, "has-proof").getByRole("button", { name: "Label cases" }).click();
  const panel = row(page, "has-proof").locator("[data-label-panel]");
  await expect(panel.locator("[data-label-issue]")).toContainText("Issue 1");
  await expect(panel.locator("[data-label-count]")).toContainText("0 labeled. A line needs about 35 cases above it. The closed issues of public-org/history, which Lines only reads.");
  await shot(page, "label-1");
  const options = JSON.parse(text("rules/has-proof/rule.json")).options.map((o: { id: string }) => o.id) as string[];
  await panel.getByRole("button", { name: options[0]!, exact: true }).click();
  await expect(panel.locator("[data-label-issue]")).toContainText("Issue 2");
  await panel.getByRole("button", { name: "Skip" }).click();
  await expect(panel.locator("[data-label-issue]")).toContainText("Issue 3");
  await panel.getByRole("button", { name: options[1]!, exact: true }).click();
  await expect(panel.locator("[data-label-count]")).toContainText("2 labeled");
  await panel.getByRole("button", { name: "Undo the last" }).click();
  await expect(panel.locator("[data-label-count]")).toContainText("1 labeled");
  expect((await made.db.query(`select "subject", "label" from "lines_labels"`)).rows).toEqual([{ subject: "public-org/history#1", label: options[0] }]);
  expect(gitHub.messages()).toHaveLength(writes);
});
