// The setup page in a browser, by Nate's order of Dec 16, Phase D: a stranger's copy, with only a setup code and Resend, set up from
// the page by an email-only owner, step by step; a wrong code; a second owner refused; and a visitor, before and after. Light and dark.
// GitHub, Slack and Resend are stand-ins: GitHub's pages are turned back in the browser, and nothing leaves this machine.
import { createHash, generateKeyPairSync } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import { createServer, type Server } from "node:http";
import { extname, join, normalize } from "node:path";

import { type Browser, expect, type Page, test } from "@playwright/test";
import { PGlite } from "@electric-sql/pglite";
import { betterAuth } from "better-auth";
import { getMigrations } from "better-auth/db/migration";
import { emailOTP } from "better-auth/plugins";

import { build } from "./build.ts";
import { silentPool } from "../test/silent-pool.ts";
import { dropFolder, tempFolder } from "../test/temp-folder.ts";
import { at, onTwoLines } from "./lines-at.ts";
import { looksAt } from "./looks-at.ts";
import { clockOf } from "../src/setup/claim-time.ts";
import { hostedRoutes, type Rules } from "../server/hosted.ts";
import { madeUpAuth } from "../server/made-up-auth.mjs";
import { forgetSettings, saveSetting, settingsEnv, settingsVersion } from "../server/settings.ts";
import { type Auth, type Env, signInOptions } from "../server/sign-in.ts";

test.describe.configure({ mode: "serial" });
const SQL = readFileSync(new URL("../server/tables.sql", import.meta.url), "utf8");
/** A made-up bot token, made at run time: no file of Lines holds a token's shape, so the public cut's scan stays strict. */
const BOT = ["xoxb", "1234567890", "madeup"].join("-");
const SHOTS = process.env["LINES_SHOTS"];
const shot = async (page: Page, name: string) => void (SHOTS && (await page.screenshot({ path: join(SHOTS, `${name}.png`), fullPage: true })));
const KEY = generateKeyPairSync("rsa", { modulusLength: 2048 }).privateKey.export({ type: "pkcs1", format: "pem" }).toString();

let dir = "";
let server: Server;
let address = "";
let made: Awaited<ReturnType<typeof madeUpAuth>>;
const base: Record<string, string | undefined> = {};
const env = settingsEnv(base as Env);
let auth: Auth | null = null;
/** The database the routes ask, where a test has one of its own. */
let db: Pick<ReturnType<typeof silentPool>, "query"> | null = null;
let builtAt = -1;
let mail: { to: string[]; text: string }[] = [];
const realFetch = globalThis.fetch;
/**
 * C12, break 4: on the one-button path the rules repo is the copy's own, so what the repo step writes there is deployed with it.
 * `wrote` is config/owner.json as the repo step wrote it; redeploy() makes every route again with it, as Vercel's next build would.
 */
let wrote: { github?: string | null; lines?: string } = {};
/** The App names the page posted to GitHub's page, in order. */
let named: string[] = [];
let deployed: { github?: string | null; lines?: string } = {};
let routes: ReturnType<typeof hostedRoutes> = [];
let redeploy = () => {};

/** GitHub's and Slack's APIs, made up, by the one `send`. */
const send = (async (input: string | URL | Request) => {
  const url = String(input instanceof Request ? input.url : input);
  if (url === "https://api.github.com/app-manifests/good/conversions") return Response.json({ slug: "lines-localhost-k3f9", html_url: "https://github.com/apps/lines-localhost-k3f9", client_id: "Iv23setup", client_secret: "made-up-setup-secret", pem: KEY }, { status: 201 });
  if (url === "https://api.github.com/app/installations") return Response.json([{ id: 11 }]);
  if (url === "https://api.github.com/app/installations/11/access_tokens") return Response.json({ token: "ghs_setupMadeUp", expires_at: new Date(Date.now() + 3600_000).toISOString() }, { status: 201 });
  if (url === "https://api.github.com/repos/dana/rules/installation") return Response.json({ id: 11 });
  if (url.startsWith("https://api.github.com/installation/repositories")) return Response.json({ repositories: [{ full_name: "dana/rules", default_branch: "main" }, { full_name: "dana/issues", default_branch: "main" }] });
  if (url === "https://slack.com/api/auth.test") return Response.json({ ok: true });
  // C12, breaks 1 and 2: the app asks for no scope to list channels, so nothing here may ask.
  if (url.startsWith("https://slack.com/api/conversations.")) throw new Error(`the setup page called ${url}`);
  return Response.json({ message: "Not Found" }, { status: 404 });
}) as typeof fetch;

