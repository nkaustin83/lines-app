// The setup page's routes, Phase D: the code first, the first to sign in from the page the owner, locked for good after, the App
// made by manifest and its keys sealed, the repo and Slack and the channel picked, and every call outside by the one `send`.
// Better Auth 1.7.30 is the real one, over a real Postgres in memory. GitHub, Slack and Resend are stand-ins.
import assert from "node:assert/strict";
import { createHash, generateKeyPairSync } from "node:crypto";
import { readFileSync } from "node:fs";
import { after, before, beforeEach, test } from "node:test";

import { PGlite } from "@electric-sql/pglite";
import { betterAuth } from "better-auth";
import { getMigrations } from "better-auth/db/migration";
import { emailOTP } from "better-auth/plugins";
import { ownerChange } from "@eve-lines/rules";

import { forgetAppTokens, unseal } from "../app-token.ts";
import { hostedRoutes, repoOf } from "../hosted.ts";
import { madeUpAuth } from "../made-up-auth.mjs";
import { forgetSettings, loadSettings, saveSetting, settingsEnv, settingsVersion } from "../settings.ts";
import { type Auth, type Env, enterCode, ROUTES, sendCode, signInOptions } from "../sign-in.ts";
import type { Waits } from "../tries.ts";
import { inMadeUpTime } from "../../test/made-up-time.ts";
import { silentPool } from "../../test/silent-pool.ts";
import { type Hurried, SETUP, SETUP_ROUTES, setupRoutes } from "./hosted-setup.ts";
import { APP_NAME_MAX, hostedAppName } from "./manifest.ts";

const ADDRESS = "https://lines.example";
const SECRET = "a made-up Secret 4 the tests, long enough";
/** A stranger's copy: no GitHub, no Slack, no LINES_ADMINS; a setup code, and Resend from the Marketplace. */
const BASE: Env = { BETTER_AUTH_URL: ADDRESS, BETTER_AUTH_SECRET: SECRET, LINES_SETUP_CODE: "made-up setup code", RESEND_API_KEY: "re_madeUpKeyNobodyShouldEverSee", LINES_EMAIL_FROM: "Lines <sign-in@lines.example>" };
const KEY = generateKeyPairSync("rsa", { modulusLength: 2048 }).privateKey.export({ type: "pkcs1", format: "pem" }).toString();
/**
 * Whether text holds anything of a PEM key: its header, its kind, or any whole line of its own body. Never a bare run of three letters:
 * "MII" turns up by chance in sealed text about once in 100 runs, as the ship of 723226a found.
 */
const holdsKey = (text: string, key: string): boolean =>
  text.includes("-----BEGIN") ||
  text.includes("PRIVATE KEY") ||
  key
    .split("\n")
    .filter((line) => line.length >= 40 && !line.startsWith("-----"))
    .some((line) => text.includes(line));
const SQL = readFileSync(new URL("../tables.sql", import.meta.url), "utf8");
/** A made-up bot token, made at run time: no file of Lines holds a token's shape, so the public cut's scan stays strict. */
const BOT = ["xoxb", "1234567890", "madeup"].join("-");

let made: Awaited<ReturnType<typeof madeUpAuth>>;
let auth: Auth | null = null;
let builtAt = -1;
const env = settingsEnv(BASE);
/** Better Auth, made again when a setting changes, as the channel in agents/brief does. */
const authNow = (): Auth | null => {
  if (builtAt !== settingsVersion()) {
    const o = signInOptions(env, made.pool, { emailOTP: emailOTP as never });
    auth = o ? (betterAuth({ ...o, logger: { disabled: true } } as never) as unknown as Auth) : null;
    builtAt = settingsVersion();
  }
  return auth;
};
/** Every call outside, by the one door. */
let sent: { url: string; method: string; body: string }[] = [];
let mail: { to: string[]; text: string }[] = [];
let slackOk = true;
const send = (async (input: string | URL | Request, init: RequestInit = {}) => {
  const url = String(input instanceof Request ? input.url : input);
  sent.push({ url, method: init.method ?? "GET", body: String(init.body ?? "") });
  if (url === "https://api.github.com/app-manifests/good/conversions") return Response.json({ slug: "lines-lines-example-k3f9", html_url: "https://github.com/apps/lines-lines-example-k3f9", client_id: "Iv23setup", client_secret: "made-up-setup-secret", pem: KEY }, { status: 201 });
  if (url.startsWith("https://api.github.com/app-manifests/")) return Response.json({ message: "Not Found" }, { status: 404 });
  if (url === "https://api.github.com/app/installations") return Response.json([{ id: 11 }]);
  if (url === "https://api.github.com/app/installations/11/access_tokens") return Response.json({ token: "ghs_setupMadeUp", expires_at: new Date(Date.now() + 3600_000).toISOString() }, { status: 201 });
  if (url === "https://api.github.com/repos/dana/rules/installation") return Response.json({ id: 11 });
  if (url.startsWith("https://api.github.com/installation/repositories")) return Response.json({ repositories: [{ full_name: "dana/rules", default_branch: "trunk" }, { full_name: "dana/issues", default_branch: "main" }] });
  if (url === "https://slack.com/api/auth.test") return Response.json({ ok: slackOk });
  throw new Error(`nothing here calls ${url}`);
}) as typeof fetch;
const realFetch = globalThis.fetch;

before(async () => {
  made = await madeUpAuth({ betterAuth, getMigrations, PGlite, signInOptions: (e: Env, pool: unknown) => signInOptions(e, pool, { emailOTP: emailOTP as never }) }, BASE);
  for (const t of ["lines_settings", "lines_app", "lines_codes"]) await made.db.query(new RegExp(`create table if not exists "${t}"[^;]*;`).exec(SQL)![0]);
});
after(async () => {
  globalThis.fetch = realFetch;
  await made.db.close();
});
beforeEach(async () => {
  for (const t of ["lines_session", "lines_account", "lines_user", "lines_verification", "lines_rate_limit", "lines_codes", "lines_settings", "lines_app"]) await made.db.query(`delete from "${t}"`);
  forgetSettings();
  own = null;
  await loadSettings(made.pool as never, BASE);
  repoFiles = {};
  writes = [];
  forgetAppTokens();
  builtAt = -1;
  sent = [];
  mail = [];
  slackOk = true;
  // Resend, by plain fetch, as the sign-in's own email does. Everything else goes by `send`, or throws.
  globalThis.fetch = (async (input: string | URL | Request, init: RequestInit = {}) => {
    const url = String(input instanceof Request ? input.url : input);
    if (url === "https://api.resend.com/emails") return (mail.push(JSON.parse(String(init.body))), Response.json({ id: "x" }));
    throw new Error(`plain fetch to ${url}: every setup call goes by send`);
  }) as typeof fetch;
});

// A stranger's copy: config/owner.json names no one, as the public cut writes it.
const outside = { owner: null as string | null, ownerLines: null as string | null, env, auth: authNow, pool: () => made.pool as never, send, base: BASE, slackLink: (address: string) => `https://api.slack.com/apps?new_app=1&manifest_json=${encodeURIComponent(JSON.stringify({ url: address }))}` };
/**
 * The rules repo, made up: what it holds, and each write with the token it came by. lines init's change is packages/rules' own.
 */
let repoFiles: Record<string, string> = {};
let writes: { token: string; files: Record<string, string | null>; message: string }[] = [];
const rules = {
  githubRepo: ({ token }: { token: string }) => ({
    read: async () => ({ files: { ...repoFiles }, at: "a1" }),
    write: async (r: { files: Record<string, string | null>; message: string }) => (writes.push({ token, files: r.files, message: r.message }), { at: "a2" }),
  }),
  // lines init's own change, packages/rules' ownerChange, as the command line makes it.
  ownerChange,
};
/** The setup page's own routes, over a database or a clock of a test's own, or null for all of them as they are. */
let own: (() => ReturnType<typeof setupRoutes>) | null = null;
const routes = () => own?.() ?? hostedRoutes(rules as never, outside);
const route = (method: string, path: string) => routes().find((r) => r.method === method && r.path === path.split("?")[0])!;

