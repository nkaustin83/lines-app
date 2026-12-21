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
import { inSettings } from "./settings-at.ts";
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
  Object.assign(env, { BETTER_AUTH_URL: address, BETTER_AUTH_SECRET: "a made-up Secret 4 the tests, long enough", LINES_GITHUB_CLIENT_ID: "Iv23made", LINES_GITHUB_CLIENT_SECRET: CLIENT_SECRET, LINES_ADMINS: "ana:7, dana@example.com", ...WAYS.google, ...WAYS.email });
  made = await madeUpAuth({ betterAuth, getMigrations, PGlite, signInOptions: (e: Env, pool: unknown) => signInOptions(e, pool, { emailOTP: emailOTP as never }) }, env as Env);
  auth = made.auth;
  for (const one of [/create table if not exists "lines_codes"[^;]*;/, /create table if not exists "lines_kept"[^;]*;/, /create unique index if not exists "lines_account_email"[^;]*;/, /create unique index if not exists "lines_account_one_email"[^;]*;/]) await made.db.query(one.exec(SQL)![0]);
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
  // An address is no name here: it is said before any code is sent.
  const sent = mail.length;
  await page.getByLabel("Your name").fill("new@example.com");
  await page.getByLabel("Email").fill("new@example.com");
  await page.getByRole("button", { name: "Email me a code" }).click();
  await expect(page.getByRole("alert")).toHaveText('Other people in this Lines see your name, so it cannot be an email address. Write it without an "@".');
  expect(mail.length).toBe(sent);
  await shot(page, "ways-2-name");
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

/** Integrations, open: the ways in. */
const account = async (page: Page) => {
  await expect(page.locator("[data-ruleset]")).toHaveCount(1, { timeout: 15_000 });
  await inSettings(page, "integrations");
  await expect(page.locator("[data-ways] [data-way]").first()).toBeVisible();
  return page.locator("[data-ways]");
};
const said = (page: Page) => page.locator("[data-ways]").getByRole("status");

test("Ways in: one who came by a code adds GitHub, sees it added on the way back, and removes it", async ({ browser }) => {
  const page = await fresh(browser);
  await page.goto(`${address}/admin.html`);
  await askCode(page, "dana@example.com");
  await giveCode(page, codeFor("dana@example.com"));
  const ways = await account(page);
  const gitHub = ways.locator('[data-way="github"]');
  await expect(gitHub).toContainText("Not added. Add it to change rules with your own GitHub account");
  // The address they came by stays, and there is none to add.
  await expect(ways.locator('[data-way="email"]')).toContainText("You came in this way");
  await expect(ways.getByRole("button")).toHaveText(["Add GitHub", "Add Google"]);
  await shot(page, "ways-6-account");
  signsIn.says = { login: "dana-gh", id: 4242, name: "Dana on GitHub", email: "dana@example.com", verified: true, expires: 28800 };
  await button(page, "Add GitHub").click();
  // Back in Integrations, which says so once: the address bar no longer does.
  await expect(said(page)).toHaveText("GitHub is added. From now on it opens this account.");
  await expect(page).toHaveURL(/\/admin\.html\?layout=canvas&settings=integrations$/);
  await expect(gitHub).toContainText("dana-gh");
  await expect(gitHub).toContainText("Added ");
  await button(page, "Remove GitHub").click();
  await expect(gitHub).toContainText("your changes to rules go by Lines' own GitHub App. Everywhere else you are signed in is signed out. Your keys and applications stay.");
  await shot(page, "ways-7-remove");
  await button(page, "Keep it").click();
  await expect(gitHub).toContainText("Added ");
  await button(page, "Remove GitHub").click();
  await button(page, "Remove it").click();
  await expect(said(page)).toHaveText("GitHub is removed. Everywhere else you were signed in is signed out.");
  await expect(button(page, "Add GitHub")).toBeVisible();
});