test.beforeAll(async () => {
  test.setTimeout(120_000);
  dir = tempFolder("lines-setup-");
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
  // A stranger's copy: config/owner.json names no one, as the public cut writes it.
  // The rules repo, made up, and lines init's change in packages/rules' contract: hosted-setup.test.ts holds that change in full.
  const rules = {
    githubRepo: () => ({ read: async () => ({ files: {}, at: "a1" }), write: async () => ({ at: "a2" }) }),
    ownerChange: async (_f: unknown, owner: { github: string | null; lines?: string }) => ((wrote = owner), { ok: true, files: { "config/owner.json": JSON.stringify(owner) }, message: "owns this copy" }),
  };
  // What the copy was deployed with: config/owner.json as the rules repo last held it, read again only by redeploy().
  const make = () => hostedRoutes(rules as unknown as Rules, { owner: deployed.github ?? null, ownerLines: deployed.lines ?? null, env, auth: authNow, pool: () => (db ?? made.pool) as never, send, base: base as Env, slackLink: (a: string) => `https://api.slack.com/apps?new_app=1&manifest_json=${encodeURIComponent(JSON.stringify({ url: a }))}` });
  routes = make();
  redeploy = () => void ((deployed = { ...wrote }), (routes = make()));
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
    const file = join(dir, path || "index.html");
    if (!file.startsWith(dir) || !existsSync(file)) return void res.writeHead(404).end();
    res.writeHead(200, { "content-type": TYPES[extname(file)] ?? "application/octet-stream" }).end(readFileSync(file));
  });
  await new Promise<void>((up) => server.listen(0, "127.0.0.1", up));
  const at = server.address();
  address = `http://localhost:${typeof at === "object" && at ? at.port : 0}`;
  // A stranger's copy: a setup code, Resend from the Marketplace, and nothing else. BETTER_AUTH_SECRET stands in for the one Lines
  // makes, so Better Auth can be made before the first boot reads it.
  Object.assign(base, { BETTER_AUTH_URL: address, BETTER_AUTH_SECRET: "a made-up Secret 4 the tests, long enough", LINES_SETUP_CODE: "made-up setup code", RESEND_API_KEY: "re_madeUpKey123", LINES_EMAIL_FROM: "Lines <sign-in@lines.example>", VERCEL_GIT_REPO_OWNER: "dana", VERCEL_GIT_REPO_SLUG: "rules", VERCEL_ENV: "production", VERCEL_GIT_COMMIT_REF: "main" });
  made = await madeUpAuth({ betterAuth, getMigrations, PGlite, signInOptions: (e: Env, pool: unknown) => signInOptions(e, pool, { emailOTP: emailOTP as never }) }, base as Env);
  for (const t of ["lines_settings", "lines_app", "lines_codes"]) await made.db.query(new RegExp(`create table if not exists "${t}"[^;]*;`).exec(SQL)![0]);
});
test.afterAll(() => {
  globalThis.fetch = realFetch;
  server?.close();
  if (dir) dropFolder(dir);
});
test.beforeEach(async () => {
  for (const t of ["lines_session", "lines_account", "lines_user", "lines_verification", "lines_rate_limit", "lines_codes", "lines_settings", "lines_app"]) await made.db.query(`delete from "${t}"`);
  forgetSettings();
  builtAt = -1;
  db = null;
  mail = [];
  wrote = {};
  named = [];
  redeploy();
});

