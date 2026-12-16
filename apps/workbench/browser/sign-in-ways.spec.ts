// Sign-in beyond GitHub, in a browser, by Nate's order of Dec 16, Phase C, C9: "one button per way that is on, and an email box that
// sends a code, in Lines' look. Light and dark. Its browser checks cover each way, a wrong code, a spent code, the limit, the wait,
// and a visitor." The built pages and this Lines' own routes, over Better Auth 1.7.30 with its own email code plugin. GitHub, Google
// and Resend are made up: nothing leaves this machine, and no email is sent.
import { existsSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { createServer, type Server } from "node:http";
import { tmpdir } from "node:os";
import { extname, join, normalize } from "node:path";

import { expect, type Page, test } from "@playwright/test";
import { PGlite } from "@electric-sql/pglite";
import { betterAuth } from "better-auth";
import { getMigrations } from "better-auth/db/migration";
import { emailOTP } from "better-auth/plugins";

import { build } from "./build.ts";
import { hostedRoutes, type Rules } from "../server/hosted.ts";
import { CLIENT_SECRET, madeUpAuth, madeUpGitHub } from "../server/made-up-auth.mjs";
import type { PeoplePool } from "../server/people.ts";
import { type Auth, type Env, signInOptions } from "../server/sign-in.ts";

test.describe.configure({ mode: "serial" });
const SQL = readFileSync(new URL("../server/tables.sql", import.meta.url), "utf8");
const SHOTS = process.env["LINES_SHOTS"];
const shot = async (page: Page, name: string) => void (SHOTS && (await page.screenshot({ path: join(SHOTS, `${name}.png`) })));

let dir = "";
let server: Server;
let address = "";
let made: Awaited<ReturnType<typeof madeUpAuth>>;
let auth: Auth | null = null;
const signsIn = madeUpGitHub();
const realFetch = globalThis.fetch;
/** Each email the made-up Resend was asked to send. */
let mail: { to: string[]; text: string }[] = [];
/** What the made-up Google says of whoever signs in. */
let google: Record<string, unknown> = {};
const env: Record<string, string | undefined> = {};
/** Each way's own settings, to turn one off for a check. */
const WAYS = {
  google: { LINES_GOOGLE_CLIENT_ID: "made.apps.googleusercontent.com", LINES_GOOGLE_CLIENT_SECRET: "made-up-google-secret" },
  email: { RESEND_API_KEY: "re_madeUpKeyNobodyShouldEverSee", LINES_EMAIL_FROM: "Lines <sign-in@lines.example>" },
};

test.beforeAll(async () => {
  test.setTimeout(120_000);
  dir = mkdtempSync(join(tmpdir(), "lines-ways-"));
  build(`pnpm exec vite build --mode admin --outDir "${dir}" --emptyOutDir`);
  globalThis.fetch = async (input, init) => {
    const request = new Request(input as RequestInfo, init);
    if (request.url === "https://api.resend.com/emails") {
      mail.push((await request.json()) as (typeof mail)[number]);
      return Response.json({ id: "made-up" });
    }
    if (request.url === "https://oauth2.googleapis.com/token") {
      const part = (o: unknown) => Buffer.from(JSON.stringify(o)).toString("base64url");
      return Response.json({ access_token: "ya29.madeUp", expires_in: 3599, token_type: "Bearer", id_token: `${part({ alg: "RS256" })}.${part({ iss: "https://accounts.google.com", aud: WAYS.google.LINES_GOOGLE_CLIENT_ID, ...google })}.sig` });
    }
    return signsIn.fetch(input, init);
  };
  // No rules are read here: these checks stop at the door.
  const rules = {} as Rules;
  const routes = hostedRoutes(rules, { env: env as Env, auth: () => auth, pool: () => made.pool as PeoplePool });
  const TYPES: Record<string, string> = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".woff2": "font/woff2", ".ico": "image/x-icon" };
  server = createServer(async (req, res) => {
    const url = new URL(req.url ?? "/", address);
    const route = routes.find((r) => r.path === url.pathname && r.method === req.method);
    if (route) {
      const body: Buffer[] = [];
      for await (const c of req) body.push(c as Buffer);
      const got = await route.handler(new Request(url, { method: req.method ?? "GET", headers: Object.entries(req.headers).flatMap(([k, v]): [string, string][] => (typeof v === "string" ? [[k, v]] : [])), ...(body.length ? { body: Buffer.concat(body) } : {}) }));
      // GitHub's and Google's own pages say yes at once: the way out is turned straight to the way back, and reaches neither.
      const to = got.headers.get("location");
      if (to?.startsWith("https://github.com/") || to?.startsWith("https://accounts.google.com/")) {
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
  Object.assign(env, { BETTER_AUTH_URL: address, BETTER_AUTH_SECRET: "a made-up Secret 4 the tests, long enough", LINES_GITHUB_CLIENT_ID: "Iv23made", LINES_GITHUB_CLIENT_SECRET: CLIENT_SECRET, LINES_ADMINS: "ana, dana@example.com", ...WAYS.google, ...WAYS.email });
  made = await madeUpAuth({ betterAuth, getMigrations, PGlite, signInOptions: (e: Env, pool: unknown) => signInOptions(e, pool, { emailOTP: emailOTP as never }) }, env as Env);
  auth = made.auth;
  await made.db.query(/create table if not exists "lines_codes"[^;]*;/.exec(SQL)![0]);
});
test.afterAll(() => {
  globalThis.fetch = realFetch;
  server?.close();
  if (dir) rmSync(dir, { recursive: true, force: true });
});
test.beforeEach(async () => {
  Object.assign(env, WAYS.google, WAYS.email);
  mail = [];
  google = { sub: "g-1001", email: "gale@example.com", email_verified: true, name: "Gale G" };
  for (const t of ["lines_session", "lines_account", "lines_user", "lines_verification", "lines_rate_limit", "lines_codes"]) await made.db.query(`delete from "${t}"`);
});

const button = (page: Page, name: string) => page.getByRole("button", { name, exact: true });
/** The newest code the made-up Resend was asked to send to this address. */
const codeFor = (email: string) => /\b(\d{6})\b/.exec([...mail].reverse().find((m) => m.to.includes(email))?.text ?? "")?.[1] ?? "";
const askCode = async (page: Page, email: string) => {
  await page.getByLabel("Email").fill(email);
  await button(page, "Email me a code").click();
  await expect(page.locator('[data-by-code="code"]')).toBeVisible();
};
/**
 * Gives a code, once the box has finished what it was doing. A code is in the stand-in's mail before the answer to its send reaches
 * the page, and that answer empties the box for the new code: filling before it lands is filling a box about to be emptied. So wait
 * on the page's own state, never on the mail. Dec 16, under the queue's load, the 4:51 run.
 */
const giveCode = async (page: Page, code: string, press = "Sign in") => {
  await expect(page.locator('[data-by-code="code"]:not([data-busy])')).toBeVisible();
  await page.getByLabel("The code").fill(code);
  await button(page, press).click();
};
/**
 * A browser of its own. Linking GitHub sends it to GitHub's page from an answer, not a redirect the server can turn, so the
 * browser turns it here: GitHub's own page says yes at once, and nothing ever leaves this machine.
 */
const fresh = async (browser: import("@playwright/test").Browser, colorScheme: "light" | "dark" = "light") => {
  const context = await browser.newContext({ colorScheme });
  await context.route(/^https:\/\/(github\.com|accounts\.google\.com)\//, (route) => {
    const q = new URL(route.request().url()).searchParams;
    if (!q.get("redirect_uri")) return route.abort();
    signsIn.challenge = q.get("code_challenge") ?? "";
    return route.fulfill({ status: 302, headers: { location: `${q.get("redirect_uri")}?code=good&state=${q.get("state")}` } });
  });
  return context.newPage();
};

test("a visitor sees one button for each way that is on, and the email box, in Lines' look, light and dark", async ({ browser }) => {
  for (const scheme of ["light", "dark"] as const) {
    const page = await fresh(browser, scheme);
    await page.goto(`${address}/admin.html`);
    await expect(page.getByRole("heading", { name: "Sign in to Lines" })).toBeVisible();
    await expect(button(page, "Sign in with GitHub")).toBeVisible();
    await expect(button(page, "Sign in with Google")).toBeVisible();
    await expect(page.getByLabel("Email")).toBeVisible();
    await expect(button(page, "Create an account")).toBeVisible();
    // A visitor is shown nothing of Rules, and nothing of who is in.
    await expect(page.locator("[data-ruleset]")).toHaveCount(0);
    await shot(page, `ways-1-sign-in-${scheme}`);
    await button(page, "Create an account").click();
    await expect(page.getByRole("heading", { name: "Create an account" })).toBeVisible();
    await expect(page.getByLabel("Your name")).toBeVisible();
    await expect(button(page, "Create with Google")).toBeVisible();
    await shot(page, `ways-2-create-${scheme}`);
    await page.context().close();
  }
});

test("each way is shown only when it is on: with GitHub alone, the page is as it was", async ({ browser }) => {
  Object.assign(env, { LINES_GOOGLE_CLIENT_ID: undefined, RESEND_API_KEY: undefined });
  const page = await fresh(browser);
  await page.goto(`${address}/admin.html`);
  await expect(button(page, "Sign in with GitHub")).toBeVisible();
  await expect(button(page, "Sign in with Google")).toHaveCount(0);
  await expect(page.getByLabel("Email")).toHaveCount(0);
  // Create an account goes straight to GitHub, as before.
  await expect(button(page, "Create an account")).toBeVisible();
  Object.assign(env, WAYS.google, { LINES_GITHUB_CLIENT_ID: undefined });
  await page.reload();
  await expect(button(page, "Sign in with GitHub")).toHaveCount(0);
  await expect(button(page, "Sign in with Google")).toBeVisible();
  env["LINES_GITHUB_CLIENT_ID"] = "Iv23made";
});

test("by email: Create an account, a code, and the account waits, by the name they gave", async ({ browser }) => {
  const page = await fresh(browser);
  await page.goto(`${address}/admin.html?create`);
  await page.getByLabel("Your name").fill("New Person");
  await askCode(page, "new@example.com");
  await expect(page.getByText("A code is on its way to")).toContainText("new@example.com");
  await shot(page, "ways-3-code");
  await giveCode(page, codeFor("new@example.com"), "Create my account");
  await expect(page.getByRole("heading", { name: "Your account is made" })).toBeVisible();
  await expect(page.getByText("Signed in as New Person")).toBeVisible();
  expect(mail.at(-1)?.text).not.toMatch(/https?:/);
});

test("by email, an address LINES_ADMINS names goes straight in", async ({ browser }) => {
  const page = await fresh(browser);
  await page.goto(`${address}/admin.html`);
  await askCode(page, "Dana@Example.com");
  await giveCode(page, codeFor("dana@example.com"));
  await expect(page.locator("[data-ruleset]")).toHaveCount(1, { timeout: 15_000 });
});

test("a visitor with no account who asks for a code is told the same as anyone, and when they give it, that they have none", async ({ browser }) => {
  const page = await fresh(browser);
  await page.goto(`${address}/admin.html`);
  await askCode(page, "nobody@example.com");
  await giveCode(page, codeFor("nobody@example.com"));
  await expect(page.getByRole("alert")).toContainText("You have no account here yet");
  await expect(page.locator("[data-ruleset]")).toHaveCount(0);
  expect((await made.db.query(`select count(*)::int as n from "lines_user"`)).rows[0]).toEqual({ n: 0 });
});

test("a wrong code says so; three wrong tries spend it; a spent code asks for a new one, which works", async ({ browser }) => {
  const page = await fresh(browser);
  await page.goto(`${address}/admin.html`);
  await askCode(page, "dana@example.com");
  const right = codeFor("dana@example.com");
  const wrong = right === "000000" ? "111111" : "000000";
  await giveCode(page, wrong);
  await expect(page.getByRole("alert")).toContainText("That code is not right");
  await shot(page, "ways-4-wrong");
  await giveCode(page, wrong);
  await giveCode(page, wrong);
  await giveCode(page, right);
  await expect(page.getByRole("alert")).toContainText("used up");
  await expect(page.getByLabel("The code")).toHaveValue("");
  await button(page, "Send a new code").click();
  await expect.poll(() => codeFor("dana@example.com")).not.toBe(right);
  await giveCode(page, codeFor("dana@example.com"));
  await expect(page.locator("[data-ruleset]")).toHaveCount(1, { timeout: 15_000 });
});

test("the limit: a fourth code in 10 minutes is refused, and after the wait one comes", async ({ browser }) => {
  const page = await fresh(browser);
  await page.goto(`${address}/admin.html`);
  await askCode(page, "dana@example.com");
  await button(page, "Send a new code").click();
  await expect.poll(() => mail.length).toBe(2);
  await button(page, "Send a new code").click();
  await expect.poll(() => mail.length).toBe(3);
  await button(page, "Send a new code").click();
  await expect(page.getByRole("alert")).toContainText("3 codes in 10 minutes");
  expect(mail.length).toBe(3);
  await shot(page, "ways-5-limit");
  // The wait, without waiting: the count's 10 minutes, and the network's, are past.
  await made.db.query(`update "lines_codes" set "at" = "at" - interval '11 minutes'`);
  await made.db.query(`delete from "lines_rate_limit"`);
  await button(page, "Send a new code").click();
  await expect.poll(() => mail.length).toBe(4);
  await expect(page.getByRole("alert")).toHaveCount(0);
});

test("by Google: Create an account waits by their name; with no account, a plain sign-in is turned away", async ({ browser }) => {
  const page = await fresh(browser);
  await page.goto(`${address}/admin.html`);
  await button(page, "Sign in with Google").click();
  await expect(page.getByRole("heading", { name: "Ask the owner" })).toBeVisible();
  // Came by Google: no GitHub account to try another of.
  await expect(button(page, "Try another account")).toHaveCount(0);
  await button(page, "Create an account").click();
  await button(page, "Create with Google").click();
  await expect(page.getByRole("heading", { name: "Your account is made" })).toBeVisible();
  await expect(page.getByText("Signed in as Gale G")).toBeVisible();
});

test("by GitHub, as before: an admin goes straight in", async ({ browser }) => {
  signsIn.says = { login: "ana", id: 7, name: "Ana", email: "ana@example.com", verified: true, expires: 28800 };
  const page = await fresh(browser);
  await page.goto(`${address}/admin.html`);
  await button(page, "Sign in with GitHub").click();
  await expect(page.locator("[data-ruleset]")).toHaveCount(1, { timeout: 15_000 });
});

test("Your account: one who came by a code links GitHub by a press, sees it linked, and unlinks it", async ({ browser }) => {
  const page = await fresh(browser);
  await page.goto(`${address}/admin.html`);
  await askCode(page, "dana@example.com");
  await giveCode(page, codeFor("dana@example.com"));
  await expect(page.locator("[data-ruleset]")).toHaveCount(1, { timeout: 15_000 });
  await button(page, "Your account").click();
  const panel = page.locator("[data-account]");
  await expect(panel.locator('[data-github="none"]')).toBeVisible();
  await shot(page, "ways-6-account");
  signsIn.says = { login: "dana-gh", id: 4242, name: "Dana on GitHub", email: "dana@example.com", verified: true, expires: 28800 };
  await button(page, "Link GitHub").click();
  await expect(page).toHaveURL(/\/admin\.html/);
  await expect(page.locator("[data-ruleset]")).toHaveCount(1, { timeout: 15_000 });
  await button(page, "Your account").click();
  await expect(panel.locator('[data-github="linked"]')).toContainText("dana-gh");
  await button(page, "Unlink GitHub").click();
  await button(page, "Your account").click();
  await expect(panel.locator('[data-github="none"]')).toBeVisible();
});