for (const scheme of ["light", "dark"] as const)
  test(`Ways in, ${scheme}: one who came by GitHub adds Google and an email address; a wrong code, and one that is another's, add nothing`, async ({ browser }) => {
    const taken = await fresh(browser);
    await taken.goto(`${address}/admin.html?create`);
    await taken.getByLabel("Your name").fill("Someone Else");
    await askCode(taken, "taken@home.example");
    await giveCode(taken, codeFor("taken@home.example"), "Create my account");
    await expect(taken.getByRole("heading", { name: "Your account is made" })).toBeVisible();
    await made.db.query(`delete from "lines_rate_limit"`);

    signsIn.says = { login: "ana", id: 7, name: "Ana", email: "ana@example.com", verified: true, expires: 28800 };
    const page = await fresh(browser, scheme);
    await page.goto(`${address}/admin.html`);
    await button(page, "Sign in with GitHub").click();
    const ways = await account(page);
    await expect(ways.locator('[data-way="github"]')).toContainText(/ana.*You came in this way, \w+ \d+\. It stays\./);
    await expect(ways.getByRole("button")).toHaveText(["Add Google", "Add an email address"]);
    await shot(page, `ways-8-${scheme}`);
    google = { ...google, email: "ana@at-google.example" };
    await button(page, "Add Google").click();
    await expect(said(page)).toHaveText("Google is added. From now on it opens this account.");
    await expect(ways.locator('[data-way="google"]')).toContainText("ana@at-google.example");

    // An address, by the keyboard alone: its field has the focus, and so has the code's.
    const email = ways.locator('[data-way="email"]');
    const ask = async (address: string) => {
      await page.keyboard.type(address);
      const before = mail.length;
      await page.keyboard.press("Enter");
      await expect(email.locator('[data-add-address="code"]:not([data-busy])')).toBeVisible();
      await expect.poll(() => mail.length).toBe(before + 1);
    };
    await button(page, "Add an email address").click();
    await expect(email.getByLabel("Your email address")).toBeFocused();
    await ask("taken@home.example");
    await expect(email.getByLabel("The code")).toBeFocused();
    await page.keyboard.type("000000");
    await page.keyboard.press("Enter");
    await expect(email.getByRole("alert")).toContainText("That code is not right");
    await shot(page, `ways-9-wrong-${scheme}`);
    await email.getByLabel("The code").fill(codeFor("taken@home.example"));
    await button(page, "Add it").click();
    await expect(email.getByRole("alert")).toContainText("That address already has its own Lines account here.");
    await button(page, "Use another address").click();
    await email.getByLabel("Your email address").fill("");
    await ask("ana@home.example");
    await email.getByLabel("The code").fill(codeFor("ana@home.example"));
    await button(page, "Add it").click();
    await expect(said(page)).toHaveText("Your email address is added. From now on it opens this account.");
    await expect(email).toContainText("ana@home.example");
    await shot(page, `ways-10-all-${scheme}`);
    await page.setViewportSize({ width: 390, height: 844 });
    await ways.scrollIntoViewIfNeeded();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    await shot(page, `ways-11-phone-${scheme}`);

    // Signed out, and in by the address: the same person.
    const again = await fresh(browser);
    await again.goto(`${address}/admin.html`);
    await askCode(again, "ana@home.example");
    await giveCode(again, codeFor("ana@home.example"));
    await account(again);
    await expect(again.locator("[data-account]")).toContainText("Signed in as Ana");
  });

test("only the ways that are on are shown; and the sign-in page says in one line what one with an account does, but not where there is one way", async ({ browser }) => {
  const line = "Have an account already? Sign in the way you made it, then add other ways in Settings, Integrations.";
  const page = await fresh(browser);
  await page.goto(`${address}/admin.html`);
  await expect(page.getByText(line)).toBeVisible();
  await shot(page, "ways-12-sign-in");
  await button(page, "Sign in with Google").click();
  await expect(page.getByRole("heading", { name: "Ask the owner" })).toBeVisible();
  await expect(page.getByText(line)).toBeVisible();
  await shot(page, "ways-13-no-account");
  for (const n of [...Object.keys(WAYS.google), ...Object.keys(WAYS.email)]) env[n] = undefined;
  await page.goto(`${address}/admin.html`);
  await expect(button(page, "Sign in with GitHub")).toBeVisible();
  await expect(page.getByText(line)).toHaveCount(0);
  signsIn.says = { login: "ana", id: 7, name: "Ana", email: "ana@example.com", verified: true, expires: 28800 };
  await button(page, "Sign in with GitHub").click();
  const ways = await account(page);
  await expect(ways.locator("[data-way]")).toHaveCount(1);
  await expect(ways.getByRole("button")).toHaveCount(0);
});

test("a Google that is another account's: a page says what to do, and the person is still signed in", async ({ browser }) => {
  const theirs = await fresh(browser);
  await theirs.goto(`${address}/admin.html?create`);
  await button(theirs, "Create with Google").click();
  await expect(theirs.getByRole("heading", { name: "Your account is made" })).toBeVisible();
  signsIn.says = { login: "ana", id: 7, name: "Ana", email: "ana@example.com", verified: true, expires: 28800 };
  const page = await fresh(browser);
  await page.goto(`${address}/admin.html`);
  await button(page, "Sign in with GitHub").click();
  await account(page);
  await button(page, "Add Google").click();
  await expect(page.getByText(/That Google account already has its own Lines account here\. (The owner|You) can remove that account in Settings, People\. Then add it here\. Nothing changed\./)).toBeVisible();
  await shot(page, "ways-14-taken");
  await page.goto(`${address}/admin.html?layout=canvas`);
  await expect((await account(page)).locator('[data-way="google"]')).toContainText("Not added.");
});