const button = (page: Page, name: string) => page.getByRole("button", { name, exact: true });
/** A browser of its own. GitHub's page that makes an App takes the manifest and sends the browser straight back, with a made-up code. */
const fresh = async (browser: Browser, colorScheme: "light" | "dark" = "light") => {
  const context = await browser.newContext({ colorScheme });
  await context.route(/^https:\/\/(github\.com|api\.slack\.com)\//, async (route) => {
    const request = route.request();
    if (request.url().startsWith("https://github.com/settings/apps/new") && request.method() === "POST") {
      const manifest = JSON.parse(new URLSearchParams(request.postData() ?? "").get("manifest") ?? "{}") as { redirect_url?: string; name?: string };
      named.push(String(manifest.name));
      const state = new URL(request.url()).searchParams.get("state");
      return route.fulfill({ status: 302, headers: { location: `${manifest.redirect_url}?code=good&state=${state}` } });
    }
    return route.abort();
  });
  return context.newPage();
};
const codeFor = (email: string) => /\b(\d{6})\b/.exec([...mail].reverse().find((m) => m.to.includes(email))?.text ?? "")?.[1] ?? "";
const giveSetupCode = async (page: Page, code = "made-up setup code") => {
  await page.getByLabel("Setup code").fill(code);
  await button(page, "Go on").click();
};
/** Signs in from the page by a code. */
const signInHere = async (page: Page, name: string, email: string) => {
  const owner = page.locator('[data-step="3"]');
  await owner.getByLabel("Email").fill(email);
  // An address is no name here: it is said before any code is sent.
  await owner.getByLabel("Your name").fill(email);
  await button(page, "Email me a code").click();
  await expect(owner.getByRole("alert")).toContainText("Other people in this Lines see your name");
  await owner.getByLabel("Your name").fill(name);
  await button(page, "Email me a code").click();
  await expect(owner.getByLabel("The code")).toBeVisible();
  await owner.getByLabel("The code").fill(codeFor(email));
  await button(page, "Sign in").click();
  await expect(button(page, "Be this Lines' owner")).toBeVisible();
};
/** Signs in from the page by a code, and claims the owner. */
const becomeOwner = async (page: Page, name: string, email: string) => {
  await signInHere(page, name, email);
  await button(page, "Be this Lines' owner").click();
};

test("a visitor is asked for the setup code, and a wrong one says so; light and dark", async ({ browser }) => {
  for (const scheme of ["light", "dark"] as const) {
    const page = await fresh(browser, scheme);
    await page.goto(`${address}/setup.html`);
    await expect(page.getByRole("heading", { name: "Set up Lines" })).toBeVisible();
    await expect(page.getByLabel("Setup code")).toBeVisible();
    await expect(page.locator("[data-step]")).toHaveCount(0);
    await shot(page, `setup-1-code-${scheme}`);
    await giveSetupCode(page, "not it");
    await expect(page.getByRole("alert")).toContainText("That is not this Lines' setup code");
    await page.context().close();
  }
});