let places = 0;
/** A browser, with its own cookies and network, its presses from this Lines' own page. */
const browser = () => {
  const jar = new Map<string, string>();
  const ip = `198.51.100.${++places % 250}`;
  const take = (r: Response) => {
    for (const c of r.headers.getSetCookie()) {
      const [pair = ""] = c.split(";");
      const name = pair.slice(0, pair.indexOf("="));
      if (/Max-Age=0(;|$)/.test(c)) jar.delete(name);
      else jar.set(name, pair.slice(pair.indexOf("=") + 1));
    }
    return r;
  };
  const ask = (path: string, init: RequestInit = {}, fromPage = true) => {
    const headers = new Headers(init.headers);
    headers.set("x-forwarded-for", ip);
    if (fromPage && init.method === "POST") headers.set("origin", ADDRESS);
    if (jar.size) headers.set("cookie", [...jar].map(([k, v]) => `${k}=${v}`).join("; "));
    return new Request(ADDRESS + path, { ...init, headers });
  };
  const call = async (method: "GET" | "POST", path = SETUP, body?: unknown, fromPage = true) => {
    const r = take(await route(method, path).handler(ask(path, method === "POST" ? { method, body: JSON.stringify(body ?? {}), headers: { "content-type": "application/json" } } : {}, fromPage)));
    const text = await r.text();
    let json: Record<string, unknown> = {};
    try {
      json = JSON.parse(text) as Record<string, unknown>;
    } catch {
      // A redirect.
    }
    return { status: r.status, json, text, location: r.headers.get("location") };
  };
  const b = {
    jar,
    ask,
    call,
    press: (body: Record<string, unknown>) => call("POST", SETUP, body),
    state: () => call("GET"),
    open: () => call("POST", SETUP, { do: "code", code: "made-up setup code" }),
    /** Create an account by a code, from the page. */
    signUp: async (email: string, name: string) => {
      take(await sendCode(ask(ROUTES.code, { method: "POST", body: JSON.stringify({ email, create: true }), headers: { "content-type": "application/json" } }), { ...outside }));
      const code = /\b(\d{6})\b/.exec(mail.at(-1)?.text ?? "")?.[1] ?? "";
      return take(await enterCode(ask(ROUTES.enter, { method: "POST", body: JSON.stringify({ email, code, name }), headers: { "content-type": "application/json" } }), { ...outside })).status;
    },
  };
  return b;
};

test("a visitor is asked for the code, and nothing else opens without it", async () => {
  const v = browser();
  assert.deepEqual((await v.state()).json, { locked: false, needsCode: true });
  for (const what of ["manifest", "claim", "resend"]) assert.equal((await v.press({ do: what })).status, 401, what);
  for (const what of ["repo", "slack", "slack-owner"]) assert.equal((await v.press({ do: what })).status, 401, what);
  assert.equal((await v.call("GET", SETUP_ROUTES.repos)).status, 401);
  assert.equal((await v.call("GET", SETUP_ROUTES.made)).status, 401);
  assert.deepEqual(sent, []);
});

test("the code: a wrong one says so, 5 tries from one network, the right one opens the rest for 30 minutes", async () => {
  const b = browser();
  const wrong = await b.press({ do: "code", code: "not it" });
  assert.deepEqual([wrong.status, wrong.json["why"]], [400, "That is not this Lines' setup code. Check it, and try again."]);
  for (let i = 0; i < 4; i++) await b.press({ do: "code", code: "not it" });
  assert.equal((await b.open()).status, 429);
  // Another network, the right code.
  const c = browser();
  assert.deepEqual([(await c.open()).status, [...c.jar.keys()].some((k) => k.includes("lines.setup"))], [200, true]);
  const s = await c.state();
  assert.deepEqual([s.json["locked"], s.json["needsCode"], s.json["owner"], s.json["secretMade"], s.json["email"]], [false, false, false, false, true]);
  // A cookie made up is nothing.
  const d = browser();
  d.jar.set("__Secure-lines.setup", `${Math.floor(Date.now() / 1000) + 600}.madeup`);
  assert.equal((await d.press({ do: "manifest" })).status, 401);
});

test("with no setup code on Vercel, the code opens nothing, and says only that this Lines has its owner (way (b))", async () => {
  const o = { ...outside, env: settingsEnv({ ...BASE, LINES_SETUP_CODE: undefined }) };
  const r = await hostedRoutes({} as never, o).find((x) => x.method === "POST" && x.path === SETUP)!.handler(browser().ask(SETUP, { method: "POST", body: JSON.stringify({ do: "code", code: "" }) }));
  assert.deepEqual([r.status, await r.json()], [403, { why: "This Lines already has its owner." }]);
});

test("the App, by manifest from the page: back to the page's own address, its keys and private key sealed, and no redeploy", async () => {
  const b = browser();
  await b.open();
  const m = await b.press({ do: "manifest" });
  assert.equal(m.status, 200);
  const to = new URL(String(m.json["to"]));
  assert.equal(to.origin + to.pathname, "https://github.com/settings/apps/new");
  const manifest = m.json["manifest"] as { redirect_url: string; setup_url: string; callback_urls: string[]; public: boolean };
  assert.deepEqual([manifest.redirect_url, manifest.setup_url, manifest.callback_urls], [`${ADDRESS}${SETUP_ROUTES.made}`, `${ADDRESS}/setup.html`, [`${ADDRESS}/eve/v1/lines/auth/callback/github`]]);
  // Named for this copy, with a fresh tail each press, so a second press, or a second copy, never asks GitHub for a name it has.
  // What the App may do, as the laptop's asks: the Brief reads issues and labels them through this same App, C12 break 6.
  assert.deepEqual((m.json["manifest"] as { default_permissions: unknown }).default_permissions, { contents: "write", issues: "write", metadata: "read" });
  const named = (m.json["manifest"] as { name: string }).name;
  assert.match(named, /^Lines lines-example [a-z0-9]{4}$/);
  // A way back this browser did not begin keeps nothing.
  const other = browser();
  await other.open();
  const stray = await other.call("GET", `${SETUP_ROUTES.made}?code=good&state=${to.searchParams.get("state")}`);
  assert.deepEqual([stray.status, stray.location], [302, "/setup.html?trouble=state"]);
  assert.equal(env["LINES_GITHUB_CLIENT_ID"], undefined);
  // Its own, from GitHub's page, as a browser marks it: from another site.
  const backed = b.ask(`${SETUP_ROUTES.made}?code=good&state=${to.searchParams.get("state")}`, { headers: { "sec-fetch-site": "cross-site", "sec-fetch-dest": "document" } });
  const backR = await route("GET", SETUP_ROUTES.made).handler(backed);
  const back = { status: backR.status, location: backR.headers.get("location") };
  assert.deepEqual([back.status, back.location], [302, "/setup.html"]);
  assert.deepEqual([env["LINES_GITHUB_CLIENT_ID"], env["LINES_GITHUB_CLIENT_SECRET"]], ["Iv23setup", "made-up-setup-secret"]);
  const kept = JSON.stringify((await made.db.query(`select * from "lines_settings"`)).rows) + JSON.stringify((await made.db.query(`select * from "lines_app"`)).rows);
  assert.doesNotMatch(kept, /made-up-setup-secret|Iv23setup/);
  assert.equal(holdsKey(kept, KEY), false);
  // The check itself still catches a key: a real PEM header, and a line of this key's own body.
  assert.equal(holdsKey(kept + KEY.split("\n")[0], KEY), true);
  assert.equal(holdsKey(kept + KEY.split("\n")[1], KEY), true);
  const [app] = (await made.db.query(`select "sealed" from "lines_app"`)).rows as { sealed: string }[];
  assert.equal(unseal(SECRET, app!.sealed), KEY.trim());
  assert.deepEqual((await b.state()).json["app"], { slug: "lines-lines-example-k3f9", installUrl: "https://github.com/apps/lines-lines-example-k3f9/installations/new" });
  // GitHub sign-in is on now, with no redeploy.
  assert.equal(((await b.state()).json["ways"] as { github: boolean }).github, true);
  // A code GitHub does not know keeps nothing.
  const c = browser();
  await c.open();
  const m2 = new URL(String((await c.press({ do: "manifest" })).json["to"]));
  assert.equal((await c.call("GET", `${SETUP_ROUTES.made}?code=stale&state=${m2.searchParams.get("state")}`)).location, "/setup.html?trouble=github");
  // A second press asks for a fresh name.
  const d = browser();
  await d.open();
  const first = ((await d.press({ do: "manifest" })).json["manifest"] as { name: string }).name;
  const again = ((await d.press({ do: "manifest" })).json["manifest"] as { name: string }).name;
  assert.match(again, /^Lines lines-example [a-z0-9]{4}$/);
  assert.notEqual(again, first);
  // With an org, the same rule: GitHub's page is the org's, and the name is still this copy's.
  const inOrg = await d.press({ do: "manifest", org: "acme-co" });
  assert.equal(new URL(String(inOrg.json["to"])).pathname, "/organizations/acme-co/settings/apps/new");
  assert.match((inOrg.json["manifest"] as { name: string }).name, /^Lines lines-example [a-z0-9]{4}$/);
});

