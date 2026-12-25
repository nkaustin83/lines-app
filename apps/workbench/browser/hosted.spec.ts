// The hosted workbench, from a visitor's first look, to an account that waits, to an admin's commit: the built pages, this Lines' own routes, and a
// browser. GitHub is made up, at both ends: its sign-in page, and the repo the rules are in.
import { spawnSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { createServer, type Server } from "node:http";
import { extname, join, normalize } from "node:path";
import { fileURLToPath } from "node:url";

import { expect, type Locator, type Page, test } from "@playwright/test";

import { newRule } from "./new-rule.ts";

import { build } from "./build.ts";
import { dropFolder, tempFolder } from "../test/temp-folder.ts";
import { looksAt } from "./looks-at.ts";
import { inSettings, openMenu, signOut } from "./settings-at.ts";
import { betterAuth } from "better-auth";
import { getMigrations } from "better-auth/db/migration";
import { requestToResourceInput, verifyAccessTokenRequest } from "better-auth/oauth2";
import { jwt } from "better-auth/plugins";
import { cimd } from "@better-auth/cimd";
import { mcp } from "@better-auth/mcp";
import { apiKey } from "@better-auth/api-key";

import { PGlite } from "@electric-sql/pglite";
import { convert, giveYes, readRuleset } from "@eve-lines/rules";
import { githubRepo } from "@eve-lines/rules/github";

import { type StandIn, standInGitHub } from "../../../packages/rules/test/stand-in-github.ts";
import { yesesFor } from "../src/ruleset/made-up-folder.ts";
import { KEY_MCP_PATH } from "../server/agent-access.ts";
import { keyCaller, keyCallerDeps } from "../server/agent-key.ts";
import { type Asked, keepAsk, mayAsk } from "../server/asks.ts";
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
/** A made-up coding agent, named by its own metadata address, and each address the server was made to fetch. */
const AGENT_ID = "https://agent.example/client.json";
const AGENT_BACK = "http://localhost:53123/callback";
const AGENT_DOC = { client_id: AGENT_ID, client_name: "Made-up Agent", redirect_uris: [AGENT_BACK], token_endpoint_auth_method: "none", grant_types: ["authorization_code", "refresh_token"], response_types: ["code"] };
/** Lines' own app in the terminal, which every Lines knows, and another that reads, known by a file of its own. */
const APP_ID = "lines-terminal";
const READER_ID = "https://app.example/reader.json";
const docOf = (id: string) => (id === READER_ID ? { ...AGENT_DOC, client_id: READER_ID, client_name: "Lines in the terminal" } : AGENT_DOC);
let agentFetches: string[] = [];
let made: Awaited<ReturnType<typeof madeUpAuth>>;
/** The first made-up closed issue, when a check needs one of its own. */
let firstIssue: { title: string; body: string } | null = null;
const file = (path: string) => gitHub.files()[path] ?? "null";
/** The rules the ask tool answers now, as the runs lane's channel says them, and a database that does not answer. */
let rulesOn: readonly string[] = ["is-bug", "urgency"];
let down = false;
/** What the driver says of a database that gives no answer. Any other error is not told as its silence. */
const noDatabase = { query: async () => Promise.reject(new Error("Query read timeout")) } as unknown as PeoplePool;
const thePool = () => (down ? noDatabase : (made.pool as PeoplePool));
const env: Record<string, string> = {};

test.beforeAll(async () => {
  test.setTimeout(120_000);
  dir = tempFolder("lines-hosted-");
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
    closedIssues: async (repo: string) => ({ kind: "lines-cases", from: "public", about: "", cases: [1, 2, 3].map((n) => ({ id: `${repo}#${n}`, title: n === 1 && firstIssue ? firstIssue.title : `Issue ${n}`, body: n === 1 && firstIssue ? firstIssue.body : `Steps for issue ${n}.`, labels: [] })) }),
    readRuleset,
    ask: null,
    pool: () => made.pool,
  } as unknown as RaceKit;
  // The last Brief, made up, as the runs lane's reader gives it: Nate's shell order, Part 2.
  const briefToday = async () => ({ at: "2026-12-16T14:02:00.000Z", filed: 3, asked: 2, items: [{ subject: "public-org/history#12", rule: "type", pick: "bug", filed: true }] });
  const routes = hostedRoutes(rules, { env, auth: () => auth, pool: thePool, race, briefToday, rulesOn: () => rulesOn, reads: { verify: { verifyAccessTokenRequest, requestToResourceInput } as never, build: () => ({ ruleFiles: [JSON.parse(text("rules/type/rule.json"))], briefRules: ["type"], briefLines: { lines: [] } }) } });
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
  Object.assign(env, { BETTER_AUTH_URL: address, BETTER_AUTH_SECRET: "a made-up Secret 4 the tests, long enough", LINES_GITHUB_CLIENT_ID: "Iv23made", LINES_GITHUB_CLIENT_SECRET: CLIENT_SECRET, LINES_ADMINS: `${owner}:7,ana:8`, LINES_RULES_REPO: `${owner}/lines`, LINES_RULES_BRANCH: "main", LINES_CASES_REPO: "public-org/history" });
  // The sign-in server for agents, G2 redone, with the real plugins; an agent's metadata comes from a stand-in that records each fetch.
  const agents = { jwt, mcp, cimd, fetchClientMetadataResource: async (input: RequestInfo | URL) => (agentFetches.push(String(input instanceof Request ? input.url : input)), Response.json(docOf(String(input instanceof Request ? input.url : input)), { headers: { "cache-control": "max-age=3600" } })) };
  made = await madeUpAuth({ betterAuth, getMigrations, PGlite, signInOptions }, env, { agents, apiKey });
  auth = made.auth;
  // Every table as tables.sql makes it, where the plugins have not.
  await (made.db as unknown as PGlite).exec(text("apps/workbench/server/tables.sql"));
});
test.afterAll(() => {
  globalThis.fetch = realFetch;
  server?.close();
  if (dir) dropFolder(dir);
});
test.beforeEach(async () => {
  firstIssue = null;
  signsInAs(owner, 7);
  via = "commit";
  deployed = "old";
  chats = [];
  rulesOn = ["is-bug", "urgency"];
  down = false;
  await made.db.query(`update "lines_asks_since" set "at" = now() - interval '1 day'`);
  for (const t of ["lines_asks", "lines_api_key", "lines_oauth_consent", "lines_drafts", "lines_labels", "lines_kept", "lines_comments", "lines_comments_seen", "lines_user", "lines_rate_limit"]) await made.db.query(`delete from "${t}"`);
  const files: Record<string, string> = { "rules/lists.json": text("rules/lists.json"), "rules/brief.json": text("rules/brief.json"), "config/owner.json": text("config/owner.json"), "README.md": "not a rule" };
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
  await newRule(page);
  await page.locator("[data-rule-labels]").getByRole("combobox", { name: "Does", exact: true }).selectOption("mark");
  await page.locator("[data-rule-id]").fill(id);
  await page.locator("[data-rule-question]").fill("Pick whether this GitHub issue is stale.");
  for (const [k, [o, s]] of [["stale", "Nothing new in a year."], ["not-stale", "Something new."]].entries()) {
    await page.locator(`[data-rule-option="${k}"]`).getByLabel("Name", { exact: true }).fill(o ?? "");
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
  await expect(tags(page)).toHaveText([`${owner}/lines`, "main"]);
  await expect(row(page, "type").getByRole("button", { name: "Race", exact: true })).toBeVisible();
  await write(page);
  await button(page, "Convert").click();
  await expect(row(page, "stale")).toContainText("Accepted");
  await expect(page.getByRole("status")).toContainText("Deploy. The rule is in Rules, and Vercel is building it.");
  await expect(page.getByRole("link", { name: "The commit" })).toHaveAttribute("href", new RegExp(`^https://github\\.com/${owner}/lines/commit/[a-f0-9]{40}$`));
  await expect(tags(page)).toHaveText([`${owner}/lines`, "main", "Deploying"]);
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
  const files: Record<string, string> = { "rules/lists.json": text("rules/lists.json"), "rules/brief.json": text("rules/brief.json"), "config/owner.json": text("config/owner.json") };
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

// The engine saw it on a stranger's copy, Dec 19: with two projects, and a rules repo with no rules/brief.json, Lines cannot know which
// project a new rule is for. The form says what to pick and where, the row says how to get there, and a choice left out says why.
test("with two projects and no rules/brief.json, a new rule says what it waits for, where to pick it, and why In the Brief is not there", async ({ page }) => {
  test.setTimeout(90_000);
  const files: Record<string, string> = { "rules/lists.json": JSON.stringify({ ...JSON.parse(text("rules/lists.json")), projects: ["eve", "shop"] }), "config/owner.json": text("config/owner.json") };
  for (const f of ["rule.json", "labels.json"]) files[`rules/type/${f}`] = text(`rules/type/${f}`);
  Object.assign(files, await yesesFor(text("rules/type/rule.json")));
  gitHub = standInGitHub(files, { token: TOKEN, owner, repo: "lines" });
  await signIn(page);
  await inRules(page);
  await button(page, "New rule").click();
  await page.locator('[data-type-card="flag"]').click();
  const noBrief = "In the Brief is not here to pick, since rules/brief.json does not say what the Brief runs. It comes back once your rules are in this Lines' own repo, with that file beside them.";
  await expect(page.locator("[data-where]")).toHaveCount(1);
  await expect(page.locator("[data-no-brief]")).toHaveText(noBrief);
  await looksAt(page, "1-where-does-it-run", page.locator("[data-new-rule]"));
  await page.locator('[data-where="asked"]').click();
  await page.locator("[data-rule-id]").fill("is-question");
  await page.locator("[data-rule-question]").fill("Is this GitHub issue a question?");
  await page.locator("[data-rule-draft]").getByLabel("What yes means").fill("It asks how something works.");
  await page.locator("[data-rule-draft]").getByLabel("What no means").fill("It asks nothing.");
  const form = page.locator("[data-write]");
  await expect(form).toContainText("Before it can be converted, pick its project, at the top of this form.");
  // In the same color as on the row, so it is not taken for one more note beside a button that does nothing.
  const inkOf = (of: ReturnType<Page["locator"]>) => of.evaluate((e) => getComputedStyle(e).color);
  const waits = await inkOf(form.locator("[data-convert-waits]"));
  await expect(form.locator("[data-rule-labels]")).toContainText(noBrief);
  await expect(button(page, "Convert")).toBeDisabled();
  await looksAt(page, "2-the-form-waits", form);
  await button(page, "Back to Rules").first().click();
  await expect(row(page, "is-question")).toContainText("Before it can be converted, press Keep writing and pick its project.");
  expect(await inkOf(row(page, "is-question").getByText("Before it can be converted"))).toBe(waits);
  await expect(row(page, "is-question").getByRole("button", { name: "Convert", exact: true })).toHaveCount(0);
  await looksAt(page, "3-the-row-waits", row(page, "is-question"));
  await row(page, "is-question").getByRole("button", { name: "Keep writing" }).click();
  await form.getByRole("combobox", { name: "Project", exact: true }).selectOption("shop");
  await expect(form).not.toContainText("Before it can be converted");
  await looksAt(page, "4-picked", form);
  await button(page, "Convert").click();
  await expect(row(page, "is-question")).toContainText("Accepted");
  expect(JSON.parse(file("rules/is-question/labels.json"))).toMatchObject({ project: "shop", runs: "asked" });
});

// Rules kept in a repo that is not this Lines' own: it runs none of them, which the built app showed on Dec 19. Each page says so.
test("rules kept in another repo: Rules, New rule, the form and Applications each say that nothing runs them, and no update is waited for", async ({ page }) => {
  test.setTimeout(120_000);
  Object.assign(env, { VERCEL_GIT_REPO_OWNER: owner, VERCEL_GIT_REPO_SLUG: "lines-app" });
  try {
    await signIn(page);
    await inRules(page);
    const says = page.locator("[data-rules-elsewhere]");
    await expect(says).toHaveText(`Nothing runs these rules. They are kept in ${owner}/lines, and this Lines runs only the rules in its own repo, ${owner}/lines-app. You can write, race and sign them here, but neither the Brief nor an application uses them. Where ${owner}/lines-app has a rule of the same name, that one answers.`);
    await looksAt(page, "1-rules", page.locator("[data-ruleset]"));
    await button(page, "New rule").click();
    await page.locator('[data-type-card="flag"]').click();
    await expect(says).toBeVisible();
    await expect(page.locator('[data-where="asked"]')).toContainText("Nothing runs it by itself, and no application can ask it, while your rules are kept in another repo.");
    await expect(page.locator('[data-where="brief"]')).toContainText("The Brief does not ask it, while your rules are kept in another repo.");
    await expect(page.locator("[data-new-rule]")).not.toContainText(/asks it about each new issue|Your coding agent asks it/);
    await looksAt(page, "2-new-rule", page.locator("[data-ruleset]"));
    await page.locator('[data-where="asked"]').click();
    await page.locator("[data-rule-id]").fill("is-question");
    await page.locator("[data-rule-question]").fill("Is this GitHub issue a question?");
    await page.locator("[data-rule-draft]").getByLabel("What yes means").fill("It asks how something works.");
    await page.locator("[data-rule-draft]").getByLabel("What no means").fill("It asks nothing.");
    await expect(page.locator("[data-rule-insight]")).toContainText("Once you convert it, nothing runs it and no application can ask it, while your rules are kept in another repo.");
    await expect(page.locator("[data-rule-insight]")).not.toContainText("your coding agent can ask it");
    await looksAt(page, "3-form", page.locator("[data-ruleset]"));
    await button(page, "Convert").click();
    // The lap is over once it is read back: no deploy of this Lines carries it, so none is waited for, and nothing says it is live.
    await expect(row(page, "is-question")).toContainText("Accepted");
    await expect(row(page, "is-question").locator("[data-convert-lap]")).toHaveAttribute("data-lap-at", "finished", { timeout: 10_000 });
    await expect(page.locator("[data-ruleset]")).not.toContainText(/is updating|can ask it now/);
    await expect(tags(page)).not.toContainText(["Deploying"]);
    await looksAt(page, "4-converted", page.locator("[data-ruleset]"));
    await inSettings(page, "integrations");
    await expect(applications(page)).toContainText("Your rules are kept in another repo, and an application can ask only the rules in this Lines' own.");
    await expect(button(page, "Connect an application")).toBeVisible();
    await looksAt(page, "5-applications", applications(page));
    rulesOn = [];
    await account(page);
    await expect(applications(page)).toContainText("None of those is signed and on, so there is nothing to ask.");
    await expect(applications(page)).not.toContainText("Sign one on the Rules page first");
    await expect(button(page, "Connect an application")).toHaveCount(0);
    await looksAt(page, "6-applications-none-on", applications(page));
  } finally {
    delete env["VERCEL_GIT_REPO_OWNER"];
    delete env["VERCEL_GIT_REPO_SLUG"];
  }
});

test("off and on are commits, and another admin may look and change nothing", async ({ page }) => {
  await signIn(page);
  await inRules(page);
  await row(page, "type").getByRole("button", { name: /Turn off/ }).first().click();
  // Half a second counts from the question, and it comes only once the rules are read again.
  await button(page, "Turn it off").waitFor();
  await page.waitForTimeout(600);
  await button(page, "Turn it off").click();
  await expect(row(page, "type").getByText("Off", { exact: true })).toBeVisible();
  // It was done, so its frame is the green one.
  await expect(row(page, "type").locator('[data-said="done"]')).toHaveClass(/border-good/);
  expect(JSON.parse(file("rules/yeses.json")).yeses.at(-1)).toMatchObject({ kind: "off", rule: "type", by: owner });
  const writes = gitHub.messages().length;
  await signOut(page);
  await expect(page).toHaveURL(`${address}/?layout=canvas`);
  signsInAs("ana", 8);
  await signIn(page);
  await inRules(page);
  await expect(page.locator("[data-rail-who]")).toContainText("ana");
  await expect(row(page, "type").getByText("Off", { exact: true })).toBeVisible();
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
  await signOut(page);
  await expect(page).toHaveURL(`${address}/?layout=canvas`);
  await page.goto(`${address}/admin.html?refused`);
  await button(page, "Back to Lines").click();
  await expect(page).toHaveURL(`${address}/?layout=canvas`);
  await page.goto(`${address}/admin.html`);
  await expect(button(page, "Sign in with GitHub")).toBeVisible();
  expect(await page.evaluate(async () => (await fetch("/eve/v1/lines/rules")).status)).toBe(401);
});

test("with pull requests, a yes says it counts once merged, and the draft stays", async ({ page }) => {
  via = "pr";
  await signIn(page);
  await inRules(page);
  await expect(tags(page)).toHaveText([`${owner}/lines`, "main", "by pull request"]);
  await write(page);
  await button(page, "Convert").click();
  await expect(page.locator("[data-lap-words]")).toContainText("Waits for your merge. Merge it on GitHub with a merge commit, not squashed, and it counts.");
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

/** The lines an element's words are drawn on, top to bottom. */
const drawnLines = (at: Locator) =>
  at.evaluate((el) => {
    const lines: string[][] = [];
    let top = Number.NaN;
    const walk = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
    while (walk.nextNode()) {
      const text = walk.currentNode;
      for (const word of (text.textContent ?? "").matchAll(/\S+/g)) {
        const range = document.createRange();
        range.setStart(text, word.index);
        range.setEnd(text, word.index + word[0].length);
        const y = range.getBoundingClientRect().top;
        if (!(Math.abs(y - top) < 4)) {
          lines.push([]);
          top = y;
        }
        lines.at(-1)!.push(word[0]);
      }
    }
    return lines.map((l) => l.join(" "));
  });

test("a question asked again says why, its first words whole on one line and no word alone on the last, at each width; and its yes is then taken", async ({ page }) => {
  await signIn(page);
  await inRules(page);
  await row(page, "type").getByRole("button", { name: /Turn off/ }).first().click();
  await button(page, "Turn it off").waitFor();
  await page.waitForTimeout(600);
  // While the owner reads the question, someone else changes the rule's tags.
  const labels = JSON.parse(file("rules/type/labels.json"));
  gitHub.someoneElse("rules/type/labels.json", JSON.stringify({ ...labels, tags: [...(labels.tags ?? []), "looked-at"] }));
  const writes = gitHub.messages().length;
  await button(page, "Turn it off").click();
  const words = row(page, "type").locator("[data-change-panel] p");
  await expect(words).toHaveText("The rule changed while you read this, so it asks again. It is still on. Turn off type? It stays accepted. Nothing runs it until you turn it on.");
  expect(gitHub.messages().length).toBe(writes);
  for (const width of [1280, 1024, 430, 420, 410, 400, 390, 380, 370, 360]) {
    await page.setViewportSize({ width, height: width < 600 ? 844 : 800 });
    await words.scrollIntoViewIfNeeded();
    const lines = await drawnLines(words);
    // The first sentence is one line where it fits one. On a phone it is shared between two, about as long as each other.
    expect(lines[0], `the first line at ${width}`).toMatch(width > 600 ? /^The rule changed while you read this, so it asks again\./ : /^The rule changed while you/);
    if (lines.length > 1) expect(lines.at(-1)!.split(" ").length, `the last line at ${width}: ${lines.at(-1)}`).toBeGreaterThan(1);
    expect(await words.evaluate((e) => e.scrollWidth <= e.clientWidth), `nothing past the edge at ${width}`).toBe(true);
    if (width !== 1280 && width !== 390) continue;
    for (const colorScheme of ["dark", "light"] as const) {
      await page.emulateMedia({ colorScheme });
      await shot(page, `asked-again-${width}-${colorScheme}`);
    }
  }
  await button(page, "Turn it off").click();
  await expect(row(page, "type").getByText("Off", { exact: true })).toBeVisible();
});

test("a press over rules that moved since is refused, and what moved is kept", async ({ page }) => {
  await signIn(page);
  await inRules(page);
  await row(page, "type").getByRole("button", { name: /Turn off/ }).first().click();
  // Half a second counts from the question, and it comes only once the rules are read again.
  await button(page, "Turn it off").waitFor();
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
/** The whole page as it is, where LINES_PHASE_H names a folder. */
const whole = async (page: Page, name: string) => { const to = process.env["LINES_PHASE_H"]; if (to) await page.screenshot({ path: join(to, `${name}.png`) }); };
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
  // Someone no setting names is told nothing of numbers or settings.
  await expect(theirs.locator("[data-to-set]")).toHaveCount(0);
  await shot(theirs, "accounts-2-waiting");
  await expect(theirs.locator("[data-ruleset]")).toHaveCount(0);
  expect(await theirs.evaluate(async () => [(await fetch("/eve/v1/lines/rules")).status, (await fetch("/eve/v1/lines/people")).status, (await fetch("/eve/v1/lines/chat", { method: "POST", body: "{}" })).status])).toEqual([403, 403, 403]);

  const page = await (await browser.newContext()).newPage();
  signsInAs(owner, 7);
  await signIn(page);
  await inRules(page);
  await expect(tags(page)).toHaveText([`${owner}/lines`, "main"]);
  await expect(page.locator("[data-rail-who]")).toHaveAttribute("aria-label", /1 person waits for your yes/);
  await inSettings(page, "people");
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
  await expect(tags(theirs)).toHaveText(["member"]);
  await expect(row(theirs, "type")).toBeVisible();
  // People is the owner's: a member's Settings has no row for it, and its address opens nothing.
  await (await openMenu(theirs)).getByRole("button", { name: "Settings", exact: true }).click();
  await expect(theirs.locator("[data-settings-row]")).toHaveText([/Integrations/]);
  await theirs.goto(`${address}/admin.html?layout=canvas&settings=people`);
  await expect(bar(theirs)).toBeVisible();
  await expect(theirs.locator("[data-settings-page]")).toHaveCount(0);
  await shot(theirs, "accounts-4-member");
  // They write a draft, and send it to the owner: the orchestrator's call, Dec 11, B. Their own copy stays.
  await write(theirs);
  await expect(button(theirs, "Convert")).toHaveCount(0);
  await button(theirs, "Send to owner").click();
  await expect(theirs.getByRole("status")).toContainText("stale is sent to the owner, who may change it and convert it. Your copy stays here.");
  await expect(row(theirs, "stale")).toContainText("Sent to the owner");
  expect(gitHub.messages()).toHaveLength(1);
  // The owner sees it, with who sent it, takes it as a draft of their own, and converts it by the one press.
  await button(page, "Back to Rules").click();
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
  await inSettings(page, "people");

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
  await inSettings(page, "people");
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
  // One more by someone else. A race takes everyone's, so it names whose repo they are on, and never says they are the reader's own.
  await made.db.query(`insert into "lines_labels" ("rule", "subject", "label", "by") values ('has-proof', 'public-org/history#2', $1, 'mallory')`, [options[1]]);
  // The server's own answer, with a model to pick, and the cost held back until its words have been read.
  let go = () => {};
  const held = new Promise<void>((done) => (go = done));
  await page.route("**/eve/v1/lines/race*", async (r) => {
    if (r.request().method() !== "POST") return r.fulfill({ json: { ...(await (await r.fetch()).json()), models: [{ id: "made-up/swift-1", usdPerInputToken: 1e-7, usdPerCall: 0, zeroDataRetention: "all" }] } });
    await held;
    return r.fulfill({ status: 503, json: { why: "Made up: no answer." } });
  });
  await panel.getByRole("button", { name: "Close", exact: true }).click();
  await row(page, "has-proof").getByRole("button", { name: "Race", exact: true }).click();
  const race = row(page, "has-proof").locator("[data-race-panel]");
  const cases = race.getByRole("combobox", { name: "Cases" });
  await expect(cases.locator("option").first()).toHaveText("Labels on public-org/history, 2 cases");
  await expect(cases).toHaveValue("labels");
  await race.getByRole("checkbox").first().check();
  await race.getByRole("button", { name: "See the cost" }).click();
  await expect(race.locator("[data-cost-wait]").getByRole("status")).toContainText("Reading the labels on public-org/history, to count the cases.");
  await shot(page, "race-from-labels");
  go();
  await expect(race).toContainText("Made up: no answer");
});

// Nate's look, Dec 16: "When i hit label cases, the bug was the output." An issue that is itself a bug report, with an error and a
// stack, read as Lines' own error. Each issue is now framed as the issue to label, its markdown read, apart from the question.
const STACK = Array.from({ length: 20 }, (_, i) => `    at frame${i} (file:///var/task/_libs/eve${i}.mjs:${i + 1}:13)`).join("\n");
test("an issue that is itself a bug report, with an error and a stack, reads as the issue to label, light and dark", async ({ page }) => {
  firstIssue = { title: "JustBashSandbox.environment() fails on Vercel since 1.12.0", body: `## Summary\n\nA Next.js app using \`withEve\` works on eve 1.11.0.\n\n## Error\n\n\`\`\`\nError: Cannot find module 'eve'\nRequire stack:\n${STACK}\n\`\`\`\n\n## By version\n\n- 1.11.0: works.\n- 1.12.0: every request fails.` };
  await signIn(page);
  await inRules(page);
  await row(page, "has-proof").getByRole("button", { name: "Label cases" }).click();
  const panel = row(page, "has-proof").locator("[data-label-panel]");
  const issue = panel.locator("[data-label-issue]");
  await expect(issue.locator("[data-issue-from]")).toHaveText("Closed issue #1 of public-org/history, as its author wrote it");
  await expect(issue.getByRole("link", { name: firstIssue.title })).toHaveAttribute("href", "https://github.com/public-org/history/issues/1");
  // Its markdown, read: headings as headings, the error and its stack as code, and the stack folded.
  const body = issue.locator("[data-issue-body]");
  await expect(body).toContainText("Summary");
  await expect(body).not.toContainText("## Summary");
  await expect(body.locator("[data-issue-code]")).toContainText("Error: Cannot find module 'eve'");
  await expect(body.locator("[data-issue-code]")).not.toContainText("frame19");
  await expect(body.locator("li")).toHaveCount(2);
  // The question and the answers are the panel's, never inside the issue.
  await expect(issue.locator("[data-label-question], [data-label-answers]")).toHaveCount(0);
  await expect(panel.locator("[data-label-question]")).toBeVisible();
  // A window tall enough to hold the panel whole, for the pictures.
  await page.setViewportSize({ width: 1280, height: 2000 });
  await panel.scrollIntoViewIfNeeded();
  for (const scheme of ["light", "dark"] as const) {
    await page.emulateMedia({ colorScheme: scheme });
    // The panel itself, whole, for Nate's next look.
    if (SHOTS) await panel.screenshot({ path: join(SHOTS, `label-issue-${scheme}.png`) });
  }
  await body.getByRole("button", { name: "Show all 22 lines" }).click();
  await expect(body.locator("[data-issue-code]")).toContainText("frame19");
});

// Nate's shell order, Dec 16. Part 1: every rule in the repo is a record, so right click offers Pin and Add a note; a pin shows in
// the rail and survives a reload; a rule opened three times shows in Suggested; a note shows on its row and under Kept.
test("a rule's row is its record: Pin to the rail, Suggested, and a note on its row and under Kept", async ({ page }) => {
  await signIn(page);
  await inRules(page);
  const typeRow = row(page, "type");
  await typeRow.click({ button: "right" });
  const menu = page.getByRole("menu");
  for (const name of ["Open", "Pin to the rail", "Add to the tray", "Add a note"]) await expect(menu.getByRole("menuitem", { name, exact: true })).toBeVisible();
  await menu.getByRole("menuitem", { name: "Pin to the rail", exact: true }).click();
  const pinned = page.getByRole("region", { name: "Pinned" });
  await expect(pinned).toContainText("type");
  // Off any row it is Rules itself, before a row and after one: what was pressed last is never taken for it. Then a row's words, and its name.
  const named = async (at: import("@playwright/test").Locator, of: string) => {
    await at.click({ button: "right" });
    await expect(page.getByRole("menu", { name: `The menu for ${of}` })).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(page.getByRole("menu")).toHaveCount(0);
  };
  const count = page.locator("[data-rules-count]");
  await named(count, "Rules");
  await named(typeRow.locator("p").first(), "type");
  await named(typeRow.locator("[data-mention]"), "type");
  await named(count, "Rules");
  // Open, off the name, opens the rule's own float, once.
  await typeRow.locator("p").first().click({ button: "right" });
  await page.getByRole("menu").getByRole("menuitem", { name: "Open", exact: true }).click();
  await expect(page.getByRole("dialog")).toHaveCount(1);
  await expect(page.getByRole("dialog")).toContainText("type");
  await page.keyboard.press("Escape");
  await page.reload();
  await expect(page.getByRole("region", { name: "Pinned" })).toContainText("type");
  // Opened three times: Suggested names it.
  for (let i = 0; i < 3; i++) {
    await row(page, "area").click({ button: "right" });
    await page.getByRole("menu").getByRole("menuitem", { name: "Open", exact: true }).click();
    await page.keyboard.press("Escape");
  }
  // What is open now is in reach, so the base leaves it out of Suggested. A float closes when another opens: open type.
  await row(page, "type").click({ button: "right" });
  await page.getByRole("menu").getByRole("menuitem", { name: "Open", exact: true }).click();
  await expect(page.getByRole("region", { name: "Suggested" })).toContainText("area");
  // A note, on its row and under Kept.
  await row(page, "priority").click({ button: "right" });
  await page.getByRole("menu").getByRole("menuitem", { name: "Add a note", exact: true }).click();
  await page.getByLabel("The note").fill("Ask Dana about urgent.");
  await page.keyboard.press("Escape");
  await expect(row(page, "priority").getByRole("button", { name: "Has a note: Ask Dana about urgent." })).toBeVisible();
  // Kept, in the side pane: open it, then its Kept tab.
  await page.getByRole("button", { name: /^Open the pane\./ }).click();
  await page.getByRole("tab", { name: "Kept" }).click();
  await expect(page.locator("[data-kept]")).toContainText("Ask Dana about urgent.");
  for (const scheme of ["light", "dark"] as const) {
    await page.emulateMedia({ colorScheme: scheme });
    await shot(page, `shell-1-marked-${scheme}`);
  }
});

// Part 5: notes, pins and Suggested follow the person, in Nate's "now" order of Dec 17, seen by the person alone (dec17-notes-who).
test("pins, notes and Suggested follow the person to another device, are theirs alone, and Forget what I kept here clears them; light and dark", async ({ browser }) => {
  test.setTimeout(90_000);
  const device = async (who = owner, id = 7) => {
    signsInAs(who, id);
    const page = await (await browser.newContext()).newPage();
    await signIn(page);
    await inRules(page);
    return page;
  };
  const one = await device();
  await row(one, "type").click({ button: "right" });
  await one.getByRole("menu").getByRole("menuitem", { name: "Pin to the rail", exact: true }).click();
  await row(one, "priority").click({ button: "right" });
  await one.getByRole("menu").getByRole("menuitem", { name: "Add a note", exact: true }).click();
  await one.getByLabel("The note").fill("A made-up note that follows me.");
  await one.keyboard.press("Escape");
  for (let i = 0; i < 3; i++) {
    await row(one, "area").click({ button: "right" });
    await one.getByRole("menu").getByRole("menuitem", { name: "Open", exact: true }).click();
    await one.keyboard.press("Escape");
  }
  // Kept on the server under their own account, each kind once it is written.
  await expect.poll(async () => (await made.db.query(`select "what" from "lines_kept" order by "what"`)).rows.map((r: any) => r.what), { timeout: 10_000 }).toEqual(["notes", "pins", "usage"]);
  await one.context().close();
  // Another device, a browser that holds nothing of theirs: the same pin, note and Suggested.
  const two = await device();
  await expect(two.getByRole("region", { name: "Pinned" })).toContainText("type");
  await expect(two.getByRole("region", { name: "Suggested" })).toContainText("area");
  await expect(row(two, "priority").getByRole("button", { name: "Has a note: A made-up note that follows me." })).toBeVisible();
  // Theirs alone: another admin, on their own device, sees none of it.
  const ana = await device("ana", 8);
  await expect(ana.getByRole("region", { name: "Pinned" })).not.toContainText("type");
  await expect(row(ana, "priority").getByRole("button", { name: /^Has a note/ })).toHaveCount(0);
  await ana.context().close();
  // Forget what I kept here, in Integrations: asked once more, then gone, on the server and here.
  await inSettings(two, "integrations");
  const kept = two.locator("[data-kept-here]");
  await expect(kept).toContainText("Only you see them.");
  for (const scheme of ["light", "dark"] as const) {
    await two.emulateMedia({ colorScheme: scheme });
    await shot(two, `shell-5-kept-${scheme}`);
  }
  await two.emulateMedia({ colorScheme: "light" });
  await kept.getByRole("button", { name: "Forget what I kept here" }).click();
  await expect(kept).toContainText("It cannot be undone.");
  await shot(two, "shell-5-forget-asks");
  // Forget reloads the page when it is done: wait for that, so nothing else navigates over it.
  const reloaded = two.waitForEvent("load");
  await kept.getByRole("button", { name: "Forget it all" }).click();
  await reloaded;
  await expect.poll(async () => (await made.db.query(`select count(*)::int as n from "lines_kept"`)).rows[0].n, { timeout: 10_000 }).toBe(0);
  await inRules(two);
  await expect(two.getByRole("region", { name: "Pinned" })).not.toContainText("type");
  await expect(row(two, "priority").getByRole("button", { name: /^Has a note/ })).toHaveCount(0);
  await two.context().close();
});

test("Forget what I kept here takes Done, Later and first out of this browser", async ({ browser }) => {
  const page = await ownerWithOneWaiting(browser);
  const card = page.locator('[data-card^="waiting-"]').first();
  const marks = () => page.evaluate(() => Object.keys(localStorage).filter((k) => k.startsWith("wx.lines.brief.")).length);
  await page.goto(`${address}/admin.html?layout=brief`);
  await card.getByRole("button", { name: "Done", exact: true }).click();
  await expect.poll(marks).toBe(1);
  await page.goto(`${address}/admin.html?layout=canvas&settings=integrations`);
  await button(page, "Forget what I kept here").click();
  const reloaded = page.waitForEvent("load");
  await button(page, "Forget it all").click();
  await reloaded;
  expect(await marks()).toBe(0);
  await page.goto(`${address}/admin.html?layout=brief`);
  await expect(card).toBeVisible();
  await expect(card).not.toHaveAttribute("data-receipt", "");
  await page.context().close();
});

// Part 6: comments, in Nate's "now" order of Dec 17: each rule's channel, read by anyone signed in; a line that names a person in
// their Needs you; new lines landing live, by polling; and a removed person's lines staying, named as they were.
test("drafts kept before a change in how a name is written are there after it, and another account's on the same browser are not", async ({ page }) => {
  signsInAs("ana", 8);
  await signIn(page);
  await inRules(page);
  // Someone with no GitHub, whose name is an address: their signer had it, and the browser kept their drafts under the whole signer.
  const id = await rowId("ana");
  await made.db.query(`update "lines_user" set "name" = 'ana@at-google.example', "login" = null, "githubId" = null, "role" = 'member' where "id" = $1`, [id]);
  const old = `lines:${id} ana at-google.example`;
  const kept = (rule: string) => JSON.stringify([{ key: `k-${rule}`, rule: { ...DRAFT, id: rule }, labels: null, savedAt: "2026-12-19T10:00:00Z" }]);
  await page.evaluate(([a, b, mine, theirs]) => {
    localStorage.setItem(`wx.lines.ruleset-drafts.${a}`, mine!);
    localStorage.setItem(`wx.lines.ruleset-drafts.${b}`, theirs!);
  }, [old, "lines:someoneElse1 ana at-google.example", kept("has-steps"), kept("not-mine")]);
  await inRules(page);
  await expect(row(page, "has-steps")).toBeVisible();
  await expect(row(page, "not-mine")).toHaveCount(0);
  expect(await page.evaluate((k) => localStorage.getItem(k), `wx.lines.ruleset-drafts.${old}`)).toContain("has-steps");
  // Deleted, it stays deleted, though the older copy is there.
  await page.evaluate((k) => localStorage.setItem(k, "[]"), `wx.lines.ruleset-drafts.lines:${id} Lines account`);
  await inRules(page);
  await expect(row(page, "type")).toBeVisible();
  await expect(row(page, "has-steps")).toHaveCount(0);
});

test("a rule's comments: the owner names a member, it is in their Needs you, their reply lands live, and a removed member's lines stay; light, dark, and a phone", async ({ browser }) => {
  test.setTimeout(120_000);
  const writes = gitHub.messages().length;
  // mallory makes an account, and is let in as a member.
  const theirs = await (await browser.newContext()).newPage();
  signsInAs("mallory", 9);
  await theirs.goto(`${address}/admin.html`);
  await button(theirs, "Create an account").click();
  await expect(theirs.getByRole("heading", { name: "Your account is made" })).toBeVisible();
  await made.db.query(`update "lines_user" set "role" = 'member' where "login" = 'mallory'`);
  const channelOf = async (page: Page, id: string) => {
    // Floats are kept across a reload: a channel already open is the one to use.
    const open = page.locator("[data-talk-words]").first();
    if (await open.isVisible()) return open;
    // A channel with lines has the base's speech mark on its row; one with none opens from its float's foot.
    const mark = page.getByRole("button", { name: new RegExp(`^Open the channel on ${id}\\b`) }).first();
    if (await mark.isVisible()) {
      await mark.click();
      return page.locator("[data-talk-words]").first();
    }
    await row(page, id).click({ button: "right" });
    await page.getByRole("menu").getByRole("menuitem", { name: "Open", exact: true }).click();
    await page.getByRole("button", { name: "Open its channel" }).first().click();
    return page.locator("[data-talk-words]").first();
  };
  // The owner says a line on type, naming mallory by @.
  const page = await (await browser.newContext()).newPage();
  signsInAs(owner, 7);
  await signIn(page);
  await inRules(page);
  const box = await channelOf(page, "type");
  await box.fill("Have a look at the bug option, ");
  await box.pressSequentially("@mall");
  await page.getByRole("listbox", { name: "People to name" }).getByRole("option").filter({ hasText: "mallory" }).first().click();
  await box.press("Enter");
  await expect(page.locator("[data-line]").filter({ hasText: "Have a look at the bug option" })).toBeVisible();
  // It is in mallory's Needs you.
  signsInAs("mallory", 9);
  await theirs.goto(`${address}/admin.html`);
  await expect(theirs.getByText("Have a look at the bug option").first()).toBeVisible({ timeout: 15_000 });
  await shot(theirs, "shell-6-needs-you");
  // mallory answers on type's channel, and it lands live in the owner's open channel, by polling.
  await inRules(theirs);
  const theirBox = await channelOf(theirs, "type");
  await theirBox.fill("On it, made-up reply.");
  await theirBox.press("Enter");
  await expect(page.locator("[data-line]").filter({ hasText: "On it, made-up reply." })).toBeVisible({ timeout: 15_000 });
  for (const scheme of ["light", "dark"] as const) {
    await page.emulateMedia({ colorScheme: scheme });
    await shot(page, `shell-6-channel-${scheme}`);
  }
  await page.emulateMedia({ colorScheme: "light" });
  // A phone: the channel is there, and no line is wider than the screen.
  await theirs.setViewportSize({ width: 390, height: 844 });
  await expect(theirs.locator("[data-line]")).toHaveCount(2);
  for (const l of await theirs.locator("[data-line]").all()) expect(await l.evaluate((el) => el.scrollWidth <= el.clientWidth + 1)).toBe(true);
  // The frames are taken once the sheet has settled: one taken as the screen turned narrow caught the base's float still fading in,
  // and looked see-through. At rest it is solid, light and dark.
  for (const scheme of ["light", "dark"] as const) {
    await theirs.emulateMedia({ colorScheme: scheme });
    await theirs.waitForFunction(() => document.getAnimations().every((a) => a.playState !== "running"), null, { timeout: 10_000 });
    await shot(theirs, scheme === "light" ? "shell-6-channel-phone" : "shell-6-channel-phone-dark");
  }
  await theirs.context().close();
  // The owner removes mallory. Their line stays, named as it was.
  await made.db.query(`delete from "lines_user" where "login" = 'mallory'`);
  await page.reload();
  await inRules(page);
  await channelOf(page, "type");
  await expect(page.locator("[data-line]").filter({ hasText: "On it, made-up reply." })).toContainText("mallory");
  // Nothing went to GitHub: comments are Lines' own.
  expect(gitHub.messages().length).toBe(writes);
  await page.context().close();
});

// Nate's Pick 2 of Dec 20: "The terminal app may read my hosted Lines by an Allow in the browser, with a grant that only reads. It cannot
// ask a rule, give a yes, or change anything. It ends in Settings, Integrations."
test("an application that only reads: the Allow page says what it sees, what it cannot do and what it costs; it reads; and Disconnect in Settings ends it at the next read", async ({ browser }) => {
  test.setTimeout(90_000);
  const resource = `${address}/eve/v1/lines/read`;
  const asked = (more: Record<string, string> = {}) =>
    `${address}/eve/v1/lines/auth/oauth2/authorize?${new URLSearchParams({ response_type: "code", client_id: APP_ID, redirect_uri: AGENT_BACK, code_challenge: "E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM", code_challenge_method: "S256", scope: "lines.read offline_access", state: "s1", resource, ...more })}`;
  const page = await (await browser.newContext()).newPage();
  let landed = "";
  await page.route("http://localhost:53123/**", async (r) => {
    landed = r.request().url();
    await r.fulfill({ body: "The terminal app got its code." });
  });
  await page.goto(asked());
  await button(page, "Sign in with GitHub").click();
  const allow = page.locator("[data-allow]");
  const words = [
    "Lines in the terminal asks to read your Lines: the rules that are on, the last Brief, and every ask made here, but never what was asked.",
    "It cannot ask a rule, give a yes, or change anything.",
    "Any program on this computer can use that name. Allow only if you just opened Lines in your terminal.",
    "Allow sends access to this computer, to the application that opened this page.",
    "Reading spends nothing from the owner's AI Gateway. While it reads, it uses this Lines' hosting and database. It stops by itself after 5 minutes with nothing new. It asks you again here each time it connects anew, such as on another computer. Disconnect, in Settings, Integrations, ends it on all of them.",
  ];
  await expect(page.getByRole("heading", { name: "Allow an application to read" })).toBeVisible({ timeout: 15_000 });
  for (const w of words) await expect(allow).toContainText(w);
  await expect(allow).not.toContainText(/agent|own word for itself|It came from/i);
  await expect(allow.locator("[data-not-ours]")).toHaveCount(0);
  agentFetches = [];
  for (const [size, viewport] of [["wide", { width: 1280, height: 800 }], ["phone", { width: 390, height: 844 }]] as const)
    for (const scheme of ["light", "dark"] as const) {
      await page.setViewportSize(viewport);
      await page.emulateMedia({ colorScheme: scheme });
      await page.reload();
      await expect(allow).toContainText(words[0]!);
      await expect(allow.getByRole("button", { name: "Don't allow" })).toBeInViewport();
      expect(await allow.evaluate((el) => el.scrollWidth <= el.clientWidth + 1)).toBe(true);
      await shot(page, `read-1-allow-${size}-${scheme}`);
    }
  await page.setViewportSize({ width: 1280, height: 800 });
  await allow.getByRole("button", { name: "Allow", exact: true }).click();
  await expect.poll(() => landed, { timeout: 15_000 }).toContain("code=");
  const form = new URLSearchParams({ grant_type: "authorization_code", code: new URL(landed).searchParams.get("code")!, redirect_uri: AGENT_BACK, client_id: APP_ID, code_verifier: "dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk", resource });
  const { access_token } = (await (await realFetch(`${address}/eve/v1/lines/auth/oauth2/token`, { method: "POST", body: form })).json()) as { access_token: string };
  const reads = async () => (await realFetch(`${resource}/rules`, { headers: { authorization: `Bearer ${access_token}` } })).status;
  expect(await reads()).toBe(200);
  expect(agentFetches, "no file is fetched for it").toEqual([]);
  // Something else asked for in its name: refused on a page of its own.
  await page.goto(asked({ scope: "lines.ask offline_access", resource: `${address}/eve/v1/mcp` }));
  await expect(page.getByText("Lines in the terminal only reads, and this request in its name asked for something else, so Lines gave nothing.")).toBeVisible();
  await shot(page, "read-2-only-reads-wide-dark");
  // Another application may read too, by a file of its own. It calls itself the same, and the page says where that name came from.
  await page.goto(asked({ client_id: READER_ID }));
  await expect(allow).toContainText("That name is the application's own word for itself. It came from app.example.", { timeout: 15_000 });
  await expect(allow).not.toContainText(/Any program on this computer|stops by itself/);
  await expect(allow).toContainText("It may read as often as it likes until you disconnect it.");
  await expect(allow.locator(":scope > *").first()).toHaveText("This is not Lines' own terminal app. It only uses the same name.");
  await expect(allow.getByRole("button", { name: "Allow", exact: true })).toBeEnabled();
  for (const [size, viewport] of [["wide", { width: 1280, height: 800 }], ["phone", { width: 390, height: 844 }]] as const)
    for (const scheme of ["light", "dark"] as const) {
      await page.setViewportSize(viewport);
      await page.emulateMedia({ colorScheme: scheme });
      await page.reload();
      await expect(allow.locator("[data-not-ours]")).toBeInViewport();
      await expect(allow.getByRole("button", { name: "Don't allow" })).toBeInViewport();
      expect(await allow.evaluate((el) => el.scrollWidth <= el.clientWidth + 1)).toBe(true);
      await shot(page, `read-5-another-${size}-${scheme}`);
    }
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto(`${address}/admin.html?layout=canvas`);
  await expect(bar(page)).toBeVisible();
  await inSettings(page, "integrations");
  const panel = page.locator("[data-applications]");
  const mine = panel.locator(`[data-application="${APP_ID}"]`);
  await expect(mine).toContainText(/Lines in the terminal\s*only reads/);
  await expect(mine).toContainText(/You allowed it \w+ \d+, /);
  await expect(mine).toContainText("It only reads. It cannot ask a rule, give a yes, or change anything. It asks you again each time it connects anew, such as on another computer. Disconnect ends it on all of them.");
  await expect(mine).not.toContainText("Named by");
  await expect(mine).not.toContainText("It has not asked yet.");
  for (const [size, viewport] of [["wide", { width: 1280, height: 800 }], ["phone", { width: 390, height: 844 }]] as const)
    for (const scheme of ["light", "dark"] as const) {
      await page.setViewportSize(viewport);
      await page.emulateMedia({ colorScheme: scheme });
      await mine.scrollIntoViewIfNeeded();
      await shot(page, `read-3-settings-${size}-${scheme}`);
    }
  await page.setViewportSize({ width: 1280, height: 800 });
  await panel.getByRole("button", { name: "Disconnect Lines in the terminal" }).click();
  await expect(mine).toContainText("If you disconnect it, its next read is refused.");
  await shot(page, "read-4-disconnect-wide-light");
  expect(await reads()).toBe(200);
  await panel.getByRole("button", { name: "Disconnect it" }).click();
  await expect(panel).toContainText("Nothing is connected.");
  expect(await reads()).toBe(401);
  await page.context().close();
});

// The terminal app opens /admin.html?sign=<rule>. Signed out, the person signs in first and comes back to it, once.
test("an address that opens a rule to sign is kept across a sign-in, opens that rule, and is not asked again", async ({ page }) => {
  await page.goto(`${address}/admin.html?sign=type`);
  await expect(button(page, "Sign in with GitHub")).toBeVisible();
  expect(new URL(page.url()).search).toBe("");
  await button(page, "Sign in with GitHub").click();
  await expect(row(page, "type").locator("[data-race-panel]")).toBeInViewport({ timeout: 15_000 });
  expect(new URL(page.url()).search).not.toContain("sign");
  await page.reload();
  await expect(page.locator("[data-ruleset]:not([data-reading])")).toBeVisible();
  await expect(page.locator("[data-race-panel]")).toHaveCount(0);
});

// G2 redone: an agent asks to connect. Signed out, the person signs in first and comes back to the same request; the Allow page names
// the agent as it names itself, where it came from, and where its access goes; Allow sends the code to the agent; Integrations lists
// it, and Disconnect ends it.
test("an agent connects: sign in first and come back, Allow, it is listed in Integrations, and Disconnect ends it; light, dark, and a phone", async ({ browser }) => {
  test.setTimeout(90_000);
  agentFetches = [];
  const resource = `${address}/eve/v1/mcp`;
  const authorize = `${address}/eve/v1/lines/auth/oauth2/authorize?${new URLSearchParams({ response_type: "code", client_id: AGENT_ID, redirect_uri: AGENT_BACK, code_challenge: "E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM", code_challenge_method: "S256", scope: "lines.ask offline_access", state: "s1", resource, prompt: "consent" })}`;
  const page = await (await browser.newContext()).newPage();
  let landed = "";
  await page.route("http://localhost:53123/**", async (r) => {
    landed = r.request().url();
    await r.fulfill({ body: "The made-up agent got its code." });
  });
  // Signed out: sent to sign in, and nothing fetched for a stranger.
  await page.goto(authorize);
  await expect(page.getByRole("heading", { name: "Sign in to Lines" })).toBeVisible();
  expect(agentFetches).toEqual([]);
  signsInAs(owner, 7);
  await button(page, "Sign in with GitHub").click();
  // Back to the same request, then the Allow page.
  const allow = page.locator("[data-allow]");
  await expect(allow).toContainText("Made-up Agent asks to use your Lines", { timeout: 15_000 });
  await expect(allow).toContainText("That name is the agent's own word for itself. It came from agent.example.");
  await expect(allow).toContainText("Allow sends access to this computer");
  await expect(allow.locator("[data-allow-who]")).toHaveText(`Signed in as ${owner}.`);
  expect(agentFetches).toEqual([AGENT_ID]);
  // A page on its own reads light or dark as it loads, so each is loaded in its own.
  for (const scheme of ["light", "dark"] as const) {
    await page.emulateMedia({ colorScheme: scheme });
    await page.reload();
    await expect(allow).toContainText("Made-up Agent asks to use your Lines");
    await shot(page, `g2-allow-${scheme}`);
  }
  await page.emulateMedia({ colorScheme: "light" });
  await page.reload();
  await expect(allow).toContainText("Made-up Agent asks to use your Lines");
  await page.setViewportSize({ width: 390, height: 844 });
  expect(await allow.evaluate((el) => el.scrollWidth <= el.clientWidth + 1)).toBe(true);
  await shot(page, "g2-allow-phone");
  await page.setViewportSize({ width: 1280, height: 720 });
  await allow.getByRole("button", { name: "Allow", exact: true }).click();
  await expect.poll(() => landed, { timeout: 15_000 }).toContain("code=");
  expect(new URL(landed).searchParams.get("state")).toBe("s1");
  // It connects anew while that Allow stands, and does not ask for the page: the page is shown, and no code is sent without a press.
  landed = "";
  const anew = new URL(authorize);
  anew.searchParams.delete("prompt");
  await page.goto(anew.href);
  await expect(allow).toContainText("Made-up Agent asks to use your Lines");
  expect(landed).toBe("");
  // Applications lists it; Disconnect asks once more, then ends it.
  await page.goto(`${address}/admin.html?layout=canvas`);
  await expect(bar(page)).toBeVisible();
  await inSettings(page, "integrations");
  const panel = page.locator("[data-applications]");
  await expect(panel.locator(`[data-application="${AGENT_ID}"]`)).toContainText(/Made-up Agent\s*signed in/);
  await expect(panel.locator(`[data-application="${AGENT_ID}"]`)).toContainText("It has not asked yet.");
  await panel.scrollIntoViewIfNeeded();
  for (const scheme of ["light", "dark"] as const) {
    await page.emulateMedia({ colorScheme: scheme });
    await shot(page, `g2-agents-${scheme}`);
  }
  await page.emulateMedia({ colorScheme: "light" });
  await panel.getByRole("button", { name: "Disconnect Made-up Agent" }).click();
  await panel.getByRole("button", { name: "Disconnect it" }).click();
  await expect(panel).toContainText("Nothing is connected.");
  expect((await made.db.query(`select * from "lines_oauth_consent"`)).rows).toEqual([]);
  await page.context().close();
  // Dec 18, in production: authorize showed {"redirect":true,"url":...} as text, where a request said it was a script's (sec-fetch-mode
  // cors, or accept naming JSON). Here a hop on the way adds both to every authorize request, and the Allow page still comes, and Allow
  // still sends the code.
  const odd = await (await browser.newContext()).newPage();
  let oddLanded = "";
  await odd.route("http://localhost:53123/**", async (r) => {
    oddLanded = r.request().url();
    await r.fulfill({ body: "The made-up agent got its code." });
  });
  await odd.route("**/eve/v1/lines/auth/oauth2/authorize**", (r) => r.continue({ headers: { ...r.request().headers(), accept: "application/json", "sec-fetch-mode": "cors" } }));
  signsInAs(owner, 7);
  await signIn(odd);
  await odd.goto(authorize);
  const oddAllow = odd.locator("[data-allow]");
  await expect(oddAllow).toContainText("Made-up Agent asks to use your Lines", { timeout: 15_000 });
  await expect(odd.locator("body")).not.toContainText('"redirect"');
  await oddAllow.getByRole("button", { name: "Allow", exact: true }).click();
  await expect.poll(() => oddLanded, { timeout: 15_000 }).toContain("code=");
  await odd.context().close();
});

// Applications, Phase J, by Nate's order of Dec 19, items 7 to 9. The page, the server and the key plugin are the real ones; the ask itself
// is the ask tool's, in agents/brief, so here its three calls are made as it makes them, with no model.
const applications = (page: Page) => page.locator("[data-applications]");
/** The step's own Back: the bar at the top of the app has one too. */
const back = (page: Page) => applications(page).getByRole("button", { name: "Back", exact: true });
const account = async (page: Page) => {
  await page.goto(`${address}/admin.html?layout=canvas`);
  await expect(bar(page)).toBeVisible();
  await inSettings(page, "integrations");
  await expect(applications(page)).toContainText(/Nothing is connected\.|Disconnect/);
};
/** One ask by a key, as the ask tool makes it: who it is, whether it may, and the row kept. Null: let in by no one. */
const asks = async (key: string, more: Partial<Asked> = {}) => {
  const outside = { env, auth: () => auth, pool: thePool };
  const who = await keyCaller(new Request(address + KEY_MCP_PATH, { method: "POST", headers: { authorization: `Bearer ${key}` } }), outside, keyCallerDeps(outside)!);
  if (!who) return null;
  const connection = { way: "key", id: who.keyId, userId: who.userId, name: who.name } as const;
  const { may, firstStop } = await mayAsk(thePool(), connection);
  if (!may) {
    if (firstStop) await keepAsk(thePool(), connection, { rule: "is-bug", model: null, outcome: "stopped", costUsd: 0 });
    return "stopped";
  }
  await keepAsk(thePool(), connection, { rule: "is-bug", model: "made/up-1", outcome: "sure", costUsd: 0.000036, ...more });
  return "answered";
};
const keyIn = async (page: Page) => /lines_[A-Za-z]{64}/.exec((await applications(page).locator("[data-block]").textContent()) ?? "")?.[0] ?? "";
const makesKey = async (page: Page, app = "claude-code") => {
  await button(page, "Connect an application").click();
  await applications(page).locator(`[data-pick="${app}"]`).click();
  await button(page, "Create its key").click();
  await expect(applications(page).locator("[data-block]")).toBeVisible();
  return keyIn(page);
};
const rowId = async (login: string) => String(((await made.db.query(`select "id" from "lines_user" where "login" = $1`, [login])).rows[0] as { id: string }).id);

test("by keyboard alone: pick Claude Code, name it, copy its one block, and the page says Connected when it first asks; then Disconnect", async ({ browser }) => {
  const context = await browser.newContext({ permissions: ["clipboard-read", "clipboard-write"] });
  const page = await context.newPage();
  const said: string[] = [];
  page.on("console", (m) => said.push(m.text()));
  await signIn(page);
  await account(page);
  const panel = applications(page);
  await button(page, "Connect an application").focus();
  await page.keyboard.press("Enter");
  // The focus goes with each step, to its heading.
  await expect(panel.getByRole("heading", { name: "What are you connecting?" })).toBeFocused();
  await expect(panel.locator("[data-pick]")).toHaveText([/Claude Code\s*a key/, /Codex\s*signs in/, /A script or a server\s*a key/, /Something else\s*not tried here yet/]);
  await page.keyboard.press("Tab");
  await page.keyboard.press("Tab");
  await expect(panel.locator('[data-pick="claude-code"]')).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(panel.getByRole("heading", { name: "Claude Code a key" })).toBeFocused();
  await page.keyboard.press("Tab");
  await page.keyboard.press("Tab");
  await expect(panel.getByLabel("Name it, so you know it later.")).toBeFocused();
  await expect(panel.getByLabel("Name it, so you know it later.")).toHaveValue("Claude Code, laptop");
  await page.keyboard.press("Enter");
  await expect(panel).toContainText("Claude Code, laptop: its key is in this. It is shown this once.");
  const key = await keyIn(page);
  expect(key).not.toBe("");
  await expect(panel.locator("[data-block]")).toHaveText(`claude mcp add --transport http --scope user lines-key ${address}/eve/v1/mcp-key --header "Authorization: Bearer ${key}"`);
  await expect(panel).toContainText('Open a new Claude Code session and say: Use lines-key to ask is-bug about this issue: "The export button does nothing."');
  await page.keyboard.press("Tab");
  await page.keyboard.press("Tab");
  await expect(button(page, "Copy")).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(button(page, "Copied")).toBeVisible();
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(await panel.locator("[data-block]").textContent());
  // What a screen reader hears is one line, there before its words change.
  const status = panel.getByRole("status");
  await expect(status).toHaveText("Waiting for its first ask.");
  const line = await status.elementHandle();
  expect(await asks(key)).toBe("answered");
  await expect(status).toHaveText("Connected. It asked is-bug.", { timeout: 10_000 });
  expect(await line!.evaluate((e) => e.isConnected)).toBe(true);
  // The key has gone from the page, and the keyboard is on Done.
  expect(await page.content()).not.toContain(key.slice(10));
  await expect(button(page, "Done")).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(button(page, "Connect an application")).toBeFocused();
  const mine = panel.locator('[data-way="key"]');
  await expect(mine).toContainText(/Claude Code, laptop.*lines_/);
  await expect(mine).toContainText(/Last asked is-bug, .+ 1 ask, \$0\.000036\./);
  // Nor is it in the address, the log, or anything the browser keeps.
  const keptHere = await page.evaluate(async () => JSON.stringify([location.href, { ...localStorage }, { ...sessionStorage }, document.cookie, history.state, await indexedDB.databases()]));
  expect(keptHere + said.join()).not.toContain(key.slice(10));
  // Disconnect asks once more, with the keyboard on the way back; then the next ask is refused.
  await mine.getByRole("button", { name: "Disconnect Claude Code, laptop" }).focus();
  await page.keyboard.press("Enter");
  await expect(button(page, "Keep it")).toBeFocused();
  await expect(mine).toContainText("If you disconnect it, its next ask is refused.");
  await page.keyboard.press("Enter");
  await expect(mine.getByRole("button", { name: "Disconnect Claude Code, laptop" })).toBeFocused();
  await page.keyboard.press("Enter");
  await page.keyboard.press("Shift+Tab");
  await page.keyboard.press("Enter");
  await expect(panel).toContainText("Nothing is connected.");
  expect(await asks(key)).toBe(null);
  await context.close();
});

test("a key that is shown is never lost without a word: Back, Sign in instead, People, the way back and Sign out each ask first, and Stay here keeps the very same key", async ({ page }) => {
  await signIn(page);
  await account(page);
  const panel = applications(page);
  const key = await makesKey(page);
  for (const away of ["Back", "Sign in instead", "People", "Back to Rules", "Sign out"]) {
    await (away === "Back" ? back(page).click() : away === "People" ? page.locator('[data-settings-row="people"]').click() : away === "Sign out" ? signOut(page) : button(page, away).click());
    await expect(panel.locator("[data-leaving]"), away).toContainText("This key is shown only now. If you leave, it stays in your list, but you cannot see it again.");
    await expect(panel.locator("[data-block]")).toBeHidden();
    await button(page, "Stay here").click();
    expect(await keyIn(page), away).toBe(key);
  }
  // It connects while it asks: there is nothing left to lose.
  await back(page).click();
  await asks(key);
  await expect(panel.getByRole("status")).toHaveText("Connected. It asked is-bug.", { timeout: 10_000 });
  await button(page, "Done").click();
  // Leave goes where it was asked to, and the key stays in the list, unseen.
  const second = await makesKey(page);
  await expect(panel).toContainText("Claude Code, laptop 2: its key is in this.");
  await button(page, "Back to Rules").click();
  await button(page, "Leave").click();
  await expect(panel).toHaveCount(0);
  await inSettings(page, "integrations");
  await expect(panel.locator('[data-way="key"]')).toHaveCount(2);
  await expect(panel).not.toContainText("You left while");
  expect(await page.content()).not.toContain(second.slice(10));
  // Sign in instead is there before a key is made, too, so no one makes one they do not want.
  await button(page, "Connect an application").click();
  await panel.locator('[data-pick="claude-code"]').click();
  await button(page, "Sign in instead").click();
  await expect(panel.locator("[data-block]")).toHaveText(`claude mcp add --transport http --scope user lines ${address}/eve/v1/mcp; claude mcp login lines`);
  await expect(panel).toContainText("Claude Code signs in. There is no secret to keep.");
  await expect(panel).toContainText("Use lines to ask is-bug about this issue");
  expect((await made.db.query(`select 1 from "lines_api_key"`)).rows).toHaveLength(2);
  // And it goes on with no question, since there is no key to lose.
  await back(page).click();
  await expect(panel.getByRole("heading", { name: "What are you connecting?" })).toBeVisible();
});

test("one that signs in says Connected at its first ask since the page began to wait, and not at another application's", async ({ page }) => {
  await signIn(page);
  await account(page);
  const panel = applications(page);
  const me = await rowId(owner);
  const ask = (id: string, name: string, rule: string | null) => keepAsk(thePool(), { way: "signed-in", id, userId: me, name }, { rule, model: "made/up-1", outcome: rule ? "sure" : "not on", costUsd: 0 });
  await ask("https://codex.example/c.json", "Codex", "urgency");
  await page.waitForTimeout(50);
  await button(page, "Connect an application").click();
  await panel.locator('[data-pick="codex"]').click();
  await expect(panel.locator("[data-block]")).toHaveText(`codex mcp add lines --url ${address}/eve/v1/mcp`);
  await expect(panel).toContainText("If Codex does not open your browser, it may be an older one. Update it and paste this again, or press Use a key instead.");
  await expect(button(page, "Use a key instead")).toBeVisible();
  await ask("https://claude.example/c.json", "Claude Code", "type");
  await page.waitForTimeout(4_000);
  await expect(panel.getByRole("status")).toHaveText("Waiting for its first ask.");
  await ask("https://codex.example/c.json", "Codex", null);
  await expect(panel.getByRole("status")).toHaveText("Connected. It asked for a rule that is not on here, so nothing was decided.", { timeout: 10_000 });
});

// Every state of .lines/review/applications, the orchestrator's yes of Dec 19, from the built page: light and dark, wide and on a phone.
test("Applications, every state as a person meets it; nothing past the side, and no control on another", async ({ browser }) => {
  test.setTimeout(300_000);
  const context = await browser.newContext();
  const page = await context.newPage();
  const panel = applications(page);
  const look = (n: number, name: string) => looksAt(page, `${String(n).padStart(2, "0")}-${name}`, panel);
  await signIn(page);
  await account(page);
  await look(1, "nothing-connected");
  rulesOn = [];
  await account(page);
  await expect(panel).toContainText("Sign one on the Rules page first.");
  await expect(button(page, "Connect an application")).toHaveCount(0);
  await look(4, "no-rule-owner");
  rulesOn = ["is-bug", "urgency"];
  await account(page);
  await button(page, "Connect an application").click();
  await look(6, "step-1");
  await panel.locator('[data-pick="claude-code"]').click();
  await look(7, "step-2");
  // Its padding is there: the base drops a half step with no word.
  expect((await panel.locator("[data-key-name]").boundingBox())!.height).toBeGreaterThan(30);
  await panel.getByLabel("Name it, so you know it later.").fill(" ");
  await expect(button(page, "Create its key")).toBeDisabled();
  await look(9, "step-2-no-name");
  await panel.getByLabel("Name it, so you know it later.").fill("Claude Code, laptop");
  down = true;
  await button(page, "Create its key").click();
  // Silent before any key is made. Where one may have been: lost-answer.spec.ts.
  await expect(panel).toContainText("This Lines could not reach its database. Look again before you press again.");
  await look(21, "no-key-made");
  down = false;
  let go = () => {};
  await page.route("**/eve/v1/lines/agents", async (r) => {
    if (r.request().method() === "POST") await new Promise<void>((on) => (go = on));
    await r.continue();
  });
  await button(page, "Create its key").click();
  await expect(button(page, "Creating its key…")).toBeDisabled();
  await look(8, "step-2-creating");
  go();
  await expect(panel.locator("[data-block]")).toBeVisible();
  await page.unroute("**/eve/v1/lines/agents");
  const claude = await keyIn(page);
  await look(10, "step-3-claude-key");
  await page.evaluate(() => Object.defineProperty(navigator, "clipboard", { configurable: true, value: { writeText: () => Promise.reject(new Error("no")) } }));
  await button(page, "Copy").click();
  await expect(panel).toContainText("Your browser would not copy it. Select the block and copy it yourself.");
  await look(20, "not-copied");
  await back(page).click();
  await look(18, "leaving");
  await button(page, "Stay here").click();
  await asks(claude);
  await expect(panel.getByRole("status")).toHaveText("Connected. It asked is-bug.", { timeout: 10_000 });
  await look(16, "connected");
  await button(page, "Done").click();
  for (const [app, n, name, words] of [["codex", 12, "step-3-codex-signs-in", "Codex signs in. There is no secret to keep."], ["script", 14, "step-3-script", "Give your script this address"], ["other", 15, "step-3-something-else", "No one has tried it with Lines yet"]] as const) {
    await button(page, "Connect an application").click();
    await panel.locator(`[data-pick="${app}"]`).click();
    if (app !== "codex") await button(page, "Create its key").click();
    await expect(panel).toContainText(words);
    await look(n, name);
    if (app === "codex") {
      await button(page, "Use a key instead").click();
      await button(page, "Create its key").click();
      await expect(panel.locator("[data-block]")).toContainText(`http_headers = { "Authorization" = "Bearer lines_`);
      await look(13, "step-3-codex-key");
      await button(page, "Sign in instead").click();
      await button(page, "Leave").click();
      await expect(panel).toContainText("Codex signs in.");
      await back(page).click();
      await button(page, "Close").click();
    } else {
      await asks(await keyIn(page), app === "other" ? { rule: null, outcome: "not on", costUsd: 0 } : {});
      await expect(panel.getByRole("status")).toContainText("Connected.", { timeout: 10_000 });
      if (app === "other") await look(17, "connected-rule-not-on");
      await button(page, "Done").click();
    }
  }
  await button(page, "Connect an application").click();
  await panel.locator('[data-pick="claude-code"]').click();
  await button(page, "Sign in instead").click();
  await expect(panel).toContainText("Claude Code signs in.");
  await look(11, "step-3-claude-signs-in");
  await back(page).click();
  await button(page, "Close").click();

  // The list: one stopped, one that did not say what it cost, one from before counting began, and one that has not asked.
  const me = await rowId(owner);
  const id = async (name: string) => String(((await made.db.query(`select "id" from "lines_api_key" where "name" = $1`, [name])).rows[0] as { id: string }).id);
  await keepAsk(thePool(), { way: "key", id: await id("My script"), userId: me, name: "My script" }, { rule: "urgency", model: "made/up-1", outcome: "sure", costUsd: null });
  const signed = async (client: string, name: string, whose: string, when: string) => {
    await made.db.query(`insert into "lines_oauth_client" ("id", "clientId", "name", "redirectUris") values ($1, $1, $2, '["http://localhost:1/back"]') on conflict do nothing`, [client, name]);
    await made.db.query(`insert into "lines_oauth_consent" ("id", "clientId", "userId", "scopes", "createdAt", "updatedAt") values ($1, $2, $3, '[]', ${when}, now())`, [`${client}-${whose}`, client, whose]);
  };
  await signed("https://claude.example/c.json", "Claude Code", me, "now() - interval '2 days'");
  for (let i = 0; i < 64; i++) await asks(claude);
  await made.db.query(`delete from "lines_asks" where "id" in (select "id" from "lines_asks" where "connection" = $1 and "outcome" <> 'stopped' limit 40)`, [await id("Claude Code, laptop")]);
  await account(page);
  await expect(panel.locator("[data-application]").filter({ hasText: "Claude Code, laptop" })).toContainText(/Stopped at 60 asks a minute, /);
  await expect(panel.locator("[data-application]").filter({ hasText: "signed in" })).toContainText(/Lines began to count asks on .+\. None since then\./);
  await expect(panel.locator("[data-application]").filter({ hasText: "My script" })).toContainText("One of them did not say what it cost, so it is not in that sum.");
  await expect(panel.locator("[data-application]").filter({ hasText: "Codex, laptop" })).toContainText("It has not asked yet.");
  await look(2, "your-list");
  await panel.getByRole("button", { name: "Disconnect Claude Code, laptop" }).click();
  await look(22, "disconnect-your-own");
  await button(page, "Keep it").click();

  // Another person, a member, with a key of their own; the owner sees it, and ends it.
  const theirs = await (await browser.newContext()).newPage();
  signsInAs("dana-made-up", 61);
  await theirs.goto(`${address}/admin.html`);
  await button(theirs, "Create an account").click();
  await expect(theirs.getByRole("heading", { name: "Your account is made" })).toBeVisible();
  await made.db.query(`update "lines_user" set "role" = 'member' where "login" = 'dana-made-up'`);
  rulesOn = [];
  await account(theirs);
  await expect(applications(theirs)).toContainText("This Lines' owner signs one first.");
  await looksAt(theirs, "05-no-rule-anyone-else", applications(theirs));
  rulesOn = ["is-bug", "urgency"];
  await account(theirs);
  await expect(applications(theirs)).toContainText("Nothing is connected.");
  const hers = await makesKey(theirs);
  await asks(hers);
  await expect(applications(theirs).getByRole("status")).toContainText("Connected.", { timeout: 10_000 });
  await signed("https://claude.example/c.json", "Claude Code", await rowId("dana-made-up"), "now()");
  await account(page);
  await expect(panel).toContainText("A key. dana-made-up made it");
  await look(3, "owners-list");
  const other = panel.locator('[data-way="key"]').filter({ hasText: "dana-made-up" });
  await other.getByRole("button", { name: /^Disconnect/ }).click();
  await expect(panel).toContainText("This one is dana-made-up's. If you disconnect it, its next ask is refused. They will see that you disconnected it, and they can connect again unless you take them off this Lines.");
  await look(23, "owner-ends-anothers");
  await button(page, "Keep it").click();
  await other.getByRole("button", { name: /^Disconnect/ }).click();
  await panel.getByRole("button", { name: "Disconnect it" }).click();
  await expect(other).toHaveCount(0);
  expect(await asks(hers)).toBe(null);
  await account(theirs);
  await expect(applications(theirs).locator("[data-ended]")).toContainText(/Disconnected by the owner, .+\. It can no longer ask\. To connect it again, press Connect an application and make a new key\./);
  await expect(applications(theirs).locator("[data-ended]").getByRole("button")).toHaveCount(0);
  await looksAt(theirs, "25-ended-by-the-owner", applications(theirs));
  // Left some way the panel cannot ask about first: told when they come back, and never the key.
  await makesKey(theirs);
  await theirs.getByRole("button", { name: "Needs you" }).first().click();
  await expect(applications(theirs)).toHaveCount(0);
  await theirs.getByRole("button", { name: "Rules" }).first().click();
  await inSettings(theirs, "integrations");
  await expect(applications(theirs)).toContainText("You left while the key for Claude Code, laptop was shown.");
  await looksAt(theirs, "26-left-and-came-back", applications(theirs));
  await theirs.context().close();

  // The wait, after two minutes with no ask.
  await page.clock.install();
  await account(page);
  await makesKey(page, "script");
  await page.clock.runFor(130_000);
  await expect(panel).toContainText("Still nothing. Check that it uses this address, and sends the header with each request.");
  await look(19, "no-ask-after-two-minutes");
  await context.close();

  // A Lines whose tables are not there yet, and one whose database does not answer.
  const late = await (await browser.newContext()).newPage();
  signsInAs(owner, 7);
  await signIn(late);
  await made.db.query(`alter table "lines_asks_since" rename to "away"`);
  try {
    await account(late);
    await expect(applications(late)).toContainText("This Lines has not made its tables for applications yet");
    await expect(applications(late).locator("[data-application]").first()).toContainText("signed it in");
    await expect(applications(late)).not.toContainText("not asked yet");
    await looksAt(late, "27-tables-missing", applications(late));
    await button(late, "Connect an application").click();
    await expect(applications(late).locator("[data-pick]")).toHaveText([/Claude Code\s*signs in/, /Codex\s*signs in/]);
  } finally {
    await made.db.query(`alter table "away" rename to "lines_asks_since"`);
  }
  await late.goto(`${address}/admin.html?layout=canvas`);
  await expect(bar(late)).toBeVisible();
  down = true;
  await inSettings(late, "integrations");
  await expect(applications(late)).toContainText("This Lines could not reach its database, so your applications could not be read. What is connected has not changed.");
  await looksAt(late, "24-list-not-read", applications(late));
  down = false;
  await late.context().close();
});

// Part 0: Needs you tells the truth. A person waiting, and a draft sent to the owner, each wait on the owner as a card, each opening
// a float that says where to act. With nothing waiting, the words stay as they were: needs-you.spec.ts.
test("Needs you shows what waits on the owner: a person waiting and a draft sent, each opening where to act", async ({ browser }) => {
  const theirs = await (await browser.newContext()).newPage();
  signsInAs("mallory", 9);
  await theirs.goto(`${address}/admin.html`);
  await button(theirs, "Create an account").click();
  await expect(theirs.getByRole("heading", { name: "Your account is made" })).toBeVisible();
  await made.db.query(`insert into "lines_drafts" ("id", "by", "key", "rule", "labels") values ('d1', 'bo', 'k1', $1, '{}')`, [JSON.stringify({ id: "stale", question: "Is it stale?" })]);
  for (const [scheme, width] of [["light", 1280], ["dark", 1280], ["light", 390]] as const) {
    const page = await (await browser.newContext({ colorScheme: scheme, viewport: { width, height: 844 } })).newPage();
    signsInAs(owner, 7);
    await signIn(page);
    await page.goto(`${address}/admin.html`);
    await expect(page.getByText("mallory asks to join this Lines, and waits for your yes").first()).toBeVisible({ timeout: 15_000 });
    await expect(page.getByText("bo sent you a draft, stale, to change or convert").first()).toBeVisible();
    await expect(page.getByText("Nothing needs you right now.")).toHaveCount(0);
    await shot(page, `shell-0-needs-${scheme}-${width}`);
    if (width === 1280 && scheme === "light") {
      // A person waiting opens People, where the yes is: door 20. One Back is Needs you again.
      await page.locator('[data-card^="waiting-"] [data-open-it]').first().click();
      await expect(settingsPage(page)).toHaveAttribute("data-settings-page", "people");
      await expect(page.getByRole("dialog")).toHaveCount(0);
      await page.goBack();
      await expect(page.getByText("mallory asks to join this Lines, and waits for your yes").first()).toBeVisible();
    }
    await page.context().close();
  }
});

/** A draft bo sent the owner, with an id as the server makes one: it takes no other. */
const SENT = "0b7e1c52-94d3-4f0a-8c61-5d2f7a90e3b4";
const sentDraft = () => made.db.query(`insert into "lines_drafts" ("id", "by", "key", "rule", "labels") values ($1, 'bo', 'k1', $2, '{}')`, [SENT, JSON.stringify({ id: "stale", question: "Is it stale?" })]);
const sentCard = (page: Page) => page.locator(`[data-card="sent-${SENT}"]`);

test("Open it on a draft sent to the owner shows its row in Rules, past a shut section, and takes nothing; its own presses do; light, dark and a phone", async ({ browser }) => {
  test.setTimeout(90_000);
  await sentDraft();
  const held = async () => (await made.db.query(`select "id" from "lines_drafts"`)).rows.length;
  const page = await (await browser.newContext({ viewport: { width: 1280, height: 800 } })).newPage();
  signsInAs(owner, 7);
  await signIn(page);
  await inRules(page);
  // Every section shut, so the row is not on the page at all.
  const heads = page.locator('[data-rules-section] h3 button[aria-expanded="true"]');
  while (await heads.count()) await heads.first().click();
  await expect(row(page, "stale")).toHaveCount(0);
  const openIt = async () => {
    await page.goto(`${address}/admin.html?layout=brief`);
    await sentCard(page).locator("[data-open-it]").click();
    await expect(row(page, "stale")).toBeInViewport({ timeout: 15_000 });
    await expect(row(page, "stale")).toBeFocused();
    await expect(row(page, "stale")).toContainText("Sent by bo");
    await expect(page.getByRole("dialog")).toHaveCount(0);
  };
  await openIt();
  await whole(page, "20-draft-wide-light");
  await page.emulateMedia({ colorScheme: "dark" });
  await whole(page, "20-draft-wide-dark");
  await page.emulateMedia({ colorScheme: "light" });
  await page.setViewportSize({ width: 390, height: 844 });
  await openIt();
  await whole(page, "20-draft-phone-light");
  await page.setViewportSize({ width: 1280, height: 800 });
  expect(await held()).toBe(1);
  // Keep writing is the press that takes it in, and Rules says nothing of a draft that is gone.
  await openIt();
  await row(page, "stale").getByRole("button", { name: "Keep writing" }).click();
  await expect(page.locator("[data-write]")).toBeVisible();
  await expect.poll(held).toBe(0);
  await button(page, "Back to Rules").first().click();
  await expect(page.getByText("That draft is not among the ones sent to you now.")).toHaveCount(0);
  await page.context().close();
});

// Part 2: At a glance. Each figure is read from what Lines keeps and opens what it counts; one with nothing says so in words.
// Planning's shell order, Part 3, in Nate's "now" order of Dec 17: "Lines' runs become seam runs, with events and outputs".
test("Runs: the morning Brief, an eve draft, and a yes as a pull request each open in the Work pane with what they made; light, dark, and a phone", async ({ page }) => {
  test.setTimeout(90_000);
  via = "pr";
  await signIn(page);
  await inRules(page);
  // An eve draft, by the chat.
  says = { body: { says: "Here is one.", draft: DRAFT, changes: false, advice: [], note: null, ...COSTS } };
  await ask(page, "Draft a rule for issues with no steps");
  await expect(row(page, "has-steps")).toContainText("Draft");
  // A yes, as a pull request.
  await write(page);
  await button(page, "Convert").click();
  await expect(page.locator("[data-lap-words]")).toContainText("Waits for your merge. Merge it on GitHub with a merge commit, not squashed, and it counts.");
  // Runs, from the rail: this page's own two, and the morning Brief the server keeps. Newest first.
  await page.getByRole("region", { name: "Places" }).getByRole("button", { name: "Runs", exact: true }).click();
  const cards = page.locator("[data-frame-layout='run'] [data-run]");
  await expect(cards).toHaveCount(3, { timeout: 15_000 });
  await expect(cards).toContainText(["Your yes on stale, as a pull request.", "eve drafted has-steps.", "The morning Brief."]);
  const pane = page.locator("[data-work-pane]");
  const show = async (title: string) => {
    await cards.filter({ hasText: title }).getByRole("button", { name: "Show it in the pane" }).click();
    await expect(pane.getByRole("region", { name: "Progress" })).toContainText(title);
    // Each of these did something, and its own event says what. Lines gives no effect, so the pane says nothing of it, and never that there is none.
    await expect(pane).not.toContainText(/What really happened|Nothing has happened yet|Nothing used yet|Nothing made yet|Nothing on the trail yet/);
  };
  // The yes: its output links the pull request, in the pane and in its float, each in a new tab: door 22.
  await show("Your yes on stale, as a pull request.");
  await expect(pane.locator("[data-events]")).toContainText("Your press for stale is in a pull request");
  await expect(pane.locator("[data-events]")).toContainText("It counts once that is merged, and not squashed.");
  const linksPull = async (where: import("@playwright/test").Locator) => {
    const link = where.getByRole("link", { name: "The pull request on GitHub, opens in a new tab" });
    await expect(link).toHaveAttribute("href", `https://github.com/${owner}/lines/pull/1`);
    await expect(link).toHaveAttribute("target", "_blank");
  };
  await linksPull(pane.getByRole("region", { name: "Outputs" }));
  await pane.getByRole("button", { name: "Open The pull request, its start and its finish" }).click();
  await linksPull(page.locator("[data-output-float]"));
  await page.keyboard.press("Escape");
  // eve's draft: the rule as eve wrote it, a draft until the owner converts it.
  await show("eve drafted has-steps.");
  await expect(pane.locator("[data-events]")).toContainText("nothing changes until you press Convert");
  await expect(pane.getByRole("region", { name: "Outputs" })).toContainText("has-steps, as eve wrote it");
  // The morning Brief: what it filed and asked, and each card.
  await show("The morning Brief.");
  await expect(pane.locator("[data-events]")).toContainText("The morning Brief filed 3 cards and asked 2 questions.");
  await expect(pane.getByRole("region", { name: "Outputs" })).toContainText("public-org/history#12");
  for (const scheme of ["light", "dark"] as const) {
    await page.emulateMedia({ colorScheme: scheme });
    await shot(page, `shell-3-runs-${scheme}`);
  }
  // A phone: every run is there, and none is wider than the screen.
  await page.setViewportSize({ width: 390, height: 844 });
  await expect(cards).toHaveCount(3);
  for (const card of await cards.all()) expect(await card.evaluate((el) => el.scrollWidth <= el.clientWidth + 1)).toBe(true);
  await shot(page, "shell-3-runs-phone");
  // Nothing was signed or accepted by any of it: the yes waits for its merge, and has-steps is a draft.
  expect(gitHub.messages().length).toBe(1);
});

// Part 4: Find and the trail, in Nate's "now" order of Dec 17: "search() finds rules by name, question and signer. history(about) gives
// a rule's history from its commits: drafted, accepted, signed, turned off, undone, each with its time and who. Undo stays where Rules
// has it." A rule's commits are the owner's yeses in rules/yeses.json, each written by the commit that gave it.
test("Find finds a rule by name, question and signer, and its record's history is its commits, with no Undo but Rules'; light, dark, and a phone", async ({ page }) => {
  test.setTimeout(90_000);
  // A signature of the owner's on priority, as packages/rules would have written it: made up, so it signs nothing real.
  const kept = JSON.parse(file("rules/yeses.json")) as { yeses: { kind: string; rule: string; words?: string }[] };
  const words = kept.yeses.find((y) => y.rule === "priority")?.words;
  kept.yeses.push({ kind: "sign", rule: "priority", by: owner, at: "2026-12-16T10:00:00-06:00", line: { model: "made-up/model-1", call: 0.7, file: null, words } } as never);
  gitHub = standInGitHub({ ...gitHub.files(), "rules/yeses.json": JSON.stringify(kept) }, { token: TOKEN, owner, repo: "lines" });
  await signIn(page);
  await inRules(page);
  // One commit to see in the trail: type, turned off.
  await row(page, "type").getByRole("button", { name: /Turn off/ }).first().click();
  // Half a second counts from the question, and it comes only once the rules are read again.
  await button(page, "Turn it off").waitFor();
  await page.waitForTimeout(600);
  await button(page, "Turn it off").click();
  await expect(row(page, "type").getByText("Off", { exact: true })).toBeVisible();
  const writes = gitHub.messages().length;
  const found = page.getByRole("listbox", { name: "What Find found" }).locator("section[aria-label='Rules']");
  const find = async (words: string) => {
    if (!(await page.locator("[data-find-box]").isVisible())) await page.locator("[data-find-open]").first().click();
    await page.locator("[data-find-box]").fill(words);
  };
  // By name.
  await find("has-proof");
  await expect(found.getByRole("option").first()).toContainText("has-proof");
  // By question: words from type's own question.
  const question = (JSON.parse(text("rules/type/rule.json")) as { question: string }).question;
  await find(question.split(/\s+/).slice(-3).join(" "));
  await expect(found.getByRole("option").filter({ hasText: question }).first()).toBeVisible();
  // By signer: priority, which the owner signed, says so in its line.
  await find(owner);
  await expect(found.getByRole("option").filter({ hasText: `Signed by ${owner}` })).toContainText("priority");
  for (const scheme of ["light", "dark"] as const) {
    await page.emulateMedia({ colorScheme: scheme });
    await shot(page, `shell-4-find-${scheme}`);
  }
  await page.emulateMedia({ colorScheme: "light" });
  // Open type from Find, then its full record: its history is its commits, newest first, each with who and when.
  await find("type");
  await found.getByRole("option").filter({ hasText: "type" }).first().click();
  await page.getByRole("button", { name: "Open the full record" }).first().click();
  const history = page.locator("[data-record-panel='history']");
  await expect(history.locator("[data-history-line]")).toHaveCount(2, { timeout: 15_000 });
  await expect(history.locator("[data-history-line]").nth(0)).toContainText("Turned type off.");
  await expect(history.locator("[data-history-line]").nth(1)).toContainText("Accepted type.");
  await expect(history.locator("[data-history-line]").nth(1)).toContainText(owner);
  // Undo stays in Rules: the history has no button at all.
  await expect(history.getByRole("button")).toHaveCount(0);
  for (const scheme of ["light", "dark"] as const) {
    await page.emulateMedia({ colorScheme: scheme });
    await shot(page, `shell-4-trail-${scheme}`);
  }
  // A phone: the history is there, and no line is wider than the screen.
  await page.emulateMedia({ colorScheme: "light" });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.getByRole("button", { name: "Its history" }).click();
  await expect(history.locator("[data-history-line]")).toHaveCount(2);
  for (const line of await history.locator("[data-history-line]").all()) expect(await line.evaluate((el) => el.scrollWidth <= el.clientWidth + 1)).toBe(true);
  await shot(page, "shell-4-trail-phone");
  // Finding and reading wrote nothing.
  expect(gitHub.messages().length).toBe(writes);
});

test("At a glance: waiting, rules signed, the last race, and the last Brief, each opening what it counts", async ({ page }) => {
  await signIn(page);
  await page.goto(`${address}/admin.html`);
  await page.getByRole("button", { name: "Open the glance" }).click();
  const figures = page.locator("[data-figure]");
  await expect(figures).toHaveCount(5, { timeout: 15_000 });
  await expect(figures.nth(0)).toHaveAccessibleName(/Waiting for your yes/);
  await expect(figures.nth(2)).toHaveAccessibleName(/The last race.*None yet/);
  await expect(figures.nth(3)).toHaveAccessibleName(/The last race's cost.*None yet/);
  await expect(figures.nth(4)).toHaveAccessibleName(/The last Brief.*3 filed, 2 asked/);
  await figures.nth(4).click();
  await expect(page.getByRole("dialog").first()).toContainText("public-org/history#12");
  for (const scheme of ["light", "dark"] as const) {
    await page.emulateMedia({ colorScheme: scheme });
    await shot(page, `shell-2-glance-${scheme}`);
  }
});

/**
 * What a person sees wrong in the open glance: a statement that ends on another line than it began, words past their figure's edge, and,
 * where asked, a first four figures that do not stand two by two. The label, the value and the small line are each read. A statement ends
 * at a comma, a semicolon or a full stop with a space after it, and a day and its time are one, however they are written.
 */
const amiss = (page: Page, twoByTwo: boolean) =>
  page.locator("[data-glance-open]").evaluate((glance, two) => {
    const out: string[] = [];
    const figures = [...glance.querySelectorAll<HTMLElement>("[data-figure]")];
    for (const figure of figures) {
      const edge = figure.getBoundingClientRect().right;
      for (const words of figure.querySelectorAll(":scope > span, :scope > b")) {
        const nodes: Text[] = [];
        const walk = document.createTreeWalker(words, NodeFilter.SHOW_TEXT);
        while (walk.nextNode()) nodes.push(walk.currentNode as Text);
        const at = (n: number): [Text, number] => {
          let left = n;
          for (const node of nodes) if (left <= node.length) return [node, left]; else left -= node.length;
          return [nodes.at(-1)!, nodes.at(-1)!.length];
        };
        for (const m of (words.textContent ?? "").matchAll(/\S.*?(?:[,;.](?=\s(?!\d{1,2}:\d\d))|$)/g)) {
          const range = document.createRange();
          range.setStart(...at(m.index));
          range.setEnd(...at(m.index + m[0].length));
          const lines = [...range.getClientRects()].filter((r) => r.width > 0);
          if (new Set(lines.map((r) => Math.round(r.top))).size > 1) out.push(`breaks: ${m[0]}`);
          if (lines.some((r) => r.right > edge + 0.5)) out.push(`past its edge: ${m[0]}`);
        }
      }
    }
    const places = (side: "left" | "top") => new Set(figures.slice(0, 4).map((f) => Math.round(f.getBoundingClientRect()[side]))).size;
    if (two && !(places("left") === 2 && places("top") === 2)) out.push("not two by two");
    return out;
  }, twoByTwo);

/** The open glance's rows, by where its figures are drawn: how many figures each has, and how many of the base's places it leaves empty. */
const rowsIn = (page: Page) =>
  page.locator("[data-glance-open]").evaluate((glance) => {
    const columns = getComputedStyle(glance).gridTemplateColumns.split(" ").map(Number.parseFloat);
    const rows = new Map<number, { figures: number; empty: number }>();
    for (const f of glance.querySelectorAll("[data-figure]")) {
      const place = f.parentElement!.getBoundingClientRect();
      const row = rows.get(Math.round(place.top)) ?? { figures: 0, empty: columns.length };
      rows.set(Math.round(place.top), { figures: row.figures + 1, empty: row.empty - Math.round(place.width / columns[0]!) });
    }
    return [...rows.values()];
  });
/** As Settings writes a person's pick of Spacing. */
const spaced = (page: Page, spacing: "comfortable" | "compact") => page.evaluate((s) => void (document.documentElement.dataset["spacing"] = s), spacing);
const SPACINGS = ["comfortable", "compact"] as const;

const json = (body: object, status = 200) => ({ status, contentType: "application/json", body: JSON.stringify(body) });
/** A race that ended, made up, as the page reads it. Its best model was right 94% of the time. */
const aRace = (rule: string, model: string, ended: string, spentUsd: number) => ({ id: "r1", rule, by: "7", startedAt: ended, endedAt: ended, why: null, run: { spentUsd, capUsd: 1, stopped: null, cases: {}, models: [{ id: model, asked: 750, failed: 0, right: 707, rightRate: 0.943, lowestRate: 0.92, spentUsd, line: null, why: "Made up." }] } });

test("At a glance, its words: no label, value or small line breaks inside a statement or leaves its figure, on a phone, on a desktop and in its narrowest columns, in both spacings; a date with a comma, one statement too long, and a value too wide are planted, and fail", async ({ browser }) => {
  test.setTimeout(180_000);
  const page = await ownerWithOneWaiting(browser, { width: 390, height: 844 });
  const LONGEST = "openai/gpt-6-luna-decisions";
  // The times name no zone, so they read the same wherever this runs.
  const [EIGHT, HALF] = ["2026-12-22T08:00:00", "2026-12-22T12:30:00"];
  const said = [
    { name: "0-and-0", ran: true, filed: 0, asked: 0, sureNo: 0, at: EIGHT, when: "Dec 22 at 8:00 AM", race: aRace("has-proof", "typesafe-ai/jev-1.14.0", EIGHT, 0.02), on: "on has-proof", cost: "$0.02", model: "typesafe-ai/jev-1.14.0" },
    { name: "3-and-2", ran: true, filed: 3, asked: 2, sureNo: 1, at: EIGHT, when: "Dec 22 at 8:00 AM", race: aRace("has-proof", LONGEST, EIGHT, 0.02), on: "on has-proof", cost: "$0.02", model: LONGEST },
    // A rule's name as long as the small line takes.
    { name: "12-and-14", ran: true, filed: 12, asked: 14, sureNo: 12, at: HALF, when: "Dec 22 at 12:30 PM", race: aRace("wrong-component", LONGEST, HALF, 0.0094), on: "on wrong-component", cost: "0.94 cents", model: LONGEST },
    // With no Brief yet what the race cost, and when it ended, are in its small line, after that name; and after a name too long for it.
    { name: "none-yet", ran: false, filed: 0, asked: 0, sureNo: 0, at: null, when: "Dec 22 at 12:30 PM", race: aRace("wrong-component", LONGEST, HALF, 0.0094), on: "on wrong-component", cost: "0.94 cents", model: LONGEST },
    { name: "long-name", ran: false, filed: 0, asked: 0, sureNo: 0, at: null, when: "Dec 22 at 8:00 AM", race: aRace("needs-more-information", LONGEST, EIGHT, 0.02), on: "of 750 asked", cost: "$0.02", model: LONGEST },
  ];
  let now: (typeof said)[number] | null = said[0]!;
  await page.route("**/eve/v1/lines/brief-today", (r) => r.fulfill(now ? json({ at: now.at, filed: now.filed, asked: now.asked, sureNo: now.sureNo, items: [] }) : json({ why: "Made up: no database." }, 503)));
  await page.route("**/eve/v1/lines/race", (r) => r.fulfill(now ? json({ models: [], capUsd: 1, mostUsd: 1, repo: null, taps: false, can: false, races: [now.race] }) : json({ why: "Made up: no database." }, 503)));
  const glance = page.locator('[data-region="glance"]');
  const figures = page.locator("[data-glance-open] [data-figure]");
  const SIZES = [[360, 800], [390, 844], [768, 900], [1024, 800], [1280, 800]] as const;
  /** Where the Brief's value is short, the race's cost has no figure of its own. */
  const many = () => (now?.ran ? 5 : 4);
  const open = async () => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto(`${address}/admin.html?layout=brief`);
    const shut = page.getByRole("button", { name: "Open the glance" });
    await expect(shut.or(figures.first())).toBeVisible({ timeout: 15_000 });
    if (await shut.isVisible()) await shut.click();
    await expect(figures).toHaveCount(many(), { timeout: 15_000 });
    await page.evaluate(() => document.fonts.ready);
  };
  type Plant = { figure: number; value?: string; small?: string };
  /** What is amiss at each size, in one spacing. A plant is drawn as the base draws words: a small line by its statements, a number in one piece. */
  const look = async (spacing: (typeof SPACINGS)[number], as = "", plant?: Plant) => {
    const wrong: Record<string, string[]> = {};
    const put = async () => {
      if (!plant) return;
      await figures.nth(plant.figure).evaluate((f, p) => {
        const small = f.querySelector("[data-reading]")!;
        const one = small.querySelector("[data-statement]")!;
        if (p.small) small.replaceChildren(...p.small.split(/(?<=[,;.])\s+/).flatMap((s, i) => { const at = one.cloneNode() as Element; at.textContent = s; return i ? [" ", at] : [at]; }));
        if (p.value) f.querySelector("b")!.textContent = p.value;
      }, plant);
    };
    await page.mouse.move(0, 0);
    await spaced(page, spacing);
    for (const [width, height] of SIZES) {
      await page.setViewportSize({ width, height });
      // A page that turns from a phone's into a desk's is drawn again, so it is read, and planted, once that is done.
      await page.evaluate(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))));
      await expect(figures).toHaveCount(many());
      await put();
      wrong[width] = await amiss(page, width < 400);
      if (SHOTS && as && [360, 390, 1280].includes(width)) await glance.screenshot({ path: join(SHOTS, `glance-${as}-${spacing}-${width}.png`) });
    }
    // And where a desk's columns are as narrow as the base makes them, by its own measure: ten letters of a value, and a figure's padding.
    const inside = page.locator("[data-glance-open]");
    const least = await inside.evaluate((el) => {
      const probe = document.createElement("div");
      probe.style.cssText = "position:absolute;width:calc(var(--wx-text-xl)*6 + var(--wx-space-3)*2)";
      el.append(probe);
      const one = probe.getBoundingClientRect().width;
      probe.remove();
      // The Brief's two counts take two places.
      const places = [...el.querySelectorAll("[data-figure] > b")].reduce((n, b) => n + ((b.textContent ?? "").length > 10 ? 2 : 1), 0);
      el.style.width = `${places * (one + 1)}px`;
      return one;
    });
    const columns = await inside.evaluate((el) => getComputedStyle(el).gridTemplateColumns.split(" ").map(Number.parseFloat));
    expect(Math.max(...columns) - least, "the narrowest columns are that narrow").toBeLessThan(1);
    wrong["narrowest"] = await amiss(page, false);
    if (SHOTS && as) await inside.screenshot({ path: join(SHOTS, `glance-${as}-${spacing}-narrowest.png`) });
    await inside.evaluate((el) => el.style.removeProperty("width"));
    return wrong;
  };
  const right = { ...Object.fromEntries(SIZES.map(([width]) => [width, []])), narrowest: [] };
  const no = (n: number) => (n ? `; ${n} sure ${n === 1 ? "no" : "noes"}` : "");
  for (const one of said) {
    now = one;
    await open();
    // What each says: how often the race was right and on what, what it cost, both counts together, and when. Every space is a plain one,
    // and no mark is hidden in a name, so what is heard is what is read.
    const small = (i: number) => figures.nth(i).locator("[data-reading]");
    const text = (i: number) => small(i).evaluate((el) => el.textContent);
    await expect(figures.locator("b")).toHaveText(["1", /^\d+$/, "94% right", ...(one.ran ? [one.cost, `${one.filed} filed, ${one.asked} asked`] : ["None yet"])]);
    expect(await text(2)).toBe(one.ran ? one.on : `${one.on}; cost ${one.cost}; ${one.when}`);
    if (one.ran) expect([await text(3), await text(4)]).toEqual([one.when, `${one.when}${no(one.sureNo)}`]);
    await expect(figures.nth(2)).toHaveAccessibleName(`The last race, 94% right, ${await text(2)}. Opens ${one.race.rule}'s last race.`);
    for (const spacing of SPACINGS) expect(await look(spacing, `five-${one.name}`), `${one.name}, ${spacing}`).toEqual(right);
    // The rule and the model the small line leaves out are in the float the race opens.
    await figures.nth(2).click();
    await expect(page.getByRole("dialog").first()).toContainText(one.model);
    await expect(page.getByRole("dialog").first()).toContainText(one.race.rule);
    await page.keyboard.press("Escape");
    if (!one.ran) continue;
    // Folded, each figure is its value and its name, and both counts are there.
    await page.setViewportSize({ width: 390, height: 844 });
    await page.getByRole("button", { name: "Fold the glance" }).click();
    await expect(glance).toContainText(`94% right the last race, ${one.cost} the last race's cost, ${one.filed} filed, ${one.asked} asked the last brief.`);
    if (SHOTS) await glance.screenshot({ path: join(SHOTS, `glance-five-${one.name}-folded-390.png`) });
  }
  // Nothing read: each says so in the same few words, none breaks, and what is heard begins with what it is.
  now = null;
  for (const door of ["people", "drafts", "rules"]) await page.route(`**/eve/v1/lines/${door}`, (r) => r.fulfill(json({ why: "Made up: no database." }, 503)));
  await open();
  for (const [i, label] of ["Waiting for your yes", "Rules signed", "The last race", "The last Brief"].entries()) await expect(figures.nth(i)).toHaveAccessibleName(new RegExp(`^${label}, Not read, Reload to look again\\.`));
  for (const spacing of SPACINGS) expect(await look(spacing, "five-not-read"), `not read, ${spacing}`).toEqual(right);
  // Planted. The base takes a comma in a date for the end of a statement, so a phone would leave the time alone on a line. "right on" and a
  // name of 15 letters is too long for the narrowest columns. And a number too wide for its figure leaves it.
  for (const spacing of SPACINGS) {
    const comma = await look(spacing, "", { figure: 2, small: "on wrong-component; cost $0.02; Dec 22, 8:00 AM" });
    for (const width of [360, 390]) expect(comma[width], `${spacing} at ${width}`).toEqual(["breaks: Dec 22, 8:00 AM"]);
    expect((await look(spacing, "", { figure: 2, small: "right on wrong-component" }))["narrowest"], spacing).toEqual(["breaks: right on wrong-component"]);
    expect((await look(spacing, "", { figure: 2, value: "12,345,678,901" }))[360], spacing).toEqual(["past its edge: 12,345,678,901"]);
  }
  await page.context().close();
});

test("At a glance on a phone, no place stands empty, in both spacings: on the owner's page and a member's, with a Brief and with none yet, the race's cost is a figure of its own only where that fills the rows", async ({ browser }) => {
  test.setTimeout(120_000);
  const phone = { width: 390, height: 844 };
  // A wide page has the way to People at hand. Each page is a phone's after that.
  const owners = await ownerWithOneWaiting(browser);
  const people = await inSettings(owners, "people");
  await people.getByRole("button", { name: "Member: mallory" }).click();
  await expect(people.getByRole("status")).toHaveText("mallory is a member.");
  await owners.setViewportSize(phone);
  const members = await (await browser.newContext({ viewport: phone })).newPage();
  signsInAs("mallory", 9);
  await signIn(members);
  await inRules(members);
  const day = "2026-12-22T08:00:00";
  const [alone, within] = [["on has-proof", "Dec 22 at 8:00 AM"], ["on has-proof; cost $0.02; Dec 22 at 8:00 AM"]];
  for (const { page, who, ran, many, labels, says, rows } of [
    { page: owners, who: "owner", ran: true, labels: ["Waiting for your yes", "Rules signed", "The last race", "The last race's cost", "The last Brief"], says: alone, rows: [2, 2, 1] },
    // Twelve wait and the drafts could not be read: the longest value beside the Brief's.
    { page: owners, who: "owner", ran: true, many: true, labels: ["Waiting for your yes", "Rules signed", "The last race", "The last race's cost", "The last Brief"], says: alone, rows: [2, 2, 1] },
    { page: owners, who: "owner", ran: false, labels: ["Waiting for your yes", "Rules signed", "The last race", "The last Brief"], says: within, rows: [2, 2] },
    { page: members, who: "member", ran: true, labels: ["Rules signed", "The last race", "The last Brief"], says: within, rows: [2, 1] },
    { page: members, who: "member", ran: false, labels: ["Rules signed", "The last race", "The last race's cost", "The last Brief"], says: alone, rows: [2, 2] },
  ]) {
    const name = `${who}, ${ran ? "a Brief" : "none yet"}${many ? ", 12 or more" : ""}`;
    await page.unrouteAll();
    if (many) {
      await page.route("**/eve/v1/lines/drafts", (r) => r.fulfill(json({ why: "Made up: no database." }, 503)));
      await page.route("**/eve/v1/lines/people", async (r) => {
        const res = await r.fetch();
        const said = (await res.json()) as { people: object[] };
        const twelve = Array.from({ length: 12 }, (_, i) => ({ id: `made-up-${i}`, login: `made-up-${i}`, name: `Made up ${i}`, role: "waiting", since: day, named: false }));
        await r.fulfill({ response: res, json: { ...said, people: [...said.people, ...twelve] } });
      });
    }
    await page.route("**/eve/v1/lines/brief-today", (r) => r.fulfill(json(ran ? { at: day, filed: 3, asked: 2, sureNo: 1, items: [] } : { at: null, filed: 0, asked: 0, items: [] })));
    await page.route("**/eve/v1/lines/race", (r) => r.fulfill(json({ models: [], capUsd: 1, mostUsd: 1, repo: null, taps: false, can: false, races: [aRace("has-proof", "openai/gpt-6-luna-decisions", day, 0.02)] })));
    await page.setViewportSize(phone);
    await page.goto(`${address}/admin.html?layout=brief`);
    const figures = page.locator("[data-glance-open] [data-figure]");
    const shut = page.getByRole("button", { name: "Open the glance" });
    await expect(shut.or(figures.first())).toBeVisible({ timeout: 15_000 });
    if (await shut.isVisible()) await shut.click();
    await expect(figures.locator(":scope > span:first-child"), name).toHaveText(labels, { timeout: 15_000 });
    await page.evaluate(() => document.fonts.ready);
    for (const [i, one] of says.entries()) await expect(figures.nth(labels.indexOf("The last race") + i).locator("[data-reading]"), name).toHaveText(one);
    await expect(figures.last().locator("b"), name).toHaveText(ran ? "3 filed, 2 asked" : "None yet");
    if (many) await expect(figures.first().locator("b")).toHaveText("12 or more");
    const as = `glance-full-${who}-${many ? "12-or-more" : ran ? "brief" : "none-yet"}`;
    for (const spacing of SPACINGS) {
      await spaced(page, spacing);
      for (const width of [360, 390]) {
        await page.setViewportSize({ width, height: 844 });
        // The Brief's two counts have a row to themselves, so no row has a place left.
        expect(await rowsIn(page), `${name}, ${spacing} at ${width}`).toEqual(rows.map((n) => ({ figures: n, empty: 0 })));
        expect(await amiss(page, false), `${name}, ${spacing} at ${width}`).toEqual([]);
      }
      if (SHOTS) await page.locator('[data-region="glance"]').screenshot({ path: join(SHOTS, `${as}-${spacing}-390.png`) });
    }
    // A desktop where five columns stand: a common laptop with the Work pane open, and a narrower window with it shut.
    if (page === members || many) continue;
    for (const [width, open] of [[1100, false], [1440, true]] as const) {
      await page.setViewportSize({ width, height: 800 });
      const pane = page.locator('[data-region="pane"]');
      if (((await pane.getAttribute("data-state")) === "open") !== open) await (open ? pane.locator("[data-pane-strip]") : pane.getByRole("button", { name: "Tuck the pane away" })).click();
      await expect(pane).toHaveAttribute("data-state", open ? "open" : "tucked");
      await page.mouse.move(0, 0);
      // The pane slides in. It is looked at once it stands still.
      await page.evaluate(() => Promise.allSettled(document.getAnimations().filter((a) => a.effect?.getComputedTiming().endTime !== Infinity).map((a) => a.finished)).then(() => {}));
      for (const spacing of SPACINGS) {
        await spaced(page, spacing);
        expect(await amiss(page, false), `${name}, ${spacing} at ${width}`).toEqual([]);
        if (SHOTS) {
          console.log(`${name}, ${spacing} at ${width}, the pane ${open ? "open" : "shut"}: ${JSON.stringify(await rowsIn(page))}`);
          await page.screenshot({ path: join(SHOTS, `${as}-${spacing}-${width}-pane-${open ? "open" : "shut"}.png`) });
        }
      }
    }
  }
  for (const page of [owners, members]) await page.context().close();
});

// The rail's foot, and Settings' own pages: Nate's words of Dec 19. "We need a section in the rail like Vercel's Sidebar Footer User Menu."
// And: "Your Account needs to be named "Integrations" and moved into settings. People also needs to be moved into settings."

/** mallory has asked to join, and the owner is in Rules. */
const ownerWithOneWaiting = async (browser: import("@playwright/test").Browser, size = { width: 1280, height: 800 }) => {
  const theirs = await (await browser.newContext()).newPage();
  signsInAs("mallory", 9);
  await theirs.goto(`${address}/admin.html?refused`);
  await button(theirs, "Create an account").click();
  await expect(theirs.getByRole("heading", { name: "Your account is made" })).toBeVisible();
  await theirs.context().close();
  const page = await (await browser.newContext({ viewport: size })).newPage();
  signsInAs(owner, 7);
  await signIn(page);
  await inRules(page);
  return page;
};
const who = (page: Page) => page.locator("[data-rail-who]");
const settingsPage = (page: Page) => page.locator("[data-settings-page]");

test("the README's way, on a wide screen: the name at the rail's foot, the gear, then People, and Integrations with Connect an application", async ({ browser }) => {
  const page = await ownerWithOneWaiting(browser);
  // Seen with nothing opened: how many wait.
  await expect(who(page)).toHaveAttribute("aria-label", `${owner}. Your menu. 1 person waits for your yes`);
  // And the name is read whole beside it.
  expect(await who(page).locator("span.truncate").evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true);
  await whole(page, "1-rail-wide-light");
  await page.setViewportSize({ width: 1280, height: 800 });
  // The foot is at the rail's foot, whole, with nothing under it.
  const [rail, at] = [await page.locator('[data-region="rail"]').boundingBox(), await page.locator("[data-rail-foot]").boundingBox()];
  expect(Math.abs(rail!.y + rail!.height - (at!.y + at!.height))).toBeLessThanOrEqual(1);
  await who(page).click();
  const menu = page.locator("[data-rail-menu]");
  await expect(menu.locator("button, a")).toHaveText(["", "1 person waits for your yes", "", "", "", "Home page", "Docs", "Sign out"]);
  await expect(menu.locator("[data-menu-under]")).toHaveText(`Account made with GitHub: ${owner}`);
  for (const [name, to] of [["Home page", "https://www.p-lines.co/"], ["Docs", "https://www.p-lines.co/docs"]] as const) await expect(menu.getByRole("link", { name })).toHaveAttribute("href", to);
  await whole(page, "2-menu-wide-light");
  await menu.getByRole("button", { name: "Settings", exact: true }).click();
  await expect(menu).toHaveCount(0);
  await expect(page.locator("[data-settings-row]")).toHaveText([/Integrations/, /People.*1 waiting/]);
  await page.locator('[data-settings-row="people"]').click();
  await expect(settingsPage(page)).toContainText("mallory");
  await expect(settingsPage(page)).toBeFocused();
  await expect(page.locator('[data-region="top"]')).toContainText("Lines / Settings / People");
  // What else the README names in People, by the page's own words.
  for (const name of ["Admin: mallory", "Member: mallory", "No: mallory", "Keep this key"]) await expect(settingsPage(page).getByRole("button", { name, exact: true })).toHaveCount(1);
  await expect(settingsPage(page).getByRole("heading", { name: "Lines' GitHub App key" })).toHaveCount(1);
  await expect(settingsPage(page)).toContainText("Own tokens only");
  await whole(page, "3-people-wide-light");
  await page.locator('[data-settings-row="integrations"]').click();
  const integrations = settingsPage(page);
  await expect(integrations.getByRole("heading", { name: "Integrations" })).toBeVisible();
  await expect(integrations.getByRole("heading", { name: "Ways in" })).toBeVisible();
  await expect(integrations.getByRole("heading", { name: "Applications" })).toBeVisible();
  await expect(integrations.getByRole("button", { name: "Connect an application" })).toBeVisible();
  await whole(page, "4-integrations-wide-light");
  await page.emulateMedia({ colorScheme: "dark" });
  await whole(page, "4-integrations-wide-dark");
  await who(page).click();
  await whole(page, "2-menu-wide-dark");
  await page.keyboard.press("Escape");
  // Nothing of either, nor of Sign out, is left in Rules.
  await button(page, "Back to Rules").click();
  await expect(settingsPage(page)).toHaveCount(0);
  await expect(page.locator("[data-ruleset]").getByRole("button", { name: /Your account|^People|Sign out/ })).toHaveCount(0);
  await page.context().close();
});

test("the README's way on a phone: the rail's corner first; each page covers the place and not the bottom row; Sign out is the third press", async ({ browser }) => {
  const page = await ownerWithOneWaiting(browser, { width: 390, height: 844 });
  // With the rail shut, the owner is told that something needs them, on the first tab.
  await expect(page.locator('[data-tab="needs"]')).toContainText(/\d/);
  // "with the square button at the bottom left", as the README says it.
  const corner = (await page.locator("[data-phone-rail]").boundingBox())!;
  expect(Math.abs(corner.width - corner.height)).toBeLessThanOrEqual(1);
  expect([corner.x < 40, corner.y + corner.height > 844 - 40]).toEqual([true, true]);
  await page.locator("[data-phone-rail]").click();
  await expect(who(page)).toBeInViewport({ ratio: 1 });
  await whole(page, "5-rail-phone-light");
  await who(page).click();
  const menu = page.locator("[data-rail-menu]");
  await expect(menu).toBeInViewport({ ratio: 1 });
  await whole(page, "6-menu-phone-light");
  // Esc shuts the menu and leaves the rail; again, and the rail goes.
  await page.keyboard.press("Escape");
  await expect(menu).toHaveCount(0);
  await expect(who(page)).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(who(page)).toBeHidden();
  for (const [which, says] of [["people", "mallory"], ["integrations", "Ways in"]] as const) {
    await page.locator("[data-phone-rail]").click();
    await who(page).click();
    await menu.getByRole("button", { name: "Settings", exact: true }).click();
    await expect(page.locator(`[data-settings-row="${which}"]`)).toBeInViewport({ ratio: 1 });
    if (which === "people") await whole(page, "7-settings-phone-light");
    await page.locator(`[data-settings-row="${which}"]`).click();
    // The rail goes as the page comes.
    await expect(who(page)).toBeHidden();
    await expect(settingsPage(page)).toContainText(says);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    for (const scheme of ["light", "dark"] as const) {
      await page.emulateMedia({ colorScheme: scheme });
      await whole(page, `8-${which}-phone-${scheme}`);
    }
    await page.emulateMedia({ colorScheme: "light" });
    // The place's own tab takes a person back to it.
    await page.locator('[data-tab][aria-current="page"]').click();
    await expect(settingsPage(page)).toHaveCount(0);
  }
  // Find, on a phone, to the very place under the page.
  await page.locator("[data-phone-rail]").click();
  await page.locator("[data-rail-settings]").click();
  await page.locator('[data-settings-row="people"]').click();
  await expect(settingsPage(page)).toBeVisible();
  await page.locator("[data-find-open]").click();
  await page.keyboard.type("Rules");
  await whole(page, "16-find-over-people-phone-light");
  await page.locator('[data-find-row="go"]').filter({ hasText: "Rules" }).first().click();
  await expect(settingsPage(page)).toHaveCount(0);
  await expect(page.locator("[data-ruleset]")).toBeVisible();
  await whole(page, "17-after-find-phone-light");
  // The menu's own line for who waits opens People, and the rail goes there too.
  await page.locator("[data-phone-rail]").click();
  await who(page).click();
  await menu.getByRole("button", { name: "1 person waits for your yes" }).click();
  await expect(settingsPage(page)).toContainText("mallory");
  await expect(who(page)).toBeHidden();
  // Three presses: the corner, the name, Sign out.
  await page.locator("[data-phone-rail]").click();
  await who(page).click();
  await menu.getByRole("button", { name: "Sign out" }).click();
  await expect(page).toHaveURL(`${address}/?layout=canvas`);
  await page.context().close();
});

test("a page of Settings on a phone says its name once, over a rule's own page too, which no tab names, so the base would draw the name there itself", async ({ browser }) => {
  const page = await ownerWithOneWaiting(browser, { width: 390, height: 844 });
  const drawn = (name: string) => page.getByRole("heading", { name, exact: true }).evaluateAll((all) => all.filter((h) => h.getBoundingClientRect().height > 2).length);
  const tabs = page.locator('[data-region="tabs"]');
  for (const [which, name] of [["people", "People"], ["integrations", "Integrations"]] as const) {
    await page.goto(`${address}/admin.html?layout=record&of=lines/rule/type&settings=${which}`);
    await expect(settingsPage(page).getByRole("heading", { name, exact: true })).toBeVisible();
    // No tab is marked, which is when the base draws a page's name on a phone.
    await expect(tabs.getByRole("button", { name: "Rules", exact: true })).toBeVisible();
    await expect(tabs.locator("[aria-current]")).toHaveCount(0);
    expect(await drawn(name)).toBe(1);
    await expect(page.locator("[data-page-title]")).toHaveCount(0);
    if (SHOTS) await shot(page, `title-${which}-over-a-rule-390`);
  }
  await page.context().close();
});

test("with the rail hidden: who waits is still said, and Sign out is the third press", async ({ browser }) => {
  const page = await ownerWithOneWaiting(browser);
  await page.locator("[data-rail-toggle]").click();
  await page.mouse.move(900, 400);
  await expect(who(page)).toBeHidden();
  await expect(page.locator("[data-rail-toggle]")).toHaveAttribute("aria-label", /^Show the rail\. \d/);
  await whole(page, "9-rail-hidden-wide-light");
  await page.locator("[data-rail-toggle]").click();
  await who(page).click();
  await page.locator("[data-rail-menu]").getByRole("button", { name: "Sign out" }).click();
  await expect(page).toHaveURL(`${address}/?layout=canvas`);
  await page.context().close();
});

test("by the keyboard alone: the menu opens, the arrows and Tab step through it, Esc gives the focus back, and a page opens and closes", async ({ browser }) => {
  const page = await ownerWithOneWaiting(browser);
  const focused = () => page.evaluate(() => document.activeElement?.getAttribute("aria-label") ?? document.activeElement?.textContent ?? "");
  await who(page).focus();
  await page.keyboard.press("Enter");
  expect(await focused()).toBe("Settings");
  await page.keyboard.press("ArrowDown");
  expect(await focused()).toBe("1 person waits for your yes");
  await page.keyboard.press("ArrowUp");
  await page.keyboard.press("ArrowUp");
  expect(await focused()).toBe("Sign out");
  await page.keyboard.press("Escape");
  await expect(page.locator("[data-rail-menu]")).toHaveCount(0);
  await expect(who(page)).toBeFocused();
  await page.keyboard.press("Enter");
  await page.keyboard.press("Tab");
  await page.keyboard.press("Enter");
  await expect(page.locator('[data-settings-page="people"]')).toBeFocused();
  await page.keyboard.press("Tab");
  await page.keyboard.press("Enter");
  await expect(settingsPage(page)).toHaveCount(0);
  // A Tab past the menu's end shuts it, so it never lies open behind a person.
  await who(page).focus();
  await page.keyboard.press("Enter");
  for (let i = 0; i < 12 && (await page.locator("[data-rail-menu]").count()); i++) await page.keyboard.press("Tab");
  await expect(page.locator("[data-rail-menu]")).toHaveCount(0);
  await page.context().close();
});

test("a page opened by its address has the focus and no ring around it, and one opened by the keyboard has both", async ({ browser }) => {
  const page = await ownerWithOneWaiting(browser);
  const ring = () => settingsPage(page).evaluate((el) => [getComputedStyle(el).outlineStyle, getComputedStyle(el).boxShadow, el.matches(":focus-visible")]);
  await page.goto(`${address}/admin.html?layout=canvas&settings=people`);
  await expect(page.locator('[data-settings-page="people"]')).toBeFocused();
  // The browser would draw it: that is the third word. Without it this would pass with the ring back.
  expect(await ring()).toEqual(["none", "none", true]);
  // The next key goes into the page, and what it lands on has its ring.
  await page.keyboard.press("Tab");
  const back = settingsPage(page).getByRole("button", { name: /^Back to / });
  await expect(back).toBeFocused();
  expect(await back.evaluate((el) => getComputedStyle(el).outlineStyle)).toBe("solid");
  await page.keyboard.press("Enter");
  await expect(settingsPage(page)).toHaveCount(0);
  await who(page).focus();
  await page.keyboard.press("Enter");
  await page.keyboard.press("Tab");
  await page.keyboard.press("Enter");
  await expect(page.locator('[data-settings-page="people"]')).toBeFocused();
  expect((await ring())[0]).toBe("solid");
  // The one top heading is the page's own name, over Rules and over a record, and the place's once the page is closed.
  await expect(page.locator("h1")).toHaveText(["People"]);
  await page.goto(`${address}/admin.html?layout=record&of=lines/rule/type&settings=integrations`);
  await expect(page.locator('[data-settings-page="integrations"]')).toBeVisible();
  await expect(page.locator("h1")).toHaveText(["Integrations"]);
  await page.goto(`${address}/admin.html?layout=canvas`);
  await expect(page.locator("[data-ruleset]")).toBeVisible();
  await expect(page.locator("h1")).toHaveText(["Rules"]);
  await page.context().close();
});

test("the theme in the menu is the one in Settings, it stays after a reload, and System follows the device", async ({ browser }) => {
  const page = await ownerWithOneWaiting(browser);
  const mode = () => page.evaluate(() => document.documentElement.dataset["mode"]);
  const pick = (name: string) => page.locator("[data-rail-menu]").getByRole("button", { name, exact: true });
  await who(page).click();
  await expect(pick("System")).toHaveAttribute("aria-pressed", "true");
  await pick("Dark").click();
  expect(await mode()).toBe("dark");
  await pick("Settings").click();
  await expect(page.locator('[data-setting="Mode"]').getByRole("button", { name: "Dark" })).toHaveAttribute("aria-pressed", "true");
  await page.locator('[data-setting="Mode"]').getByRole("button", { name: "Light" }).click();
  await who(page).click();
  await expect(pick("Light")).toHaveAttribute("aria-pressed", "true");
  await page.reload();
  await inRules(page);
  expect(await mode()).toBe("light");
  await who(page).click();
  await pick("System").click();
  await page.emulateMedia({ colorScheme: "dark" });
  await expect.poll(mode).toBe("dark");
  await page.context().close();
});

test("a page of Settings is left by every way there is to go: a place, Find, the rail, Back; a reload keeps it; and Back finds it again", async ({ browser }) => {
  // Every way there is, one after another, each with its own look.
  test.setTimeout(120_000);
  const page = await ownerWithOneWaiting(browser);
  const opens = async () => {
    await inSettings(page, "people");
    await expect(settingsPage(page)).toBeVisible();
  };
  const gone = async (on: string) => {
    await expect(settingsPage(page), on).toHaveCount(0);
    expect(page.url(), on).not.toContain("settings=");
  };
  await opens();
  await page.reload();
  await expect(settingsPage(page)).toContainText("mallory");
  await page.goBack();
  await gone("the browser's Back");
  await page.goForward();
  await expect(settingsPage(page)).toContainText("mallory");
  await page.locator("[data-rail-back]").click();
  await gone("Back to the rail");
  await opens();
  await page.locator("[data-place-back]").click();
  await gone("the rail's own Back");
  await opens();
  await page.locator("[data-find-open]").click();
  await page.keyboard.type("Needs you");
  await page.locator("[data-find-row]").filter({ hasText: "Needs you" }).first().click();
  await gone("Find");
  await expect(page.locator('[data-layout="brief"]')).toBeVisible();
  // Back from that place finds the page where it was, over Rules.
  await page.goBack();
  await expect(settingsPage(page)).toContainText("mallory");
  // Find, to the very place that is under it.
  await page.locator("[data-find-open]").click();
  await page.keyboard.type("Rules");
  await page.locator("[data-find-row]").filter({ hasText: "Rules" }).first().click();
  await gone("Find, to the place under it");
  await opens();
  await page.locator("[data-find-open]").click();
  await page.keyboard.type("Rules");
  await expect(page.locator('[data-find-row="go"][aria-selected="true"]')).toContainText("Rules");
  await page.keyboard.press("Enter");
  await gone("Find, by Enter, to the place under it");
  await expect(page.locator("[data-ruleset]")).toBeVisible();
  // With the chat on the stage, a page still shows, and the chat is there after it.
  await page.locator("[data-region=dock]").getByRole("button", { name: /^Chat/ }).click();
  await opens();
  await whole(page, "10-people-with-chat-wide-light");
  await button(page, "Back to Rules").click();
  await gone("with the chat open");
  // Swapped, the chat is on the stage: a page takes the stage over it, and gives it back.
  await page.locator('[data-trade="side"]').first().click();
  await expect(page.locator("[data-chat-at]")).toHaveCount(1);
  await opens();
  await whole(page, "12-people-with-chat-swapped-wide-light");
  await page.locator("[data-settings-page]").getByRole("button", { name: /^Back to / }).click();
  await gone("with the chat swapped");
  await expect(page.locator("[data-chat-at]")).toHaveCount(1);
  await page.context().close();
});

test("a long name and a count at the foot: the name is cut and whole in the menu, and the count is not taken for Needs you's, by eye or by ear", async ({ browser }) => {
  const page = await ownerWithOneWaiting(browser);
  const long = "Alexandria Montgomery-Fitzgerald of Lines";
  await made.db.query(`update "lines_user" set "name" = $1 where "login" = $2`, [long, owner]);
  await page.reload();
  await inRules(page);
  const rail = page.locator('[data-region="rail"]');
  // What a screen reader hears for each: the foot's says whose menu it is and who waits. Needs you's says what needs you.
  await expect(rail.getByRole("button", { name: `${long}. Your menu. 1 person waits for your yes`, exact: true })).toBeVisible();
  await expect(rail.getByRole("button", { name: /^Needs you 1 thing needs you$/ })).toBeVisible();
  // Cut, with its end marked, and never pushing the count or the dots out of the rail.
  for (const part of [who(page).locator(".wx-count"), who(page).locator("svg")]) await expect(part).toBeInViewport({ ratio: 1 });
  expect(await rail.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true);
  for (const scheme of ["light", "dark"] as const) {
    await page.emulateMedia({ colorScheme: scheme });
    await whole(page, `14-long-name-wide-${scheme}`);
    await who(page).click();
    await expect(page.locator("[data-menu-name]")).toHaveText(long);
    expect(await page.locator("[data-menu-name]").evaluate((el) => el.scrollWidth <= el.clientWidth && getComputedStyle(el).textOverflow !== "ellipsis")).toBe(true);
    await whole(page, `15-long-name-menu-wide-${scheme}`);
    await page.keyboard.press("Escape");
  }
  await page.context().close();
});

// A copy from before Dec 20 whose LINES_ADMINS names someone by the handle alone, where Lines knows no number for it: whoever has the
// handle waits, and is told the one setting that lets its owner in. Last, so no later check counts one more who waits.
test("one LINES_ADMINS names by the handle alone, with no number known, waits and is told what to set on Vercel", async ({ browser }) => {
  const was = env["LINES_ADMINS"] ?? "";
  env["LINES_ADMINS"] = `${was},dana`;
  try {
    const theirs = await (await browser.newContext()).newPage();
    signsInAs("dana", 12);
    await signIn(theirs);
    await expect(theirs.getByRole("heading", { name: "Your account is made" })).toBeVisible();
    const told = theirs.locator("[data-to-set]");
    await expect(told).toContainText("Is this your own Lines? It names you by your GitHub handle, and a handle can change hands.");
    await expect(told).toContainText("On Vercel, in this project's Settings, Environment Variables, write yourself in LINES_ADMINS as dana:12, and deploy again. Then you are in.");
    await expect(theirs.locator("[data-ruleset]")).toHaveCount(0);
    expect(await theirs.evaluate(async () => (await fetch("/eve/v1/lines/rules")).status)).toBe(403);
    await theirs.context().close();
  } finally {
    env["LINES_ADMINS"] = was;
  }
});

test("a card marked Done stays done through a load that could not read it, and the Brief says what was not read; light, dark and a phone", async ({ browser }) => {
  test.setTimeout(90_000);
  const page = await ownerWithOneWaiting(browser);
  const cards = page.locator('[data-card^="waiting-"]');
  const notRead = page.getByText("Lines could not read the people who wait for your yes just now. Reload the page to look again.");
  await page.goto(`${address}/admin.html?layout=brief`);
  await expect(cards.first()).toBeVisible();
  await expect(notRead).toHaveCount(0);
  await cards.first().getByRole("button", { name: "Done", exact: true }).click();
  await expect(cards.first()).toHaveAttribute("data-receipt", "");
  // One load where People does not answer: no card, and the Brief says why. At a glance never says that nothing waits.
  await page.route("**/eve/v1/lines/people", (r) => r.fulfill({ status: 503, contentType: "application/json", body: JSON.stringify({ why: "Made up: no database." }) }));
  await page.reload();
  await expect(notRead).toBeVisible();
  await expect(cards).toHaveCount(0);
  await expect(page.locator('[data-region="glance"]')).toContainText("Not read");
  // Nor does the Brief say that nothing waits, or that this is all: only what it could read.
  await expect(page.locator("[data-hello] p").first()).toHaveText("Nothing needs you in what I could read.");
  await expect(page.locator("[data-feed-end]")).toContainText("That is all I could read.");
  await whole(page, "18-not-read-wide-light");
  await page.emulateMedia({ colorScheme: "dark" });
  await whole(page, "18-not-read-wide-dark");
  await page.emulateMedia({ colorScheme: "light" });
  await page.setViewportSize({ width: 390, height: 844 });
  await expect(notRead).toBeVisible();
  await whole(page, "18-not-read-phone-light");
  await page.setViewportSize({ width: 1280, height: 800 });
  // Read again: the card is there, and still done, with no word of a change.
  await page.unroute("**/eve/v1/lines/people");
  await page.reload();
  await expect(cards.first()).toHaveAttribute("data-receipt", "");
  await expect(page.getByText("Changed since you marked it done.")).toHaveCount(0);
  await expect(notRead).toHaveCount(0);
  await expect(page.locator("[data-feed-end]")).toContainText("That is all of it.");
  await page.context().close();
});

// The four checks the orchestrator added on Dec 21, over the five changes of that night: here, and the race's card in types-race.spec.ts.
const railGoes = (page: Page, name: string) => page.locator('[data-region="rail"]').getByRole("button", { name }).first().click();

test("a rule half written is there again, as it was left, after Open it on a draft sent to the owner and the way back by the rail", async ({ browser }) => {
  test.setTimeout(90_000);
  await sentDraft();
  const page = await (await browser.newContext({ viewport: { width: 1280, height: 800 } })).newPage();
  signsInAs(owner, 7);
  await signIn(page);
  await inRules(page);
  await write(page, "half-written");
  await page.locator('[data-rule-option="1"]').getByLabel("Sentence").fill("");
  const form = page.locator("[data-write]");
  // What every field of the form holds, and how far down it is.
  const fields = () => form.locator("input, textarea, select").evaluateAll((all) => all.map((e) => ((e as HTMLInputElement).type === "checkbox" ? (e as HTMLInputElement).checked : (e as HTMLInputElement).value)));
  const down = () => form.evaluate((e) => (e.getRootNode() as ShadowRoot).host.scrollTop);
  await form.evaluate((e) => (e.getRootNode() as ShadowRoot).host.scrollTo(0, 180));
  await expect.poll(down).toBe(180);
  await page.waitForTimeout(300);
  const left = await fields();
  expect(left).toContain("half-written");
  const asLeft = async () => {
    await expect(form).toBeVisible();
    expect(await fields()).toEqual(left);
    await expect.poll(down).toBe(180);
  };
  for (const _ of ["first", "again"]) {
    await railGoes(page, "Needs you");
    await sentCard(page).locator("[data-open-it]").click();
    await expect(row(page, "stale")).toBeInViewport({ timeout: 15_000 });
    await expect(form).toHaveCount(0);
    // It is in the list too, with its own way in.
    await expect(row(page, "half-written").getByRole("button", { name: "Keep writing" })).toBeVisible();
    await railGoes(page, "Needs you");
    await expect(sentCard(page)).toBeVisible();
    await railGoes(page, "Rules");
    await asLeft();
  }
  // A reload after a card was followed opens it as well.
  await railGoes(page, "Needs you");
  await sentCard(page).locator("[data-open-it]").click();
  await expect(row(page, "stale")).toBeInViewport({ timeout: 15_000 });
  await page.reload();
  await asLeft();
  expect((await made.db.query(`select "id" from "lines_drafts"`)).rows.length).toBe(1);
  await page.context().close();
});

test("Open it by the keyboard, with Enter: a person waiting opens People, and a draft sent shows its row", async ({ browser }) => {
  test.setTimeout(90_000);
  await sentDraft();
  const page = await ownerWithOneWaiting(browser);
  /** Tab from the card's own top until its Open it has the focus, as a person at the keyboard gets there. */
  const enterOn = async (card: string) => {
    await page.goto(`${address}/admin.html?layout=brief`);
    const press = page.locator(`${card} [data-open-it]`).first();
    await expect(press).toBeVisible();
    for (let i = 0; i < 80 && !(await press.evaluate((e) => e === document.activeElement)); i++) await page.keyboard.press("Tab");
    await expect(press).toBeFocused();
    await page.keyboard.press("Enter");
  };
  await enterOn('[data-card^="waiting-"]');
  await expect(settingsPage(page)).toHaveAttribute("data-settings-page", "people");
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await enterOn(`[data-card="sent-${SENT}"]`);
  await expect(row(page, "stale")).toBeInViewport({ timeout: 15_000 });
  await expect(row(page, "stale")).toBeFocused();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  expect((await made.db.query(`select "id" from "lines_drafts"`)).rows.length).toBe(1);
  await page.context().close();
});

test("two tabs: one tab's read fails while the other marks a card Done, and neither loses the other's mark, nor brings back one undone", async ({ browser }) => {
  test.setTimeout(90_000);
  await sentDraft();
  const one = await ownerWithOneWaiting(browser);
  const two = await one.context().newPage();
  const person = (page: Page) => page.locator('[data-card^="waiting-"]').first();
  const draft = sentCard;
  const done = (card: import("@playwright/test").Locator) => card.getByRole("button", { name: "Done", exact: true }).click();
  const kept = () => one.evaluate(() => Object.keys(JSON.parse(Object.entries(localStorage).find(([k]) => k.startsWith("wx.lines.brief."))?.[1] ?? "{}").done ?? {}).map((id) => id.split("-")[0]).sort());
  await one.goto(`${address}/admin.html?layout=brief`);
  await expect(person(one)).toBeVisible();
  // The other tab's read of People is under way when the mark is made here, and then it fails.
  let fail = () => {};
  const until = new Promise<void>((r) => (fail = r));
  await two.route("**/eve/v1/lines/people", async (r) => (await until, r.fulfill({ status: 503, contentType: "application/json", body: JSON.stringify({ why: "Made up: no database." }) })));
  await two.goto(`${address}/admin.html?layout=brief`);
  await done(person(one));
  await expect(person(one)).toHaveAttribute("data-receipt", "");
  fail();
  await expect(two.getByText("Lines could not read the people who wait for your yes just now.")).toBeVisible();
  await expect(person(two)).toHaveCount(0);
  await expect(draft(two)).toBeVisible();
  expect(await kept()).toEqual(["waiting"]);
  // Marked in the tab that could not read: here at once, and the first mark stays.
  await done(draft(two));
  await expect(draft(one)).toHaveAttribute("data-receipt", "");
  await expect(person(one)).toHaveAttribute("data-receipt", "");
  expect(await kept()).toEqual(["sent", "waiting"]);
  // The failing tab again, and then this one: both marks are in both.
  await two.reload();
  await expect(draft(two)).toHaveAttribute("data-receipt", "");
  expect(await kept()).toEqual(["sent", "waiting"]);
  // Undone here, it is not brought back by a press in the tab that cannot see it.
  await person(one).getByRole("button", { name: "Undo", exact: true }).click();
  await expect(person(one)).not.toHaveAttribute("data-receipt", "");
  await draft(two).getByRole("button", { name: "Undo", exact: true }).click();
  await expect(draft(one)).not.toHaveAttribute("data-receipt", "");
  expect(await kept()).toEqual([]);
  await done(person(one));
  await done(draft(two));
  await two.unroute("**/eve/v1/lines/people");
  for (const page of [two, one]) {
    await page.reload();
    await expect(person(page)).toHaveAttribute("data-receipt", "");
    await expect(draft(page)).toHaveAttribute("data-receipt", "");
    await expect(page.getByText("Changed since you marked it done.")).toHaveCount(0);
  }
  await one.context().close();
});

test("Rules that takes over 5 seconds to read holds no card back: the cards come, the Brief says the lines were not read, and a reload clears it", async ({ browser }) => {
  test.setTimeout(90_000);
  await sentDraft();
  const page = await ownerWithOneWaiting(browser);
  const notRead = page.getByText("Lines could not read the lines your races propose just now. Reload the page to look again.");
  let answer = () => {};
  const until = new Promise<void>((r) => (answer = r));
  await page.route("**/eve/v1/lines/rules", async (r) => (await until, r.continue()));
  await page.goto(`${address}/admin.html?layout=brief`);
  const from = Date.now();
  await expect(page.locator('[data-card^="waiting-"]').first()).toBeVisible({ timeout: 15_000 });
  // Rules has not answered still. The cards waited for it, and no longer than they should.
  expect(Date.now() - from).toBeLessThan(8000);
  await expect(sentCard(page)).toBeVisible();
  await expect(notRead).toBeVisible();
  await expect(page.locator('[data-region="glance"]')).toContainText("2 or more");
  // Nor is a count of rules said from when the page was built.
  await expect(page.locator('[data-region="glance"]')).toContainText("Not read rules signed");
  await whole(page, "18-slow-rules-wide-light");
  // Rules answers at last. What the Brief says stays until the page is loaded again, as it says itself.
  const answered = page.waitForResponse("**/eve/v1/lines/rules");
  answer();
  await (await answered).finished();
  await expect(notRead).toBeVisible();
  await page.unroute("**/eve/v1/lines/rules");
  await page.reload();
  await expect(sentCard(page)).toBeVisible();
  await expect(notRead).toHaveCount(0);
  await expect(page.locator('[data-region="glance"]')).not.toContainText("or more");
  await expect(page.locator('[data-region="glance"]')).toContainText("0 rules signed");
  await page.context().close();
});

test("a draft sent to the owner that the server does not let go: Keep writing and Convert open and convert nothing, and the row says so; one whose answer is lost opens, once", async ({ browser }) => {
  test.setTimeout(90_000);
  // Ready to convert, so both presses show.
  const ready = { id: "stale", question: "Is it stale?", options: [{ id: "stale", sentence: "Nothing new in a year." }, { id: "not-stale", sentence: "Something new." }] };
  await made.db.query(`insert into "lines_drafts" ("id", "by", "key", "rule", "labels") values ($1, 'bo', 'k1', $2, $3)`, [SENT, JSON.stringify(ready), JSON.stringify({ project: "eve", workflow: "new-issues", type: "mark", tags: [] })]);
  const held = async () => (await made.db.query(`select "id" from "lines_drafts"`)).rows.length;
  const page = await (await browser.newContext({ viewport: { width: 1280, height: 800 } })).newPage();
  signsInAs(owner, 7);
  await signIn(page);
  await inRules(page);
  const own = row(page, "stale");
  await expect(own).toContainText("Sent by bo");
  let meets: "refuses" | "loses" | null = "refuses";
  await page.route("**/eve/v1/lines/drafts", async (r) => {
    if (r.request().method() !== "POST" || meets === null) return r.continue();
    if (meets === "refuses") return r.fulfill({ status: 503, contentType: "application/json", body: JSON.stringify({ why: "Made up: no database." }) });
    // The server does it, and its answer never comes.
    await r.fetch();
    await r.abort();
  });
  const NO_ANSWER = "This Lines did not answer. The draft is still here, so try again.";
  for (const press of ["Keep writing", "Convert"]) {
    const asked = page.waitForResponse((r) => r.url().endsWith("/eve/v1/lines/drafts") && r.request().method() === "POST");
    await own.getByRole("button", { name: press, exact: true }).click();
    await asked;
    await expect(own).toContainText(NO_ANSWER);
    await expect(page.locator("[data-write]")).toHaveCount(0);
    await expect(own).toHaveCount(1);
    await expect(own).toContainText("Sent by bo");
    expect(await held()).toBe(1);
    // A look at Rules again takes the words away, so the next press is seen to say them itself.
    await inRules(page);
    await expect(own).toContainText("Sent by bo");
    await expect(own).not.toContainText(NO_ANSWER);
  }
  await page.setViewportSize({ width: 390, height: 844 });
  await own.getByRole("button", { name: "Keep writing" }).click();
  // On a phone the words come under the row's buttons, and are brought into view, as Delete's are.
  await expect(own.getByText(NO_ANSWER)).toBeInViewport({ ratio: 1 });
  for (const colorScheme of ["dark", "light"] as const) {
    await page.emulateMedia({ colorScheme });
    await whole(page, `27-refused-take-phone-${colorScheme}`);
  }
  await page.setViewportSize({ width: 1280, height: 800 });
  // Its answer is lost, and it is gone on reading again: it opens from the words the page holds, and is there once.
  meets = "loses";
  await own.getByRole("button", { name: "Keep writing" }).click();
  await expect(page.locator("[data-write]")).toBeVisible();
  await expect(page.locator("[data-rule-question]")).toHaveValue("Is it stale?");
  expect(await held()).toBe(0);
  await button(page, "Back to Rules").first().click();
  await expect(own).toHaveCount(1);
  await expect(own).not.toContainText("Sent by bo");
  await page.reload();
  await expect(own).toHaveCount(1);
  await page.context().close();
});

test("the buttons of a rule's row, a draft's or an accepted one's, and of a person's in People, stay together: beside its words on a wide screen, and under them, from their left edge, on a phone; light and dark", async ({ browser }) => {
  test.setTimeout(90_000);
  const ready = { id: "stale", question: "Is it stale?", options: [{ id: "stale", sentence: "Nothing new in a year." }, { id: "not-stale", sentence: "Something new." }] };
  await made.db.query(`insert into "lines_drafts" ("id", "by", "key", "rule", "labels") values ($1, 'bo', 'k1', $2, $3)`, [SENT, JSON.stringify(ready), JSON.stringify({ project: "eve", workflow: "new-issues", type: "mark", tags: [] })]);
  const page = await ownerWithOneWaiting(browser);
  /** Where each button of a row is, and where the words they stand beside, or under, are. */
  const placed = async (at: Locator) => {
    const buttons = at.locator("[data-row-buttons] button");
    const boxes = await buttons.evaluateAll((all) => all.map((b) => { const r = b.getBoundingClientRect(); return { top: Math.round(r.top), left: r.left, right: r.right }; }));
    const words = await at.locator("[data-row-buttons]").evaluate((g) => { const r = g.previousElementSibling!.getBoundingClientRect(); return { top: r.top, bottom: r.bottom, left: r.left, right: r.right }; });
    return { names: await buttons.allInnerTexts(), boxes, words };
  };
  const people = page.locator("[data-people]");
  for (const [size, viewport] of [["wide", { width: 1280, height: 800 }], ["phone", { width: 390, height: 844 }]] as const) {
    await page.setViewportSize(viewport);
    for (const [what, names] of [["draft", ["Delete", "Keep writing", "Convert"]], ["rule", ["Label cases", "Race", "Where it runs", "Copy to project", "Turn off", "Undo"]], ["person", ["Admin", "Member", "No"]]] as const) {
      await page.goto(`${address}/admin.html?layout=canvas${what === "person" ? "&settings=people" : ""}`);
      const at = what === "person" ? people.locator('[data-person="mallory"]') : row(page, what === "draft" ? "stale" : "area");
      await expect(at.locator("[data-row-buttons] button")).toHaveCount(names.length);
      const { names: seen, boxes, words } = await placed(at);
      expect(seen).toEqual(names);
      // One line, whatever the size, but for the six of an accepted rule on a phone, which take more than one.
      const lines = [...new Set(boxes.map((b) => b.top))].map((top) => boxes.filter((b) => b.top === top));
      if (what === "rule" && size === "phone") expect(lines.length).toBeGreaterThan(1);
      else expect(lines.length).toBe(1);
      if (size === "phone") {
        expect(boxes[0]!.top).toBeGreaterThanOrEqual(Math.floor(words.bottom));
        for (const line of lines) {
          expect(Math.abs(line[0]!.left - words.left)).toBeLessThanOrEqual(1);
          expect(line.at(-1)!.right).toBeLessThanOrEqual(390);
        }
      } else expect(boxes[0]!.left).toBeGreaterThanOrEqual(words.right);
      await at.scrollIntoViewIfNeeded();
      for (const colorScheme of ["light", "dark"] as const) {
        await page.emulateMedia({ colorScheme });
        await whole(page, `28-${what}-buttons-${size}-${colorScheme}`);
      }
    }
  }
  await page.context().close();
});

/** What a press did not do, said at the top of Rules, is in a warning's frame, and seen whole, under the slim bar and not behind it, where the press left it. With a picture, light and dark. */
const seenWhole = async (page: Page, said: Locator, name: string) => {
  await expect(said).toBeFocused();
  await expect(said).toHaveAttribute("data-said", "no");
  await expect(said.locator('[data-wx-never-folded="warning"]')).toHaveCount(1);
  const under = async () => (await said.boundingBox())!.y - (await bar(page).boundingBox().then((b) => b!.y + b!.height));
  await expect.poll(under).toBeGreaterThanOrEqual(0);
  // The room kept is the bar's own height, all of it, however many lines it takes.
  const kept = await bar(page).evaluate((el) => ({ kept: Number.parseFloat(getComputedStyle((el.getRootNode() as ShadowRoot).host).scrollPaddingTop), tall: el.getBoundingClientRect().height }));
  expect(Math.abs(kept.kept - kept.tall)).toBeLessThanOrEqual(1);
  const box = (await said.boundingBox())!;
  expect(box.y + box.height).toBeLessThanOrEqual(page.viewportSize()!.height);
  expect(await said.evaluate((e) => e.scrollWidth <= e.clientWidth)).toBe(true);
  for (const colorScheme of ["dark", "light"] as const) {
    await page.emulateMedia({ colorScheme });
    await whole(page, `${name}-${colorScheme}`);
  }
};

test("a draft sent again since the page read it, and the answer lost: no press takes it, the row says so and shows the newer words, and the next press converts those", async ({ browser }) => {
  test.setTimeout(90_000);
  const words = (question: string) => JSON.stringify({ id: "stale", question, options: [{ id: "stale", sentence: "Nothing new in a year." }, { id: "not-stale", sentence: "Something new." }] });
  await made.db.query(`insert into "lines_drafts" ("id", "by", "key", "rule", "labels") values ($1, 'bo', 'k1', $2, $3)`, [SENT, words("Is it stale?"), JSON.stringify({ project: "eve", workflow: "new-issues", type: "mark", tags: [] })]);
  const page = await (await browser.newContext({ viewport: { width: 390, height: 844 } })).newPage();
  signsInAs(owner, 7);
  await signIn(page);
  await inRules(page);
  const commits = () => gitHub.messages().length;
  const before = commits();
  await expect(row(page, "stale")).toContainText("Is it stale?");
  // Bo sends it again: the same draft, with other words, in place.
  let lost = 0;
  await page.route("**/eve/v1/lines/drafts", async (r) => {
    if (r.request().method() !== "POST" || lost) return r.continue();
    // The server hears the first press, and its answer never comes.
    lost++;
    await r.fetch();
    await r.abort();
  });
  for (const [n, press] of ["Keep writing", "Convert"].entries()) {
    const now = ["Has it had nothing new in a year?", "Has it had nothing new in two years?"][n]!;
    await made.db.query(`update "lines_drafts" set "rule" = $2, "sent_at" = now() where "id" = $1`, [SENT, words(now)]);
    await row(page, "stale").getByRole("button", { name: press, exact: true }).click();
    const said = row(page, "stale").getByText("It was sent again since this page read it. So it was left as it is. Read it as it is now, and press again.");
    await expect(said).toBeVisible();
    await expect(row(page, "stale")).toHaveCount(1);
    await expect(row(page, "stale")).toContainText(now);
    await expect(row(page, "stale")).toContainText("Sent by bo");
    await expect(page.locator("[data-write]")).toHaveCount(0);
    expect([lost, commits(), file("rules/stale/rule.json"), (await made.db.query(`select 1 from "lines_drafts"`)).rows.length]).toEqual([1, before, "null", 1]);
    // On a phone the words come under the row's buttons, and are brought into view.
    await expect(said).toBeInViewport({ ratio: 1 });
  }
  await row(page, "stale").getByRole("button", { name: "Convert", exact: true }).click();
  await expect(row(page, "stale")).toContainText("Accepted");
  expect(JSON.parse(file("rules/stale/rule.json")).question).toBe("Has it had nothing new in two years?");
  await page.context().close();
});

test("Convert on a draft sent to the owner that would replace a rule asks where it can be read, though the row it was pressed on has gone, and replaces nothing before a yes", async ({ browser }) => {
  test.setTimeout(90_000);
  // An id Rules holds already, accepted.
  const over = { id: "area", question: "Pick the part of the app this is about.", options: [{ id: "front", sentence: "What a person sees." }, { id: "back", sentence: "What runs on the server." }] };
  await made.db.query(`insert into "lines_drafts" ("id", "by", "key", "rule", "labels") values ($1, 'bo', 'k1', $2, $3)`, [SENT, JSON.stringify(over), JSON.stringify({ project: "eve", workflow: "new-issues", type: "mark", tags: [] })]);
  const page = await (await browser.newContext({ viewport: { width: 390, height: 844 } })).newPage();
  signsInAs(owner, 7);
  await signIn(page);
  await inRules(page);
  const now = () => [file("rules/area/rule.json"), gitHub.messages().length];
  const before = now();
  const drafts = row(page, "area").filter({ has: page.getByText("Draft", { exact: true }) });
  await expect(drafts).toContainText("Sent by bo");
  await drafts.getByRole("button", { name: "Convert", exact: true }).click();
  // It is the owner's own draft now, so the row that was pressed is not there to say it: the top of Rules does.
  const ask = page.locator("[data-said]");
  await expect(ask).toContainText("Rules already holds area, and Convert would replace its words. Press Convert again to replace it");
  expect((await drawnLines(ask)).at(-1)!.split(" ").length).toBeGreaterThan(1);
  await expect(ask).toBeInViewport();
  await expect(drafts).toHaveCount(1);
  await expect(drafts).not.toContainText("Sent by bo");
  expect(now()).toEqual(before);
  await seenWhole(page, ask, "29-sent-convert-asks-phone");
  // A press within half a second of the ask is no yes, so this one comes later.
  await page.waitForTimeout(700);
  await drafts.getByRole("button", { name: "Convert", exact: true }).click();
  await expect(drafts).toHaveCount(0);
  await expect.poll(() => JSON.parse(file("rules/area/rule.json")).question).toBe(over.question);
  await page.context().close();
});