test("an email-only owner sets up the whole Lines from the page: the App, the repos, Slack, the channel, and Slack's claim", async ({ browser }) => {
  for (const scheme of ["light", "dark"] as const) {
    if (scheme === "dark") {
      for (const t of ["lines_session", "lines_account", "lines_user", "lines_verification", "lines_rate_limit", "lines_codes", "lines_settings", "lines_app"]) await made.db.query(`delete from "${t}"`);
      forgetSettings();
      builtAt = -1;
      wrote = {};
      named = [];
      redeploy();
    }
    const page = await fresh(browser, scheme);
    // The page's own clock, so the claim's code can be seen to run out: Nate's order of Dec 17, part 2.
    await page.clock.install();
    await page.goto(`${address}/setup.html`);
    await giveSetupCode(page);
    await expect(page.locator('[data-step="1"]')).toHaveAttribute("data-done", "");
    await shot(page, `setup-2-steps-${scheme}`);
    // The App, made on GitHub's page and back.
    await button(page, "Make it on GitHub").click();
    await expect(page.locator('[data-step="2"]')).toHaveAttribute("data-done", "");
    await expect(page.locator('[data-step="2"]')).toContainText("lines-localhost-k3f9");
    // GitHub was asked for a name of this copy's own, with a fresh tail: never one a first copy already took.
    expect(named).toHaveLength(1);
    expect(named[0]).toMatch(/^Lines localhost [a-z0-9]{4}$/);
    // The owner, by a code.
    await becomeOwner(page, "Dana", `dana-${scheme}@example.com`);
    await expect(page.locator('[data-step="3"]')).toHaveAttribute("data-done", "");
    // The repos, from the App's own list.
    await button(page, "List the App's repos").click();
    // Vercel says which repo is this copy's own, so the rules are kept there, and no other is offered. Nothing is picked for the issues.
    const kept = page.getByLabel("Where your rules are kept");
    const four = page.locator('[data-step="4"]');
    await expect(four.locator("[data-rules-at]")).toContainText("Your rules are kept in dana/rules on main It is this Lines' own repo, and the branch that goes live.");
    await expect(kept).toHaveCount(0);
    await expect(four.getByRole("button", { name: "Keep these" })).toBeDisabled();
    // Where the App goes, in the words of README step 2, item 4: never as if any repo would do for the rules.
    const goesOn = (name: string) => `Install the App on this Lines' own repo${name}: the one Vercel made when you pressed Deploy, or the fork you deployed. Your rules are kept there, and Lines runs no others. Install it too on the repo whose issues the Brief reads. That may be the same one, or any other of yours.`;
    await expect(four).toContainText(goesOn(", dana/rules"));
    // This page reads light or dark as it loads, so each run of this check looks at its own.
    const seen = async (name: string) => {
      await looksAt(page, `${name}-in-${scheme}`, four);
      await page.emulateMedia({ colorScheme: scheme });
    };
    await seen("7-setup-its-own");
    // Where the App is not on its own repo, it says so, and nothing can be kept.
    base["VERCEL_GIT_REPO_SLUG"] = "lines-copy";
    await page.reload();
    await button(page, "List the App's repos").click();
    await expect(four).toContainText("The App is not installed on dana/lines-copy, this Lines' own repo, and Lines runs only the rules kept there. Install it there on GitHub, then list the repos again.");
    await expect(four.locator("[data-rules-at]")).toHaveCount(0);
    await expect(four.getByRole("button", { name: "Keep these" })).toBeDisabled();
    await seen("9-setup-not-installed");
    // And where Vercel does not say, the owner does, and nothing is claimed to be its own.
    delete base["VERCEL_GIT_REPO_SLUG"];
    await page.reload();
    await button(page, "List the App's repos").click();
    await expect(kept).toHaveValue("");
    await expect(four).toContainText(goesOn(""));
    await expect(four).not.toContainText(/not installed on|its own repo/);
    base["VERCEL_GIT_REPO_SLUG"] = "rules";
    await page.reload();
    await button(page, "List the App's repos").click();
    await expect(four.locator("[data-rules-at]")).toBeVisible();
    await page.getByLabel("Whose issues the Brief reads").selectOption("dana/issues");
    await page.locator('[data-step="4"]').getByRole("button", { name: "Keep these" }).click();
    await expect(page.locator('[data-step="4"]')).toHaveAttribute("data-done", "");
    // C12, break 4: the rules repo is this copy's own, so the owner.json just written is deployed with it. Its owner still goes on.
    expect(wrote).toEqual({ github: null, lines: expect.stringMatching(/^lines:\w+ Dana$/) });
    redeploy();
    await page.reload();
    await expect(page.locator('[data-step="5"]')).toBeVisible({ timeout: 15_000 });
    await expect(page.getByText("This Lines already has its owner.")).toHaveCount(0);
    await expect(page.getByLabel("Bot token, from OAuth & Permissions")).toBeVisible();
    await shot(page, `setup-2-redeployed-${scheme}`);
    // Slack: the link, the token and secret, the channel, and the claim.
    await expect(page.getByRole("link", { name: "Make the Slack app" })).toHaveAttribute("href", /manifest_json=.*localhost/);
    await page.getByLabel("Bot token, from OAuth & Permissions").fill(BOT);
    await page.getByLabel("Signing secret, from Basic Information").fill("a".repeat(32));
    // Slack refuses its address until these are kept, and says so; the page says it is expected, then asks for Retry.
    await expect(page.locator('[data-step="5"]')).toContainText("For now Slack says “Your URL didn't respond.” That is expected until you keep these.");
    await page.locator('[data-step="5"]').getByRole("button", { name: "Keep these" }).click();
    // C12, breaks 1 to 3: no channel list. In order: Retry in Slack, /invite @Lines, then the claim, in the channel that becomes the Brief's.
    const steps = page.locator("[data-slack-steps] li");
    await expect(steps).toHaveText([
      "One more press in Slack. On the app's page, open Event Subscriptions and press Retry beside the Request URL. Until then, Slack sends Lines nothing.",
      "In the channel where the Brief should post, type /invite @Lines.",
      "Press Tell the Brief it is you, and type @Lines and the 6 digits in that same channel. That channel becomes the Brief's.",
    ]);
    await expect(page.getByRole("button", { name: "List the channels" })).toHaveCount(0);
    await shot(page, `setup-2-slack-steps-${scheme}`);
    await button(page, "Tell the Brief it is you").click();
    const claim = page.getByRole("status");
    await expect(claim).toContainText("In the channel where the Brief should post, type @Lines and then this code.");
    // The time it ends, in the visitor's own clock, and New code beside it.
    const until = (JSON.parse(env["LINES_OWNER_CLAIM"] ?? "{}") as { until: string }).until;
    const at = clockOf(until, { locale: await page.evaluate(() => navigator.language), timeZone: await page.evaluate(() => Intl.DateTimeFormat().resolvedOptions().timeZone) });
    expect(at).toMatch(/^\d{1,2}:\d{2}( [ap]\.m\.)?$/);
    await expect(claim).toContainText(`Good until ${at}.`);
    await expect(claim.getByRole("button", { name: "New code" })).toBeVisible();
    await shot(page, `setup-2-claim-${scheme}`);
    const codeOf = async () => (await claim.textContent())?.match(/\b\d{6}\b/)?.[0] ?? "";
    const first = await codeOf();
    expect(JSON.parse(env["LINES_OWNER_CLAIM"] ?? "{}").hash).toBe(createHash("sha256").update(first, "ascii").digest("base64url"));
    // Half an hour on, as while Nate took his son to school: the page says it ran out, and offers New code.
    await page.clock.fastForward("31:00");
    await expect(page.locator('[data-claim="ended"]')).toContainText(`That code ran out at ${at}. Make a new one, then type it in Slack.`);
    await expect(page.locator('[data-claim="ended"]')).not.toContainText(first);
    await shot(page, `setup-2-claim-ended-${scheme}`);
    // Back to the real time, so the fresh code's half hour is the server's; New code makes a fresh one and ends the old.
    await page.clock.setSystemTime(Date.now());
    await page.locator('[data-claim="ended"]').getByRole("button", { name: "New code" }).click();
    await expect(page.locator('[data-claim="open"]')).toContainText("Good until");
    let code = await codeOf();
    for (let i = 0; i < 3 && code === first; i++) {
      await claim.getByRole("button", { name: "New code" }).click();
      await expect.poll(codeOf).toMatch(/^\d{6}$/);
      code = await codeOf();
    }
    expect(code).not.toBe(first);
    expect(JSON.parse(env["LINES_OWNER_CLAIM"] ?? "{}").hash).toBe(createHash("sha256").update(code, "ascii").digest("base64url"));
    // The Brief keeps the channel's id, then the owner, from the claim typed in Slack: the runs lane's half, stood in for here.
    await saveSetting(made.pool as never, base as Env, "LINES_BRIEF_CHANNEL", "C0BRIEF123");
    await saveSetting(made.pool as never, base as Env, "LINES_OWNER", "U0DANA123");
    await page.reload();
    await expect(page.locator('[data-step="5"]')).toHaveAttribute("data-done", "", { timeout: 15_000 });
    await expect(page.locator('[data-step="5"]')).toContainText("The Brief posts in C0BRIEF123");
    await expect(page.locator("[data-slack-steps]")).toHaveCount(0);
    await shot(page, `setup-3-done-${scheme}`);
    // Lines is open to its owner, in Rules.
    await button(page, "Open Lines").click();
    await expect(page.locator("[data-ruleset]")).toHaveCount(1, { timeout: 15_000 });
    await page.context().close();
  }
});

