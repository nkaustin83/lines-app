// An owner who claimed Lines by email presses Convert, and it is a commit in their repo naming them: C12 break 7, Dec 17. On copy 2,
// Convert said "Nobody can accept yet: Lines has no owner set", since the page took config/owner.json's GitHub handle alone, and an
// email owner has none. A stranger's copy, as the one-button path leaves it: a setup code and Resend, the owner kept by the setup
// page from an email sign-in, and the copy's own App writing for them. Light and dark. GitHub and Resend are stand-ins, and the
// rules repo is packages/rules' own stand-in, written by the real convert.
import { existsSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { createServer, type Server } from "node:http";
import { tmpdir } from "node:os";
import { extname, join, normalize } from "node:path";

import { type Browser, expect, type Page, test } from "@playwright/test";
import { PGlite } from "@electric-sql/pglite";
import { betterAuth } from "better-auth";
import { getMigrations } from "better-auth/db/migration";
import { emailOTP } from "better-auth/plugins";
import { convert, giveYes } from "@eve-lines/rules";
import { githubRepo } from "@eve-lines/rules/github";

import { type StandIn, standInGitHub } from "../../../packages/rules/test/stand-in-github.ts";
import { build } from "./build.ts";
import { hostedRoutes, type Rules } from "../server/hosted.ts";
import { madeUpAuth, TOKEN } from "../server/made-up-auth.mjs";
import { forgetSettings, settingsEnv, settingsVersion } from "../server/settings.ts";
import { type Auth, type Env, signInOptions } from "../server/sign-in.ts";

test.describe.configure({ mode: "serial" });
const ROOT = new URL("../../../", import.meta.url);
const text = (path: string) => readFileSync(new URL(path, ROOT), "utf8");
const SQL = text("apps/workbench/server/tables.sql");
const SHOTS = process.env["LINES_SHOTS"];
const shot = async (page: Page, name: string) => void (SHOTS && (await page.screenshot({ path: join(SHOTS, `${name}.png`), fullPage: true })));
const RULES = ["area", "has-proof", "priority", "type"];

let dir = "";
let server: Server;
let address = "";
let made: Awaited<ReturnType<typeof madeUpAuth>>;
const base: Record<string, string | undefined> = {};
const env = settingsEnv(base as Env);
let auth: Auth | null = null;
let builtAt = -1;
let mail: { to: string[]; text: string }[] = [];
let gitHub: StandIn | null = null;
const realFetch = globalThis.fetch;
const file = (path: string) => gitHub?.files()[path] ?? "null";

test.beforeAll(async () => {
  test.setTimeout(120_000);
  dir = mkdtempSync(join(tmpdir(), "lines-email-owner-"));
  build(`pnpm exec vite build --mode admin --outDir "${dir}" --emptyOutDir`);
  build(`pnpm exec vite build --mode setup --outDir "${dir}" --emptyOutDir=false`);
  globalThis.fetch = (async (input: string | URL | Request, init: RequestInit = {}) => {
    const url = String(input instanceof Request ? input.url : input);
    if (url === "https://api.resend.com/emails") return (mail.push(JSON.parse(String(init.body))), Response.json({ id: "x" }));
    throw new Error(`plain fetch to ${url}`);
  }) as typeof fetch;
  const authNow = (): Auth | null => {
    if (builtAt !== settingsVersion()) {
      const o = signInOptions(env, made.pool, { emailOTP: emailOTP as never });
      auth = o ? (betterAuth({ ...o, logger: { disabled: true } } as never) as unknown as Auth) : null;
      builtAt = settingsVersion();
    }
    return auth;
  };
  // The real convert and yes, on packages/rules' stand-in repo; and the copy's own App's token, as C6 gives one with no GitHub.
  const rules = { giveYes, convert, githubRepo: (at: Parameters<typeof githubRepo>[0]) => githubRepo({ ...at, send: (...a: Parameters<typeof fetch>) => gitHub!.send(...a) }) };
  // A stranger's copy: config/owner.json as deployed names no one, and no GitHub owner.
  const routes = hostedRoutes(rules as unknown as Rules, { owner: null, ownerLines: null, env, auth: authNow, pool: () => made.pool as never, base: base as Env, appToken: async () => TOKEN, slackLink: (a: string) => `https://api.slack.com/apps?new_app=1&manifest_json=${encodeURIComponent(JSON.stringify({ url: a }))}` });
  const TYPES: Record<string, string> = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".woff2": "font/woff2", ".ico": "image/x-icon" };
  server = createServer(async (req, res) => {
    const url = new URL(req.url ?? "/", address);
    const route = routes.find((r) => r.path === url.pathname && r.method === req.method);
    if (route) {
      const body: Buffer[] = [];
      for await (const c of req) body.push(c as Buffer);
      const got = await route.handler(new Request(url, { method: req.method ?? "GET", headers: Object.entries(req.headers).flatMap(([k, v]): [string, string][] => (typeof v === "string" ? [[k, v]] : [])), ...(body.length ? { body: Buffer.concat(body) } : {}) }));
      return void res.writeHead(got.status, { ...Object.fromEntries(got.headers), ...(got.headers.getSetCookie().length ? { "set-cookie": got.headers.getSetCookie() } : {}) }).end(Buffer.from(await got.arrayBuffer()));
    }
    const path = normalize(decodeURIComponent(url.pathname)).replace(/^[\\/]+/, "");
    const at = join(dir, path || "index.html");
    if (!at.startsWith(dir) || !existsSync(at)) return void res.writeHead(404).end();
    res.writeHead(200, { "content-type": TYPES[extname(at)] ?? "application/octet-stream" }).end(readFileSync(at));
  });
  await new Promise<void>((up) => server.listen(0, "127.0.0.1", up));
  const at = server.address();
  address = `http://localhost:${typeof at === "object" && at ? at.port : 0}`;
  Object.assign(base, {
    BETTER_AUTH_URL: address, BETTER_AUTH_SECRET: "a made-up Secret 4 the tests, long enough", LINES_SETUP_CODE: "made-up setup code", RESEND_API_KEY: "re_madeUpKey123", LINES_EMAIL_FROM: "Lines <sign-in@lines.example>",
    LINES_RULES_REPO: "dana/rules", LINES_RULES_BRANCH: "main", LINES_RULES_VIA: "commit",
  });
  made = await madeUpAuth({ betterAuth, getMigrations, PGlite, signInOptions: (e: Env, pool: unknown) => signInOptions(e, pool, { emailOTP: emailOTP as never }) }, base as Env);
  for (const t of ["lines_settings", "lines_app", "lines_codes", "lines_drafts", "lines_labels", "lines_races"]) await made.db.query(new RegExp(`create table if not exists "${t}"[^;]*;`).exec(SQL)![0]);
});
test.afterAll(() => {
  globalThis.fetch = realFetch;
  server?.close();
  if (dir) rmSync(dir, { recursive: true, force: true });
});