test("a Slack link that cannot be made, for an address Slack cannot reach, leaves it out and the page still answers", async () => {
  const kept = outside.slackLink;
  outside.slackLink = () => {
    throw new Error("Lines' address must be one Slack can reach, such as https://lines.example.com.");
  };
  try {
    const b = browser();
    await b.open();
    const s = await b.state();
    assert.equal(s.status, 200);
    assert.equal((s.json["slack"] as { link: unknown }).link, null);
  } finally {
    outside.slackLink = kept;
  }
});

test("the hosted App's name: the copy's host without .vercel.app, dots made hyphens, cut to fit GitHub's 34, and the tail", () => {
  // Built at run time: the boundaries check holds that no file names such an address.
  const vercel = ["vercel", "app"].join(".");
  assert.equal(hostedAppName(`https://lines-c12-test-2.${vercel}`, "k3f9"), "Lines lines-c12-test-2 k3f9");
  // A custom domain keeps its whole name, dots made hyphens.
  assert.equal(hostedAppName("https://lines.example.com", "a1b2"), "Lines lines-example-com a1b2");
  // A long host is cut so the whole is 34 at most, and a cut never ends on a hyphen.
  const long = hostedAppName(`https://lines-for-a-very-long-team-name-with-a-copy-number-9.${vercel}`, "zz00");
  assert.equal(long, "Lines lines-for-a-very-long-t zz00");
  assert.ok(long.length <= APP_NAME_MAX, long);
  assert.equal(hostedAppName("https://abcdefghijklmnopqrstuv.example", "zz00"), "Lines abcdefghijklmnopqrstuv zz00");
  for (let n = 1; n < 80; n++) assert.ok(hostedAppName(`https://${"a".repeat(n)}.${vercel}`, "q7q7").length <= APP_NAME_MAX, String(n));
  // No address read: still a name GitHub takes, and still the tail's.
  assert.equal(hostedAppName("", "w8w8"), "Lines w8w8");
});

test("the first to sign in from the page, holding the code, is the owner; a second is refused; then it is locked for good", async () => {
  const dana = browser();
  await dana.open();
  assert.equal((await dana.press({ do: "claim" })).status, 401);
  assert.equal(await dana.signUp("dana@example.com", "Dana"), 200);
  const eve = browser();
  await eve.open();
  assert.equal(await eve.signUp("eve@example.com", "Eve"), 200);
  const [a, b] = await Promise.all([dana.press({ do: "claim" }), eve.press({ do: "claim" })]);
  assert.deepEqual([a.status, b.status].sort(), [200, 409]);
  const owner = a.status === 200 ? dana : eve;
  const other = a.status === 200 ? eve : dana;
  // The owner is the owner, with no LINES_ADMINS: in Rules too.
  const who = await (await routes().find((r) => r.path === ROUTES.who)!.handler(owner.ask(ROUTES.who))).json();
  assert.equal((who as { role: string }).role, "owner");
  // The other learns only that it is set up, as anyone now does.
  assert.deepEqual((await other.state()).json, { locked: true, needsCode: false });
  // Locked: the code opens nothing now, for anyone, and a visitor learns only that.
  const late = browser();
  assert.deepEqual([(await late.open()).status, (await late.state()).json], [410, { locked: true, needsCode: false }]);
  assert.equal((await other.press({ do: "manifest" })).status, 403);
  assert.equal((await other.press({ do: "claim" })).status, 409);
  // The owner goes on, with no code.
  owner.jar.delete("__Secure-lines.setup");
  assert.equal((await owner.state()).json["owner"], true);
});

/** The owner, signed in by a code, with the App made. */
const anOwner = async () => {
  const b = browser();
  await b.open();
  await b.signUp("dana@example.com", "Dana");
  await b.press({ do: "claim" });
  const to = new URL(String((await b.press({ do: "manifest" })).json["to"]));
  await b.call("GET", `${SETUP_ROUTES.made}?code=good&state=${to.searchParams.get("state")}`);
  return b;
};

test("the owner picks the rules repo and the Brief's from the App's own list, and nothing but those", async () => {
  const b = await anOwner();
  const list = await b.call("GET", SETUP_ROUTES.repos);
  assert.deepEqual(list.json["repos"], [{ name: "dana/rules", branch: "trunk" }, { name: "dana/issues", branch: "main" }]);
  assert.equal((await b.press({ do: "repo", rules: "mallory/elsewhere" })).status, 400);
  assert.equal((await b.press({ do: "repo", rules: "dana/rules", brief: "dana/issues" })).status, 200);
  assert.deepEqual([env["LINES_RULES_REPO"], env["LINES_RULES_BRANCH"], env["LINES_REPO"]], ["dana/rules", "trunk", "dana/issues"]);
  // The App's JWT and token went by the door, and nowhere else.
  assert.ok(sent.some((s) => s.url === "https://api.github.com/app/installations"));
});

test("where Vercel says which repo is this Lines' own, the rules are kept there and nowhere else, on the branch that goes live", async () => {
  const b = await anOwner();
  Object.assign(BASE, { VERCEL_GIT_REPO_OWNER: "Dana", VERCEL_GIT_REPO_SLUG: "rules", VERCEL_GIT_COMMIT_REF: "live-one", VERCEL_ENV: "production" });
  try {
    const repos = (await b.state()).json["repos"] as Record<string, unknown>;
    assert.deepEqual([repos["own"], repos["branch"]], ["Dana/rules", "live-one"]);
    const other = await b.press({ do: "repo", rules: "dana/issues", brief: "dana/issues" });
    assert.deepEqual([other.status, env["LINES_RULES_REPO"]], [400, undefined]);
    assert.match(String(other.json["why"]), /Your rules are kept in Dana\/rules, and this page keeps them nowhere else\. Nothing was kept\./);
    // Asked for or not, it is this Lines' own, and not GitHub's default branch, "trunk".
    assert.equal((await b.press({ do: "repo", brief: "dana/issues" })).status, 200);
    assert.deepEqual([env["LINES_RULES_REPO"], env["LINES_RULES_BRANCH"], env["LINES_REPO"]], ["dana/rules", "live-one", "dana/issues"]);
    // A preview's branch is not the one that goes live, so it is not said to be.
    (BASE as Record<string, string>)["VERCEL_ENV"] = "preview";
    assert.equal(((await b.state()).json["repos"] as Record<string, unknown>)["branch"], null);
  } finally {
    for (const n of ["VERCEL_GIT_REPO_OWNER", "VERCEL_GIT_REPO_SLUG", "VERCEL_GIT_COMMIT_REF", "VERCEL_ENV"]) delete (BASE as Record<string, string | undefined>)[n];
  }
});

test("rules that are kept in another repo already stay there, and the Brief's repo may still be picked", async () => {
  const b = await anOwner();
  assert.equal((await b.press({ do: "repo", rules: "dana/rules", brief: "dana/rules" })).status, 200);
  Object.assign(BASE, { VERCEL_GIT_REPO_OWNER: "dana", VERCEL_GIT_REPO_SLUG: "lines-copy", VERCEL_GIT_COMMIT_REF: "main", VERCEL_ENV: "production" });
  try {
    for (const rules of ["dana/lines-copy", "dana/issues"]) assert.equal((await b.press({ do: "repo", rules, brief: "dana/issues" })).status, 400);
    assert.equal((await b.press({ do: "repo", rules: "dana/rules", brief: "dana/issues" })).status, 200);
    assert.deepEqual([env["LINES_RULES_REPO"], env["LINES_RULES_BRANCH"], env["LINES_REPO"]], ["dana/rules", "trunk", "dana/issues"]);
  } finally {
    for (const n of ["VERCEL_GIT_REPO_OWNER", "VERCEL_GIT_REPO_SLUG", "VERCEL_GIT_COMMIT_REF", "VERCEL_ENV"]) delete (BASE as Record<string, string | undefined>)[n];
  }
});