test("a second owner is refused, even one who gave the code first; then the page is locked for good, for a visitor too", async ({ browser }) => {
  const first = await fresh(browser);
  const second = await fresh(browser);
  await first.goto(`${address}/setup.html`);
  await giveSetupCode(first);
  await button(first, "Make it on GitHub").click();
  await expect(first.locator('[data-step="2"]')).toHaveAttribute("data-done", "");
  // The second gives the code too, and finds the App made: one is made once.
  await second.goto(`${address}/setup.html`);
  await giveSetupCode(second);
  await expect(second.locator('[data-step="2"]')).toHaveAttribute("data-done", "");
  // Both sign in; the first presses first.
  await signInHere(first, "Dana", "dana@example.com");
  await signInHere(second, "Eve", "eve@example.com");
  await button(first, "Be this Lines' owner").click();
  await expect(first.locator('[data-step="3"]')).toHaveAttribute("data-done", "");
  await button(second, "Be this Lines' owner").click();
  await expect(second.getByRole("alert")).toContainText("This Lines has an owner already");
  // Looked at again, it is set up, and offers them nothing.
  await second.reload();
  await expect(second.getByRole("heading", { name: "This Lines already has its owner" })).toBeVisible();
  const visitor = await fresh(browser);
  await visitor.goto(`${address}/setup.html`);
  await expect(visitor.getByRole("heading", { name: "This Lines already has its owner" })).toBeVisible();
  await expect(visitor.getByLabel("Setup code")).toHaveCount(0);
  await shot(visitor, "setup-4-locked");
});