const button = (page: Page, name: string) => page.getByRole("button", { name, exact: true });
const row = (page: Page, id: string) => page.locator(`[data-rule-row="${id}"]`);
const codeFor = (email: string) => /\b(\d{6})\b/.exec([...mail].reverse().find((m) => m.to.includes(email))?.text ?? "")?.[1] ?? "";
const fresh = async (browser: Browser, colorScheme: "light" | "dark") => {
  const context = await browser.newContext({ colorScheme });
  await context.route(/^https:\/\/(github\.com|api\.slack\.com)\//, (route) => route.abort());
  return context.newPage();
};
/** A new rule, written by hand in Rules. */
const write = async (page: Page, id: string) => {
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

test("an owner who claimed Lines by email converts a rule, and the commit names them by their Lines account; light and dark", async ({ browser }) => {
  test.setTimeout(120_000);
  for (const scheme of ["light", "dark"] as const) {
    for (const t of ["lines_session", "lines_account", "lines_user", "lines_verification", "lines_rate_limit", "lines_codes", "lines_settings", "lines_app", "lines_drafts", "lines_labels"]) await made.db.query(`delete from "${t}"`);
    forgetSettings();
    builtAt = -1;
    mail = [];
    gitHub = null;
    const email = `owner-${scheme}@example.com`;
    const page = await fresh(browser, scheme);
    // The setup page: the code, an email sign-in, and the owner's press, as a stranger's copy is claimed.
    await page.goto(`${address}/setup.html`);
    await page.getByLabel("Setup code").fill("made-up setup code");
    await button(page, "Go on").click();
    const step = page.locator('[data-step="3"]');
    await step.getByLabel("Your name").fill("C12 Owner");
    await step.getByLabel("Email").fill(email);
    await button(page, "Email me a code").click();
    // The send's answer empties the box for the new code, and turns the button to Sign in: fill it after that, never before.
    await expect(button(page, "Sign in")).toBeVisible();
    await step.getByLabel("The code").fill(codeFor(email));
    await button(page, "Sign in").click();
    await button(page, "Be this Lines' owner").click();
    await expect(page.locator('[data-step="3"]')).toHaveAttribute("data-done", "");
    // As the repo step writes it: config/owner.json in the Lines form alone, no GitHub.
    const account = env["LINES_OWNER_ACCOUNT"] ?? "";
    expect(account).toMatch(/^lines:[A-Za-z0-9]+ C12 Owner$/);
    const files: Record<string, string> = { "rules/lists.json": text("rules/lists.json"), "config/owner.json": `${JSON.stringify({ github: null, lines: account }, null, 2)}\n` };
    for (const id of RULES) for (const f of ["rule.json", "labels.json"]) files[`rules/${id}/${f}`] = text(`rules/${id}/${f}`);
    gitHub = standInGitHub(files, { token: TOKEN, owner: "dana", repo: "rules" });

    // Rules: they write a rule, and Convert accepts it.
    await page.goto(`${address}/admin.html?layout=canvas`);
    await expect(page.locator("[data-rules-bar]")).toBeVisible();
    await write(page, "stale");
    await button(page, "Convert").click();
    await expect(page.getByRole("status")).toContainText("stale is in Rules, accepted, and saved in");
    await expect(row(page, "stale")).toContainText("Accepted");
    await expect(page.getByText("Nobody can accept yet")).toHaveCount(0);
    await shot(page, `email-owner-convert-${scheme}`);
    // The commit names them as owner.json does, and their yes is theirs.
    expect(JSON.parse(file("rules/stale/rule.json")).acceptedBy).toBe(account);
    expect(JSON.parse(file("rules/yeses.json")).yeses.map((y: { kind: string; rule: string; by: string; via?: string }) => [y.kind, y.rule, y.by, y.via])).toEqual([["accept", "stale", account, "hosted"]]);
    // One commit on the repo's start: that yes, naming them.
    expect(gitHub.messages()).toHaveLength(2);
    expect(gitHub.messages()[0]).toMatch(new RegExp(`^rules/stale: accepted, by ${account.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")} at `));
    // It is there for the next visit too, read from the repo.
    await page.reload();
    await expect(row(page, "stale")).toContainText("Accepted");
    await page.context().close();
  }
});
