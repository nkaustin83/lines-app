// The hosted workbench, from a visitor's first look to an admin's commit: the built pages, this Lines' own routes, and a
// browser. GitHub is made up, at both ends: its sign-in page, and the repo the rules are in.
import { spawnSync } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { createServer, type Server } from "node:http";
import { tmpdir } from "node:os";
import { extname, join, normalize } from "node:path";
import { fileURLToPath } from "node:url";

import { expect, type Page, test } from "@playwright/test";
import { betterAuth } from "better-auth";
import { getMigrations } from "better-auth/db/migration";

import { PGlite } from "@electric-sql/pglite";
import { convert, giveYes } from "@eve-lines/rules";
import { githubRepo } from "@eve-lines/rules/github";

import { type StandIn, standInGitHub } from "../../../packages/rules/test/stand-in-github.ts";
import { yesesFor } from "../src/ruleset/made-up-folder.ts";
import { hostedRoutes } from "../server/hosted.ts";
import { madeUpAuth, madeUpGitHub, TOKEN, CLIENT_SECRET } from "../server/made-up-auth.mjs";
import { type Auth, signInOptions } from "../server/sign-in.ts";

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
const file = (path: string) => gitHub.files()[path] ?? "null";
const env: Record<string, string> = {};

test.beforeAll(async () => {
  test.setTimeout(120_000);
  dir = mkdtempSync(join(tmpdir(), "lines-hosted-"));
  const run = (command: string) => {
    const r = spawnSync(command, { cwd: fileURLToPath(new URL("..", import.meta.url)), shell: true, encoding: "utf8" });
    expect(r.status, `${r.stdout}${r.stderr}`).toBe(0);
  };
  run(`pnpm exec vite build --outDir "${dir}" --emptyOutDir`);
  run(`pnpm exec vite build --mode admin --outDir "${dir}" --emptyOutDir=false`);
  run(`node scripts/check-hosted.mjs "${dir}"`);

  const rules = { giveYes, convert, githubRepo: (at: Parameters<typeof githubRepo>[0]) => githubRepo({ ...at, send: gitHub.send }) };
  globalThis.fetch = signsIn.fetch;
  const routes = hostedRoutes(rules, { env, auth: () => auth });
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
  Object.assign(env, { BETTER_AUTH_URL: address, BETTER_AUTH_SECRET: "a made-up Secret 4 the tests, long enough", LINES_GITHUB_CLIENT_ID: "Iv23made", LINES_GITHUB_CLIENT_SECRET: CLIENT_SECRET, LINES_ADMINS: `${owner},ana`, LINES_RULES_REPO: `${owner}/lines`, LINES_RULES_BRANCH: "main" });
  auth = (await madeUpAuth({ betterAuth, getMigrations, PGlite, signInOptions }, env)).auth;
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
  await write(page);
  await button(page, "Convert").click();
  await expect(page.getByText("Only Lines' owner can accept. Nothing changed.").first()).toBeVisible();
  expect(gitHub.messages().length).toBe(writes);
});

test("someone who is not an admin is told to ask the owner, and is not let in", async ({ page }) => {
  signsInAs("mallory", 9);
  await signIn(page);
  await expect(page.getByText("Only this Lines' admins can sign in. Ask its owner to add you.")).toBeVisible();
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