test("a copy with no setup code, or with LINES_ADMINS set, shows only that it has its owner, light and dark", async ({ browser }) => {
  const code = base["LINES_SETUP_CODE"];
  try {
    for (const [what, set] of [["no code", { LINES_SETUP_CODE: undefined }], ["LINES_ADMINS", { LINES_ADMINS: "nkaustin83:123" }]] as const) {
      Object.assign(base, { LINES_SETUP_CODE: code, LINES_ADMINS: undefined }, set);
      for (const scheme of ["light", "dark"] as const) {
        const page = await fresh(browser, scheme);
        await page.goto(`${address}/setup.html`);
        await expect(page.getByRole("heading", { name: "This Lines already has its owner" })).toBeVisible();
        await expect(page.getByLabel("Setup code")).toHaveCount(0);
        await expect(page.locator("[data-step], button, input")).toHaveCount(0);
        if (what === "no code") await shot(page, `setup-5-closed-${scheme}`);
        await page.context().close();
      }
    }
  } finally {
    Object.assign(base, { LINES_SETUP_CODE: code, LINES_ADMINS: undefined });
  }
});

test("GitHub sends the owner back and the database is silent: the page says what is so within 20 seconds, each sentence whole, and looked at again it goes on", async ({ browser }) => {
  test.setTimeout(180_000);
  const page = await fresh(browser);
  /** From the setup page to GitHub, and back. How long the way back took. */
  const makeIt = async () => {
    await page.goto(`${address}/setup.html`);
    const from = Date.now();
    await button(page, "Make it on GitHub").click();
    await expect(page.getByRole("heading", { name: "Not finished" })).toBeVisible({ timeout: 40_000 });
    return Date.now() - from;
  };
  const seen = async (name: string, says: string) => {
    await expect(page.locator("p")).toHaveText(says);
    for (const width of [390, 360]) expect(await onTwoLines(page, page.locator("body"), width), `${name}, ${width}`).toEqual([]);
    for (const width of [390, 1280])
      for (const colorScheme of ["light", "dark"] as const) {
        await page.emulateMedia({ colorScheme });
        await at(page, width, "comfortable");
        await shot(page, `${name}-${width}-${colorScheme}`);
      }
    await page.emulateMedia({ colorScheme: "light" });
  };
  const step = page.locator('[data-step="2"]');
  await page.goto(`${address}/setup.html`);
  await giveSetupCode(page);
  await expect(page.locator('[data-step="1"]')).toHaveAttribute("data-done", "");

  // Before the code is spent. The page stands at the address GitHub sent it to, and a reload is all it asks for.
  const before = silentPool(made.pool as never, { at: /insert into "lines_settings" as s/, done: true });
  db = before;
  expect(await makeIt()).toBeLessThan(20_000);
  await seen("app-keys-still-there", "This Lines could not reach its database. Your App is made at GitHub. Its keys still wait there. They wait for one hour. Reload this page in a minute.");
  before.back();
  await page.reload();
  await expect(step).toContainText("lines-localhost-k3f9");

  // After GitHub gave the keys.
  const after = silentPool(made.pool as never, { at: /insert into "lines_app"/, done: false });
  const again = async (to: typeof db) => {
    for (const t of ["lines_settings", "lines_app"]) await made.db.query(`delete from "${t}"`);
    forgetSettings();
    db = to;
  };
  await again(after);
  expect(await makeIt()).toBeLessThan(20_000);
  await seen("app-keys-may-not-be-kept", "This Lines could not reach its database. Your App's keys may not be kept. Reload this page in a minute to see. If not, delete that App at GitHub. Then make it again here.");
  await expect(page.getByRole("link", { name: "delete that App at GitHub" })).toHaveAttribute("href", "https://github.com/settings/apps/lines-localhost-k3f9/advanced");
  after.back();
  await page.reload();
  await expect(step).toContainText("lines-localhost-k3f9");

  // A database that answers, and does not keep them.
  await again({ query: async (sql, values) => (/insert into "lines_app"/.test(sql) ? Promise.reject(Object.assign(new Error("made up"), { code: "42P01" })) : (made.pool as unknown as { query: typeof before.query }).query(sql, values)) });
  await makeIt();
  await seen("app-keys-not-kept", "Lines could not keep your App's keys. Delete that App at GitHub. Then make it again here.");
  db = null;
  await page.getByRole("link", { name: "make it again here" }).click();
  await expect(button(page, "Make it on GitHub")).toBeVisible();
  await page.context().close();
});