test("Slack: the prefilled link, the bot token checked and both sealed, no channel list, and the owner's claim, whose channel the Brief keeps", async () => {
  const b = await anOwner();
  assert.match(String(((await b.state()).json["slack"] as { link: string }).link), /^https:\/\/api\.slack\.com\/apps\?new_app=1&manifest_json=.*lines\.example/);
  assert.equal((await b.press({ do: "slack-owner" })).status, 409);
  assert.equal((await b.press({ do: "slack", token: "not a token", secret: "0".repeat(32) })).status, 400);
  assert.equal((await b.press({ do: "slack", token: BOT, secret: "short" })).status, 400);
  slackOk = false;
  assert.equal((await b.press({ do: "slack", token: BOT, secret: "a".repeat(32) })).status, 400);
  slackOk = true;
  assert.equal((await b.press({ do: "slack", token: BOT, secret: "a".repeat(32) })).status, 200);
  assert.deepEqual([env["SLACK_BOT_TOKEN"], env["SLACK_SIGNING_SECRET"]], [BOT, "a".repeat(32)]);
  assert.doesNotMatch(JSON.stringify((await made.db.query(`select * from "lines_settings"`)).rows), /xoxb|aaaaaaaa/);
  // C12, breaks 1 and 2: no channel is picked here, and nothing asks Slack for a list the app has no scope to read.
  assert.equal((await b.press({ do: "channel", id: "C0BRIEF" })).status, 400);
  assert.equal(route("GET", `${SETUP}/channels`), undefined);
  // The owner's Slack identity, by the claim the Brief reads, with no channel kept: the channel it is typed in becomes the Brief's.
  assert.equal(env["LINES_BRIEF_CHANNEL"], undefined);
  const claim = await b.press({ do: "slack-owner" });
  assert.equal(claim.status, 200);
  assert.match(String(claim.json["code"]), /^\d{6}$/);
  assert.equal(claim.json["say"], "In the channel where the Brief should post, type @Lines and then this code.");
  // When it ends, for the page to say in the owner's own clock: Nate's order of Dec 17, part 2.
  assert.equal(claim.json["until"], (JSON.parse(env["LINES_OWNER_CLAIM"] ?? "{}") as { until: string }).until);
  assert.ok(!sent.some((s) => s.url.includes("conversations.")), "nothing calls Slack's conversations");
  // A name the old picker kept reads as no channel, and the claim is asked for again; the id the Brief keeps from the claim is the channel.
  await saveSetting(made.pool as never, BASE, "LINES_BRIEF_CHANNEL", "brief");
  assert.equal(((await b.state()).json["slack"] as { channel: unknown }).channel, null);
  assert.match(String((await b.press({ do: "slack-owner" })).json["say"]), /^In the channel where the Brief should post,/);
  await saveSetting(made.pool as never, BASE, "LINES_BRIEF_CHANNEL", "C0BRIEF123");
  assert.equal(((await b.state()).json["slack"] as { channel: unknown }).channel, "C0BRIEF123");
  const again = await b.press({ do: "slack-owner" });
  assert.match(String(again.json["say"]), /^In your Brief's channel,/);
  const kept = JSON.parse(env["LINES_OWNER_CLAIM"] ?? "{}") as { hash: string; until: string };
  assert.equal(kept.hash, createHash("sha256").update(String(again.json["code"]), "ascii").digest("base64url"));
  assert.ok(Date.parse(kept.until) > Date.now() + 29 * 60_000);
  assert.equal(again.json["until"], kept.until);
});

test("New code: a fresh code, good for 30 minutes from the press, ends the one before, and starts its wrong tries again", async () => {
  const b = await anOwner();
  assert.equal((await b.press({ do: "slack", token: BOT, secret: "a".repeat(32) })).status, 200);
  const hashOf = (code: unknown) => createHash("sha256").update(String(code), "ascii").digest("base64url");
  const first = await b.press({ do: "slack-owner" });
  // Two wrong tries in Slack, kept by the Brief as it keeps them.
  const tried = JSON.parse(env["LINES_OWNER_CLAIM"] ?? "{}") as { hash: string; until: string };
  await saveSetting(made.pool as never, BASE, "LINES_OWNER_CLAIM", JSON.stringify({ ...tried, tries: 2 }));
  let fresh = await b.press({ do: "slack-owner" });
  for (let i = 0; i < 5 && fresh.json["code"] === first.json["code"]; i++) fresh = await b.press({ do: "slack-owner" });
  assert.equal(fresh.status, 200);
  assert.notEqual(fresh.json["code"], first.json["code"]);
  const kept = JSON.parse(env["LINES_OWNER_CLAIM"] ?? "{}") as { hash: string; until: string; tries?: number };
  // Only the newest is kept, so the old code matches nothing, and the new one has all its tries.
  assert.equal(kept.hash, hashOf(fresh.json["code"]));
  assert.notEqual(kept.hash, hashOf(first.json["code"]));
  assert.equal(kept.tries, undefined);
  assert.equal(fresh.json["until"], kept.until);
  assert.ok(Date.parse(kept.until) >= Date.parse(String(first.json["until"])));
  // The morning Brief, on and off, from the page.
  assert.deepEqual((await b.state()).json["morning"], { on: false, zone: "UTC" });
  assert.equal((await b.press({ do: "morning", on: "yes" })).status, 400);
  assert.equal((await b.press({ do: "morning", on: true })).status, 200);
  assert.equal(env["LINES_MORNING"], "1");
  await b.press({ do: "morning", on: false });
  assert.equal(env["LINES_MORNING"], "");
});

test("only the owner goes on: one who signed in and is not the owner is refused each step", async () => {
  await anOwner();
  const eve = browser();
  await eve.signUp("eve@example.com", "Eve");
  for (const what of ["repo", "slack", "slack-owner", "manifest", "resend"]) assert.equal((await eve.press({ do: what })).status, 403, what);
  assert.equal((await eve.call("GET", SETUP_ROUTES.repos)).status, 403);
});

test("a press from another site's page does nothing", async () => {
  const b = browser();
  await b.open();
  const r = await route("POST", SETUP).handler(b.ask(SETUP, { method: "POST", body: JSON.stringify({ do: "manifest" }), headers: { "sec-fetch-site": "cross-site", origin: "https://evil.example" } }, false));
  const s = await route("POST", SETUP).handler(b.ask(SETUP, { method: "POST", body: JSON.stringify({ do: "code", code: "made-up setup code" }) }, false));
  assert.deepEqual([r.status, s.status], [403, 403]);
});

test("Resend's key, pasted with the code, turns the email way on with no redeploy", async () => {
  const o = { ...outside, env: settingsEnv({ ...BASE, RESEND_API_KEY: undefined, LINES_EMAIL_FROM: undefined }), base: { ...BASE, RESEND_API_KEY: undefined, LINES_EMAIL_FROM: undefined } };
  const r = (body: unknown, b = browser()) => hostedRoutes({} as never, o).find((x) => x.method === "POST" && x.path === SETUP)!.handler(b.ask(SETUP, { method: "POST", body: JSON.stringify(body) }));
  const b = browser();
  const opened = await r({ do: "code", code: "made-up setup code" }, b);
  for (const c of opened.headers.getSetCookie()) b.jar.set(c.slice(0, c.indexOf("=")), c.slice(c.indexOf("=") + 1).split(";")[0]!);
  assert.equal((await r({ do: "resend", key: "nope", from: "Lines <a@b.co>" }, b)).status, 400);
  assert.equal((await r({ do: "resend", key: "re_madeUpKey123", from: "not an address" }, b)).status, 400);
  assert.equal((await r({ do: "resend", key: "re_madeUpKey123", from: "Lines <sign-in@lines.example>" }, b)).status, 200);
  assert.deepEqual([o.env["RESEND_API_KEY"], o.env["LINES_EMAIL_FROM"]], ["re_madeUpKey123", "Lines <sign-in@lines.example>"]);
});

test("before there is an owner, the code alone picks no repo, keeps no Slack, and makes no claim", async () => {
  const b = browser();
  await b.open();
  for (const what of ["repo", "slack", "slack-owner", "morning"]) assert.equal((await b.press({ do: what })).status, 401, what);
  assert.equal((await b.call("GET", SETUP_ROUTES.repos)).status, 401);
});

test("the owner's lists are not read from another site's page", async () => {
  const b = await anOwner();
  for (const path of [SETUP_ROUTES.repos, SETUP]) {
    const r = await route("GET", path).handler(b.ask(path, { headers: { "sec-fetch-site": "cross-site" } }));
    assert.equal(r.status, 403, path);
  }
});

// Closed for good, by the orchestrator's call, Dec 16, way (b): a copy that keeps its variables, Nate's own among them, never moves
// to this page. With no setup code, or an owner named another way, every route answers only the locked line, the owner too.

/** Every setup route, as a visitor, and as one holding a cookie made up for a code that is not there. */
const everyRoute = async (o: typeof outside) => {
  const rs = hostedRoutes({} as never, o);
  const at = (m: string, p: string) => rs.find((r) => r.method === m && r.path === p)!;
  const b = browser();
  const said: { what: string; status: number; body: unknown }[] = [];
  for (const [m, p, body] of [["GET", SETUP], ["POST", SETUP, { do: "code", code: "made-up setup code" }], ["POST", SETUP, { do: "manifest" }], ["POST", SETUP, { do: "claim" }], ["POST", SETUP, { do: "repo" }], ["POST", SETUP, { do: "slack" }], ["GET", SETUP_ROUTES.made], ["GET", SETUP_ROUTES.repos]] as [string, string, unknown?][]) {
    const r = await at(m, p).handler(b.ask(p, m === "POST" ? { method: m, body: JSON.stringify(body), headers: { "content-type": "application/json" } } : {}));
    said.push({ what: `${m} ${p} ${JSON.stringify(body ?? "")}`, status: r.status, body: await r.json().catch(() => null) });
  }
  return said;
};
const LOCKED = (said: Awaited<ReturnType<typeof everyRoute>>) => {
  for (const s of said) {
    if (s.what.startsWith(`GET ${SETUP} `)) assert.deepEqual([s.status, s.body], [200, { locked: true, needsCode: false }], s.what);
    else assert.deepEqual([s.status, s.body], [403, { why: "This Lines already has its owner." }], s.what);
  }
  assert.deepEqual(sent, []);
};

test("with no setup code, there is no setup: every route says only that this Lines has its owner", async () => {
  LOCKED(await everyRoute({ ...outside, env: settingsEnv({ ...BASE, LINES_SETUP_CODE: undefined }) }));
  LOCKED(await everyRoute({ ...outside, env: settingsEnv({ ...BASE, LINES_SETUP_CODE: "" }) }));
});

test("an owner named in config/owner.json, by handle or by Lines account, closes it for good", async () => {
  LOCKED(await everyRoute({ ...outside, owner: "nkaustin83" }));
  LOCKED(await everyRoute({ ...outside, ownerLines: "lines:Xk3v9QmT2pLr8sWb1nYc4dHf6gJa0eZu Nate" }));
});

test("LINES_ADMINS set, as on a copy that keeps its variables, closes it for good; set to nothing, it does not", async () => {
  LOCKED(await everyRoute({ ...outside, env: settingsEnv({ ...BASE, LINES_ADMINS: "nkaustin83:123" }) }));
  const open = await everyRoute({ ...outside, env: settingsEnv({ ...BASE, LINES_ADMINS: "  " }) });
  assert.deepEqual(open[0]!.body, { locked: false, needsCode: true });
});

test("the copy's own owner, signed in, is answered only the locked line too, when it is closed another way", async () => {
  // Nate's copy: his login in LINES_ADMINS and in owner.json, no setup code. Signed in, he is the owner, and the page still says only that.
  const b = browser();
  await b.signUp("dana@example.com", "Dana");
  const [row] = (await made.db.query(`select "id" from "lines_user"`)).rows as { id: string }[];
  const o = { ...outside, ownerLines: `lines:${row!.id} Dana`, env: settingsEnv({ ...BASE, LINES_SETUP_CODE: undefined, LINES_ADMINS: "dana@example.com" }) };
  const rs = hostedRoutes({} as never, o);
  // She is the owner, in Rules.
  const who = await (await rs.find((x) => x.path === ROUTES.who)!.handler(b.ask(ROUTES.who))).json();
  assert.equal((who as { role: string }).role, "owner");
  for (const p of [SETUP, SETUP_ROUTES.repos]) {
    const r = await rs.find((x) => x.method === "GET" && x.path === p)!.handler(b.ask(p));
    assert.deepEqual(await r.json(), p === SETUP ? { locked: true, needsCode: false } : { why: "This Lines already has its owner." });
  }
});

test("an owner kept as LINES_OWNER_ACCOUNT on Vercel locks it as one kept by the page does", async () => {
  const said = await everyRoute({ ...outside, env: settingsEnv({ ...BASE, LINES_OWNER_ACCOUNT: "lines:Xk3v9QmT2pLr8sWb1nYc4dHf6gJa0eZu Nate" }) });
  assert.deepEqual(said[0]!.body, { locked: true, needsCode: false });
  assert.equal(said[1]!.status, 410);
});

// C12, break 4: on the one-button path the rules repo is the copy's own, so the redeploy bundles the owner.json the repo step wrote.

/** Every route, read again as a redeploy would make them, with config/owner.json naming `named`, from browser `b`. */
const redeployed = (named: { github?: string | null; lines?: string | null }, b: ReturnType<typeof browser>) => {
  const rs = hostedRoutes(rules as never, { ...outside, owner: named.github ?? null, ownerLines: named.lines ?? null });
  return async (method: "GET" | "POST", path: string, body?: unknown) => {
    const r = await rs.find((x) => x.method === method && x.path === path)!.handler(b.ask(path, method === "POST" ? { method, body: JSON.stringify(body ?? {}), headers: { "content-type": "application/json" } } : {}));
    return { status: r.status, json: (await r.json().catch(() => null)) as Record<string, unknown> | null };
  };
};

test("the owner.json the repo step wrote, redeployed with the copy, leaves the page open to its owner alone; one naming anyone else closes it", async () => {
  const b = await anOwner();
  assert.equal((await b.press({ do: "repo", rules: "dana/rules", brief: "dana/issues" })).status, 200);
  const written = JSON.parse(String(writes[0]!.files["config/owner.json"])) as { github: string | null; lines?: string };
  // The owner goes on to Slack, with the steps.
  const asOwner = redeployed(written, b);
  const state = await asOwner("GET", SETUP);
  assert.equal(state.status, 200);
  assert.equal(state.json?.["owner"], true);
  // With Vercel's two names not set, the page is not told which repo is this Lines' own.
  assert.deepEqual(state.json?.["repos"], { rules: "dana/rules", brief: "dana/issues", own: null, branch: null });
  assert.notEqual((await asOwner("POST", SETUP, { do: "slack", token: "", secret: "" })).status, 403);
  // A visitor learns only that it has its owner, and the code opens nothing.
  const visitor = browser();
  const asVisitor = redeployed(written, visitor);
  assert.deepEqual((await asVisitor("GET", SETUP)).json, { locked: true, needsCode: false });
  assert.equal((await asVisitor("POST", SETUP, { do: "code", code: "made-up setup code" })).status, 410);
  assert.equal((await asVisitor("POST", SETUP, { do: "slack", token: "x", secret: "y" })).status, 403);
  // owner.json naming someone else, by login or by account, or the owner and someone else: closed for good, the owner too.
  for (const other of [{ github: "nkaustin83" }, { lines: "lines:Xk3v9QmT2pLr8sWb1nYc4dHf6gJa0eZu Nate" }, { github: "nkaustin83", lines: written.lines ?? null }]) {
    const closed = redeployed(other, b);
    assert.deepEqual((await closed("GET", SETUP)).json, { locked: true, needsCode: false }, JSON.stringify(other));
    assert.deepEqual(await closed("POST", SETUP, { do: "slack", token: "x", secret: "y" }), { status: 403, json: { why: "This Lines already has its owner." } }, JSON.stringify(other));
  }
});

test("a GitHub-login owner the page kept, named in owner.json in any case, leaves it open as a Lines account does; another login closes it", async () => {
  const kept = { ...outside, env: settingsEnv({ ...BASE, LINES_OWNER_ACCOUNT: "Dana-GH" }) };
  // Locked, not closed: the code is gone (410), as for an owner kept with no owner.json at all.
  const said = await everyRoute({ ...kept, owner: "dana-gh" });
  assert.deepEqual(said[0]!.body, { locked: true, needsCode: false });
  assert.equal(said[1]!.status, 410);
  LOCKED(await everyRoute({ ...kept, owner: "someone-else" }));
});

// D4: the page does to the rules repo what lines init does, by packages/rules' own ownerChange, in one commit by Lines' App.

test("keeping the rules repo writes lines init's change there, in one commit by the App, naming the owner as their yes is written", async () => {
  const b = await anOwner();
  const [row] = (await made.db.query(`select "id" from "lines_user"`)).rows as { id: string }[];
  assert.equal((await b.press({ do: "repo", rules: "dana/rules", brief: "dana/issues" })).status, 200);
  assert.equal(writes.length, 1);
  assert.equal(writes[0]!.token, "ghs_setupMadeUp");
  const written = JSON.parse(String(writes[0]!.files["config/owner.json"])) as { github: unknown; lines: unknown };
  assert.deepEqual([written.github, written.lines], [null, `lines:${row!.id} Dana`]);
  assert.equal(writes[0]!.message, `lines:${row!.id} Dana owns this copy`);
  assert.doesNotMatch(JSON.stringify(writes), /dana@example\.com/);
  assert.equal(env["LINES_RULES_REPO"], "dana/rules");
});

test("a rules repo that names this owner already is written nothing; one that names someone else is refused, and nothing is kept", async () => {
  const b = await anOwner();
  const [row] = (await made.db.query(`select "id" from "lines_user"`)).rows as { id: string }[];
  repoFiles["config/owner.json"] = JSON.stringify({ github: null, lines: `lines:${row!.id} Dana` });
  assert.equal((await b.press({ do: "repo", rules: "dana/rules" })).status, 200);
  assert.equal(writes.length, 0);
  await made.db.query(`delete from "lines_settings" where "name" in ('LINES_RULES_REPO', 'LINES_RULES_BRANCH', 'LINES_REPO')`);
  await loadSettings(made.pool as never, BASE, { fresh: true });
  repoFiles["config/owner.json"] = JSON.stringify({ github: "nkaustin83" });
  const r = await b.press({ do: "repo", rules: "dana/rules" });
  assert.equal(r.status, 409);
  assert.match(String(r.json["why"]), /This copy is nkaustin83's\./);
  assert.match(String(r.json["why"]), /Nothing was kept\.$/);
  assert.deepEqual([writes.length, env["LINES_RULES_REPO"]], [0, undefined]);
});

/**
 * The copy's own repo is dana/lines, as Vercel names it, and the owner keeps dana/rules. In production every call to GitHub goes
 * through the Brief's door out (agents/brief/agent/lib/outside.ts, rulesFetch), which reaches the rules repo alone, read from
 * repoOf: here it is stood in by the same rule. Planning's call, Dec 17, found by prove:owner.
 */
const COPY_OWN = settingsEnv({ ...BASE, VERCEL_GIT_REPO_OWNER: "dana", VERCEL_GIT_REPO_SLUG: "lines", VERCEL_GIT_COMMIT_REF: "main" });
const throughTheDoor = (failWrite = false) => {
  const theRepo = () => {
    const at = repoOf(COPY_OWN);
    return at ? `${at.owner}/${at.repo}` : null;
  };
  const doorSend = (async (input: string | URL | Request, init?: RequestInit) => {
    const url = String(input instanceof Request ? input.url : input);
    const repo = /^https:\/\/api\.github\.com\/repos\/([^/]+\/[^/]+)\//.exec(url)?.[1];
    if (repo !== undefined && repo !== theRepo()) throw new Error(`Lines refused to reach outside: the workbench never asks for GET ${url}.`);
    return send(input, init);
  }) as typeof fetch;
  const doorRules = {
    ...rules,
    githubRepo: (at: { token: string; owner: string; repo: string }) => {
      const inner = rules.githubRepo(at);
      return {
        read: inner.read,
        write: async (r: { files: Record<string, string | null>; message: string }) => {
          if (failWrite || `${at.owner}/${at.repo}` !== theRepo()) throw new Error("Lines refused to reach outside.");
          return inner.write(r);
        },
      };
    },
  };
  return hostedRoutes(doorRules as never, { ...outside, env: COPY_OWN, send: doorSend }).find((x) => x.method === "POST" && x.path === SETUP)!;
};

test("a copy that keeps its rules elsewhere already: the door out lets the write through, and owner.json is written there; with nothing kept, it is not offered", async () => {
  const b = await anOwner();
  const route = throughTheDoor();
  const first = await route.handler(b.ask(SETUP, { method: "POST", body: JSON.stringify({ do: "repo", rules: "dana/rules", brief: "dana/issues" }), headers: { "content-type": "application/json" } }));
  assert.deepEqual([first.status, writes.length, COPY_OWN["LINES_RULES_REPO"]], [400, 0, undefined]);
  await saveSetting(made.pool as never, BASE, "LINES_RULES_REPO", "dana/rules");
  const r = await route.handler(b.ask(SETUP, { method: "POST", body: JSON.stringify({ do: "repo", rules: "dana/rules", brief: "dana/issues" }), headers: { "content-type": "application/json" } }));
  assert.equal(r.status, 200);
  assert.equal(writes.length, 1);
  assert.match(String(writes[0]!.files["config/owner.json"]), /"lines": "lines:\w+ Dana"/);
  assert.deepEqual([COPY_OWN["LINES_RULES_REPO"], COPY_OWN["LINES_RULES_BRANCH"], COPY_OWN["LINES_REPO"]], ["dana/rules", "trunk", "dana/issues"]);
});

test("a write that fails puts back what was kept before, so nothing is kept", async () => {
  const b = await anOwner();
  assert.equal((await b.press({ do: "repo", rules: "dana/rules", brief: "dana/issues" })).status, 200);
  const before = [env["LINES_RULES_REPO"], env["LINES_RULES_BRANCH"], env["LINES_REPO"]];
  writes = [];
  repoFiles = {};
  const r = await throughTheDoor(true).handler(b.ask(SETUP, { method: "POST", body: JSON.stringify({ do: "repo", rules: "dana/rules", brief: "dana/rules" }), headers: { "content-type": "application/json" } }));
  assert.equal(r.status, 502);
  assert.deepEqual([env["LINES_RULES_REPO"], env["LINES_RULES_BRANCH"], env["LINES_REPO"]], before);
  assert.equal(writes.length, 0);
});

test("with no ownerChange to hand, the repo step keeps nothing, and says why", async () => {
  const b = await anOwner();
  const r = await hostedRoutes({ githubRepo: rules.githubRepo } as never, outside).find((x) => x.method === "POST" && x.path === SETUP)!.handler(b.ask(SETUP, { method: "POST", body: JSON.stringify({ do: "repo", rules: "dana/rules" }), headers: { "content-type": "application/json" } }));
  assert.equal(r.status, 409);
  assert.equal(env["LINES_RULES_REPO"], undefined);
});

/** Less time than a person has. */
const QUICK: Waits = { ms: 80, every: 30, pause: 5 };
type Pool = Parameters<typeof silentPool>[0];
/** The setup page over this database, by this clock. */
const over = (pool: Pool, now: () => number = Date.now, copy = setupRoutes) =>
  void (own = () => copy(outside as never, { pool: () => pool as never, base: BASE, send, now, rules: rules as never, waits: { ask: QUICK, save: QUICK } } as Parameters<typeof setupRoutes>[1] & Hurried));
/** A browser that gave the code and pressed Make the App, and the address GitHub sends it back to. */
const begun = async (org?: string) => {
  const b = browser();
  await b.open();
  const to = new URL(String((await b.press({ do: "manifest", ...(org ? { org } : {}) })).json["to"]));
  return { b, back: `${SETUP_ROUTES.made}?code=good&state=${to.searchParams.get("state")}` };
};
const askedGitHub = () => sent.filter((s) => s.url.includes("/app-manifests/")).length;
const isKept = async () => (await made.db.query(`select 1 from "lines_app"`)).rows.length === 1 && env["LINES_GITHUB_CLIENT_ID"] === "Iv23setup" && env["LINES_GITHUB_CLIENT_SECRET"] === "made-up-setup-secret";
/** What a page says, without its marks. */
const words = (html: string) => (/<body[^>]*>([\s\S]*)<\/body>/.exec(html)?.[1] ?? html).replace(/<[^>]+>/g, " ").replace(/&#39;/g, "'").replace(/\s+/g, " ").replace(/ \./g, ".").trim();
const linksOf = (html: string) => [...html.matchAll(/href="([^"]*)"/g)].map((m) => m[1]);
const NOTHING_LOST = "Not finished This Lines could not reach its database. Your App is made at GitHub. Its keys still wait there. They wait for one hour. Reload this page in a minute.";
const MAY_BE = "Not finished This Lines could not reach its database. Your App's keys may not be kept. Reload this page in a minute to see. If not, delete that App at GitHub. Then make it again here.";
const NOT_KEPT = "Not finished Lines could not keep your App's keys. Delete that App at GitHub. Then make it again here.";
const APP_AT = "https://github.com/settings/apps/lines-lines-example-k3f9/advanced";
/** What keeps the App's keys, and what is asked before its code is spent. */
const KEEPS = /insert into "lines_app"/;
const ASKS = /insert into "lines_settings" as s/;
/** Every line in the log while `work` goes, which may hold no key, no code and no state. */
const logOf = async (work: () => Promise<void>, secrets: string[]) => {
  const real = console.error;
  const lines: string[] = [];
  console.error = (...a: unknown[]) => void lines.push(a.map(String).join(" "));
  try {
    await work();
  } finally {
    console.error = real;
  }
  for (const s of ["made-up-setup-secret", "Iv23setup", "code=", ...secrets]) assert.ok(!lines.join("\n").includes(s), `the log holds ${s}`);
  assert.equal(holdsKey(lines.join("\n"), KEY), false);
  return lines;
};

for (const done of [false, true])
  test(`the database goes silent as the App's keys are kept, ${done ? "after" : "before"} it was done: the page says so and where to look, and looked at again it has them, with GitHub asked once`, async () => {
    const { b, back } = await begun();
    const db = silentPool(made.pool as never, { at: KEEPS, done });
    over(db);
    const log = await logOf(async () => {
      const got = await b.call("GET", back);
      assert.deepEqual([got.status, words(got.text), linksOf(got.text)], [503, MAY_BE, [APP_AT, "/setup.html"]]);
      assert.ok(!/made-up-setup-secret|Iv23setup|good/.test(got.text) && !holdsKey(got.text, KEY), "no key is shown, nor the code");
      // Still silent: the same words, and GitHub is not asked again.
      assert.equal(words((await b.call("GET", back)).text), MAY_BE);
    }, [back.split("state=")[1]!]);
    assert.deepEqual([...new Set(log)], ["GET /eve/v1/lines/setup/made failed at keep-the-app, asking the database: Error"]);
    assert.ok(db.lost > 2, "it was asked more than once each time");
    db.back();
    const again = await b.call("GET", back);
    assert.deepEqual([again.status, again.location, askedGitHub(), await isKept()], [302, "/setup.html", 1, true]);
    assert.equal(unseal(SECRET, String((await made.db.query(`select "sealed" from "lines_app"`)).rows[0]!["sealed" as never])), KEY.trim());
  });

for (const done of [false, true])
  test(`the database is silent before the App's code is spent, ${done ? "and took the place all the same" : "and nothing was done"}: GitHub is not asked, and looked at again it goes on from there`, async () => {
    const { b, back } = await begun();
    const db = silentPool(made.pool as never, { at: ASKS, done });
    over(db);
    for (let n = 0; n < 2; n++) {
      const got = await b.call("GET", back);
      assert.deepEqual([got.status, words(got.text), got.location, askedGitHub()], [503, NOTHING_LOST, null, 0]);
    }
    db.back();
    assert.deepEqual([(await b.call("GET", back)).location, askedGitHub(), await isKept()], ["/setup.html", 1, true]);
  });

test("a short silence at any question on the way ends as made, and no one is told of it", async (t) => {
  for (const at of [/^select "name", "value" from "lines_settings"/, ASKS, KEEPS]) {
    await made.db.query(`delete from "lines_app"`);
    sent = [];
    const { b, back } = await begun();
    const db = silentPool(made.pool as never, { at, done: true, times: 1 });
    over(db);
    const got = await inMadeUpTime(t, () => b.call("GET", back));
    assert.deepEqual([got.location, db.lost, askedGitHub(), await isKept()], ["/setup.html", 1, 1, true], String(at));
  }
});

test("looked at again once the keys are kept, it ends on the setup page as made, whether or not this browser heard the first answer", async () => {
  const { b, back } = await begun();
  // The answer never came to the browser, so its cookie stands.
  await route("GET", SETUP_ROUTES.made).handler(b.ask(back));
  assert.equal(await isKept(), true);
  assert.deepEqual([(await b.call("GET", back)).location, askedGitHub()], ["/setup.html", 1]);
  // It came now, and took the cookie away.
  assert.ok(![...b.jar.keys()].some((k) => k.includes("setup-state")));
  assert.deepEqual([(await b.call("GET", back)).location, askedGitHub()], ["/setup.html", 1]);
  // Two looks at the same moment, by a browser that holds the place already.
  const twice = await begun();
  const db = silentPool(made.pool as never, { at: ASKS, done: true });
  over(db);
  await twice.b.call("GET", twice.back);
  db.back();
  const both = await Promise.all([twice.b.call("GET", twice.back), twice.b.call("GET", twice.back)]);
  assert.deepEqual([both.map((r) => r.status).sort(), askedGitHub()], [[302, 503], 2]);
  own = null;
  // Another App's address is not this one's.
  const other = await begun();
  other.b.jar.delete("__Secure-lines.setup-state");
  assert.equal((await other.b.call("GET", other.back)).location, "/setup.html?trouble=state");
});

test("the keys were asked for by a look whose answer never came, and are not kept: GitHub is not asked twice, and the page says to wait, then where to delete that App", async () => {
  for (const [org, at] of [[undefined, "https://github.com/settings/apps"], ["acme-co", "https://github.com/organizations/acme-co/settings/apps"]] as const) {
    const { b, back } = await begun(org);
    // Another copy of the server took the place, and ended with the keys.
    let here = Date.now();
    over(made.pool as never, () => here);
    const id = createHash("sha256").update(back.split("state=")[1]!).digest("base64url");
    await made.db.query(`insert into "lines_settings" ("name", "value") values ('app-asked', $1) on conflict ("name") do update set "value" = excluded."value"`, [JSON.stringify({ id, by: "another copy", at: here })]);
    const soon = await b.call("GET", back);
    assert.deepEqual([soon.status, words(soon.text)], [503, "Not finished Lines asked for your App's keys already. They may not be kept yet. Reload this page in a minute to see."]);
    here += 61_000;
    const later = await b.call("GET", back);
    assert.deepEqual([later.status, words(later.text), linksOf(later.text), askedGitHub()], [500, NOT_KEPT, [at, "/setup.html"], 0]);
  }
});

test("a database that answers with an error is not called silent: before the code nothing is lost, and after it the page says that the keys are not kept", async () => {
  const refuses = (at: RegExp): Pool => ({ query: async (sql, values) => (at.test(sql) ? Promise.reject(Object.assign(new Error("made up"), { code: "42P01" })) : (made.pool as unknown as Pool).query(sql, values)) });
  const { b, back } = await begun("acme-co");
  // The table the key goes to is not there.
  over(refuses(/"lines_app"/));
  const before = await b.call("GET", back);
  assert.deepEqual([before.status, words(before.text), askedGitHub()], [503, NOTHING_LOST.replace("This Lines could not reach its database.", "Lines could not do that."), 0]);
  over(refuses(KEEPS));
  const after = await b.call("GET", back);
  assert.deepEqual([after.status, words(after.text), linksOf(after.text), askedGitHub()], [500, NOT_KEPT, ["https://github.com/organizations/acme-co/settings/apps/lines-lines-example-k3f9/advanced", "/setup.html"], 1]);
});

/** Another copy of the server: the same code, which knows nothing of what this one has asked for or holds. */
let copies = 0;
const anotherCopy = async () => ((await import(`./hosted-setup.ts?copy=${++copies}`)) as typeof import("./hosted-setup.ts")).setupRoutes;
/** Silent at every question, on a copy that has to read its settings first, and on one that holds them. */
const SILENCES = { "before the settings are read": () => (forgetSettings(), silentPool(made.pool as never, { done: false })), "after them": () => silentPool(made.pool as never, { done: false }) };
const refusesTo = (at: RegExp): Pool => ({ query: async (sql, values) => (at.test(sql) ? Promise.reject(Object.assign(new Error("made up"), { code: "42P01" })) : (made.pool as unknown as Pool).query(sql, values)) });

for (const [org, all] of [[undefined, "https://github.com/settings/apps"], ["acme-co", "https://github.com/organizations/acme-co/settings/apps"]] as const)
  test(`the App's code was spent and its keys may not be kept${org ? ", for an org" : ""}: another copy of the server, while the database is silent, never says that they still wait at GitHub, and no copy asks twice`, async () => {
    for (const [how, first] of [["silent", () => silentPool(made.pool as never, { at: KEEPS, done: false }) as Pool], ["refused", () => refusesTo(KEEPS)]] as const)
      for (const [when, silence] of Object.entries(SILENCES)) {
        await made.db.query(`delete from "lines_app"`);
        await made.db.query(`delete from "lines_settings" where "name" = 'app-asked'`);
        sent = [];
        const about = `${how}, ${when}`;
        let here = Date.now();
        const { b, back } = await begun(org);
        over(first(), () => here);
        assert.equal(words((await b.call("GET", back)).text), how === "silent" ? MAY_BE : NOT_KEPT, about);
        const other = await anotherCopy();
        over(silence() as Pool, () => here, other);
        for (let n = 0; n < 2; n++) {
          const got = await b.call("GET", back);
          assert.deepEqual([got.status, words(got.text), linksOf(got.text), askedGitHub()], [503, MAY_BE, [all, "/setup.html"], 1], about);
        }
        // The database answers again. That copy knows that they were asked for, and asks no more.
        over(made.pool as never, () => here, other);
        assert.match(words((await b.call("GET", back)).text), /^Not finished Lines asked for your App's keys already\. They may not be kept yet\./, about);
        here += 61_000;
        const later = await b.call("GET", back);
        assert.deepEqual([later.status, words(later.text), linksOf(later.text), askedGitHub()], [500, NOT_KEPT, [all, "/setup.html"], 1], about);
        over(silence() as Pool, () => here, other);
        assert.equal(words((await b.call("GET", back)).text), MAY_BE, about);
        // The first copy still has them, and keeps them.
        over(made.pool as never, () => here);
        assert.deepEqual([(await b.call("GET", back)).location, askedGitHub(), await isKept()], ["/setup.html", 1, true], about);
      }
  });

test("a browser that held the place before the code was spent does not spend it again at another copy", async () => {
  const { b, back } = await begun();
  // Its first look took the place, and heard nothing.
  over(silentPool(made.pool as never, { at: ASKS, done: true, times: 9 }) as Pool);
  assert.equal(words((await b.call("GET", back)).text), NOTHING_LOST);
  over(silentPool(made.pool as never, { at: KEEPS, done: false }) as Pool);
  assert.equal(words((await b.call("GET", back)).text), MAY_BE);
  over(made.pool as never, undefined, await anotherCopy());
  assert.match(words((await b.call("GET", back)).text), /^Not finished Lines asked for your App's keys already\./);
  assert.equal(askedGitHub(), 1);
});

test("the answer that said so was lost on the way: the copy that spent the code knows it all the same, silent or not", async () => {
  for (const silence of Object.values(SILENCES)) {
    await made.db.query(`delete from "lines_app"`);
    sent = [];
    const { b, back } = await begun();
    // Kept, and this browser never heard: its cookie is as it was.
    await route("GET", SETUP_ROUTES.made).handler(b.ask(back));
    assert.deepEqual([await isKept(), askedGitHub()], [true, 1]);
    over(silence() as Pool);
    assert.equal(words((await b.call("GET", back)).text), MAY_BE);
    own = null;
    assert.deepEqual([(await b.call("GET", back)).location, askedGitHub()], ["/setup.html", 1]);
  }
});

test("no answer said that the code was spent, and a minute later another copy says that the keys are not kept: from then on no page says that they wait", async () => {
  let here = Date.now();
  const { b, back } = await begun();
  // Spent and not kept, and this browser never heard.
  over(silentPool(made.pool as never, { at: KEEPS, done: false }) as Pool, () => here);
  await route("GET", SETUP_ROUTES.made).handler(b.ask(back));
  const other = await anotherCopy();
  over(made.pool as never, () => here, other);
  assert.match(words((await b.call("GET", back)).text), /^Not finished Lines asked for your App's keys already\./);
  here += 61_000;
  assert.equal(words((await b.call("GET", back)).text), NOT_KEPT);
  for (const silence of Object.values(SILENCES)) {
    over(silence() as Pool, () => here, other);
    assert.equal(words((await b.call("GET", back)).text), MAY_BE);
  }
  // Nor is a database that answers with an error, the settings read, called silent here.
  over(made.pool as never, () => here, other);
  assert.equal(words((await b.call("GET", back)).text), NOT_KEPT);
  over(refusesTo(/"lines_settings"/), () => here, other);
  assert.equal(words((await b.call("GET", back)).text), MAY_BE.replace("This Lines could not reach its database.", "Lines could not do that."));
  assert.equal(askedGitHub(), 1);
});

test("a cookie that someone made up puts nothing but a GitHub address in the page's links, though no one can look at its mark yet", async () => {
  const v = browser();
  for (const org of ["x\"><script>", "../../evil", "a".repeat(60), "https:%2F%2Fevil"]) {
    v.jar.set("__Secure-lines.setup-state", ["abc", "1", org, "sent", "m"].join("."));
    forgetSettings();
    over(silentPool(made.pool as never, { done: false }) as Pool);
    const got = await v.call("GET", `${SETUP_ROUTES.made}?code=good&state=abc`);
    assert.equal(got.status, 503);
    assert.ok(linksOf(got.text).every((l) => ["https://github.com/settings/apps", "/setup.html"].includes(l!)) && !/<script|evil/.test(got.text), org);
  }
  assert.equal(askedGitHub(), 0);
});

test("silent before the settings are read: the way back from GitHub is a page that says so, and every other route says it as before", async () => {
  const { b, back } = await begun();
  // Read again, as after 30 seconds, and no answer comes.
  forgetSettings();
  const db = silentPool(made.pool as never, { done: false });
  over(db);
  const got = await b.call("GET", back);
  assert.deepEqual([got.status, words(got.text), askedGitHub()], [503, NOTHING_LOST, 0]);
  // One this browser did not begin: nothing is said of an App.
  assert.equal(words((await b.call("GET", back.replace(/state=.*/, "state=another"))).text), "Not finished This Lines could not reach its database. Reload this page in a minute.");
  assert.deepEqual((await b.state()).json, { why: "This Lines could not reach its database. Look again before you press again." });
  db.back();
  assert.equal((await b.call("GET", back)).location, "/setup.html");
});

test("the way back holds for the hour GitHub gives, though the setup code's own half hour is over, and never for a cookie made up", async () => {
  const start = Date.now();
  let here = start;
  over(made.pool as never, () => here);
  const { b, back } = await begun();
  // A browser keeps each cookie for its own time, so the code's is gone.
  b.jar.delete("__Secure-lines.setup");
  here = start + 59 * 60_000;
  assert.deepEqual([(await b.call("GET", back)).location, askedGitHub()], ["/setup.html", 1]);
  here = start;
  const late = await begun();
  late.b.jar.delete("__Secure-lines.setup");
  here = start + 61 * 60_000;
  assert.equal((await late.b.call("GET", late.back)).status, 401);
  // Made up, or another's times: no one is let on by it.
  here = start;
  const v = browser();
  for (const c of [`abc.${Math.floor(start / 1000) + 600}...madeup`, "abc", `abc.${Math.floor(start / 1000) + 600}`]) {
    v.jar.set("__Secure-lines.setup-state", c);
    assert.equal((await v.call("GET", `${SETUP_ROUTES.made}?code=good&state=abc`)).status, 401, c);
  }
  const held = [...late.b.jar].find(([k]) => k.includes("setup-state"))![1].split(".");
  v.jar.set("__Secure-lines.setup-state", [held[0], Number(held[1]) + 3600, ...held.slice(2)].join("."));
  assert.equal((await v.call("GET", late.back)).status, 401);
  assert.equal(askedGitHub(), 1);
});
