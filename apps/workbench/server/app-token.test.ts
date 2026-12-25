// Lines' own GitHub App, for one with no GitHub, by Nate's order of Dec 16, C6: the key sealed, its token for the rules repo
// alone, the owner's own press, and "own tokens only". GitHub is a stand-in: nothing leaves this machine.
import assert from "node:assert/strict";
import { createPublicKey, generateKeyPairSync, verify } from "node:crypto";
import { readFileSync } from "node:fs";
import { after, before, beforeEach, mock, test } from "node:test";

import { PGlite } from "@electric-sql/pglite";
import { betterAuth } from "better-auth";
import { getMigrations } from "better-auth/db/migration";

import { APP_KEY, type AppPool, appJwt, appKeyOf, appToken, forgetAppTokens, seal, unseal } from "./app-token.ts";
import { hostedRoutes } from "./hosted.ts";
import { CLIENT_SECRET, madeUpAuth, madeUpGitHub } from "./made-up-auth.mjs";
import { callback, type Env, ROUTES, signIn, signInOptions } from "./sign-in.ts";
import { trouble } from "./trouble.ts";

const ADDRESS = "https://lines.example";
const SECRET = "a made-up Secret 4 the tests, long enough";
const ENV: Env = { BETTER_AUTH_URL: ADDRESS, BETTER_AUTH_SECRET: SECRET, LINES_GITHUB_CLIENT_ID: "Iv23made", LINES_GITHUB_CLIENT_SECRET: CLIENT_SECRET, LINES_ADMINS: "ana:7,bo:8", LINES_RULES_REPO: "ana/lines", LINES_RULES_BRANCH: "main" };
const { privateKey } = generateKeyPairSync("rsa", { modulusLength: 2048 });
const KEY = privateKey.export({ type: "pkcs1", format: "pem" }).toString();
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
const PUBLIC = createPublicKey(privateKey);
/** A PEM's first or last line, made at run time: no file of Lines holds one, so the secrets scan of the public copy stays strict. */
const pemLine = (end: "BEGIN" | "END", kind = "") => `-----${end} ${kind ? `${kind} ` : ""}PRIVATE KEY-----`;

let made: Awaited<ReturnType<typeof madeUpAuth>>;
let gitHub = madeUpGitHub();
const realFetch = globalThis.fetch;
const pool = () => made.pool as unknown as AppPool;
before(async () => {
  made = await madeUpAuth({ betterAuth, getMigrations, PGlite, signInOptions }, ENV);
  const sql = readFileSync(new URL("./tables.sql", import.meta.url), "utf8");
  await made.db.query(/create table if not exists "lines_app"[^;]*;/.exec(sql)![0]);
});
after(async () => {
  globalThis.fetch = realFetch;
  await made.db.close();
});
beforeEach(async () => {
  for (const t of ["lines_session", "lines_account", "lines_user", "lines_rate_limit", "lines_app"]) await made.db.query(`delete from "${t}"`);
  gitHub = madeUpGitHub();
  globalThis.fetch = (...a) => gitHub.fetch(...a);
  forgetAppTokens();
});

/** GitHub's App API, made up: the installation on ana/lines, and the token it makes. What it was asked, and with which JWT. */
const appGitHub = (installed = true) => {
  const asked: { at: string; method: string; jwt: string; body: unknown }[] = [];
  const send = (async (input: string, init: RequestInit = {}) => {
    const jwt = String(new Headers(init.headers).get("authorization")).replace(/^Bearer /, "");
    asked.push({ at: input, method: init.method ?? "GET", jwt, body: init.body ? JSON.parse(String(init.body)) : null });
    if (input === "https://api.github.com/repos/ana/lines/installation") return installed ? Response.json({ id: 5 }) : Response.json({ message: "Not Found" }, { status: 404 });
    if (input === "https://api.github.com/app/installations/5/access_tokens") return Response.json({ token: "ghs_madeUpInstallationToken", expires_at: new Date(Date.now() + 3600_000).toISOString() }, { status: 201 });
    return Response.json({}, { status: 404 });
  }) as typeof fetch;
  return { asked, send };
};
const keep = async (key = KEY, ownTokensOnly = false) => made.db.query(`insert into "lines_app" ("id", "sealed", "kept_at", "own_tokens_only") values ('app', $1, now(), $2)`, [seal(SECRET, key), ownTokensOnly]);

test("the check for a key catches a real PEM header and any line of the key's body, and nothing else", () => {
  const [header, body] = KEY.split("\n");
  assert.equal(holdsKey(`stored: ${header}`, KEY), true);
  assert.equal(holdsKey(`stored: ${body}`, KEY), true);
  assert.equal(holdsKey("v1.Iej4MIIK6Clg", KEY), false);
});

test("the key is sealed: the database alone has nothing of it, and another secret, or a changed seal, opens nothing", () => {
  const sealed = seal(SECRET, KEY);
  assert.equal(holdsKey(sealed, KEY), false);
  assert.equal(unseal(SECRET, sealed), KEY);
  assert.equal(unseal("another made-up secret, also long enough", sealed), null);
  const parts = sealed.split(".");
  // Always another first letter: a seal that already began with A would be left as it was, about 1 run in 64.
  parts[3] = `${parts[3]!.startsWith("A") ? "B" : "A"}${parts[3]!.slice(1)}`;
  assert.equal(unseal(SECRET, parts.join(".")), null);
  assert.notEqual(seal(SECRET, KEY), sealed);
});

test("only a GitHub App's own kind of key is taken: RSA, in PEM", () => {
  assert.equal(appKeyOf(`\n${KEY}\n`), KEY.trim());
  assert.equal(appKeyOf(privateKey.export({ type: "pkcs8", format: "pem" }).toString())?.startsWith(pemLine("BEGIN")), true);
  const ec = generateKeyPairSync("ec", { namedCurve: "P-256" }).privateKey.export({ type: "pkcs8", format: "pem" }).toString();
  for (const bad of [ec, "not a key", `${pemLine("BEGIN", "RSA")}\nnope\n${pemLine("END", "RSA")}`, 42, null]) assert.equal(appKeyOf(bad), null);
});

test("the App's JWT is RS256, from its Client ID, for under 10 minutes, and its key signs it", () => {
  const jwt = appJwt("Iv23made", KEY, 1_800_000_000_000);
  const [head, body, mark] = jwt.split(".");
  assert.deepEqual(JSON.parse(Buffer.from(head!, "base64url").toString()), { alg: "RS256", typ: "JWT" });
  const claims = JSON.parse(Buffer.from(body!, "base64url").toString()) as { iat: number; exp: number; iss: string };
  assert.deepEqual([claims.iss, claims.exp - claims.iat, claims.iat], ["Iv23made", 600, 1_800_000_000 - 60]);
  assert.ok(verify("sha256", Buffer.from(`${head}.${body}`), PUBLIC, Buffer.from(mark!, "base64url")));
});

test("the token is made for the rules repo alone, and kept until near its end", async () => {
  await keep();
  const g = appGitHub();
  const repo = { owner: "ana", repo: "lines" };
  assert.equal(await appToken(ENV, pool, repo, { send: g.send }), "ghs_madeUpInstallationToken");
  assert.deepEqual(g.asked.map((a) => `${a.method} ${a.at}`), ["GET https://api.github.com/repos/ana/lines/installation", "POST https://api.github.com/app/installations/5/access_tokens"]);
  assert.deepEqual(g.asked[1]!.body, { repositories: ["lines"] });
  const [head, body, mark] = g.asked[0]!.jwt.split(".");
  assert.ok(verify("sha256", Buffer.from(`${head}.${body}`), PUBLIC, Buffer.from(mark!, "base64url")));
  // Asked again, it is the one made, and GitHub is not asked again.
  assert.equal(await appToken(ENV, pool, repo, { send: g.send }), "ghs_madeUpInstallationToken");
  assert.equal(g.asked.length, 2);
});

test("no token: no key kept, own tokens only, the App not installed there, or a short secret", async () => {
  const repo = { owner: "ana", repo: "lines" };
  assert.equal(await appToken(ENV, pool, repo, { send: appGitHub().send }), null);
  await keep(KEY, true);
  assert.equal(await appToken(ENV, pool, repo, { send: appGitHub().send }), null);
  await made.db.query(`update "lines_app" set "own_tokens_only" = false`);
  assert.equal(await appToken(ENV, pool, repo, { send: appGitHub(false).send }), null);
  assert.equal(await appToken({ ...ENV, BETTER_AUTH_SECRET: "short" }, pool, repo, { send: appGitHub().send }), null);
  assert.equal(await appToken({ ...ENV, BETTER_AUTH_SECRET: "another made-up secret, also long enough" }, pool, repo, { send: appGitHub().send }), null);
});

// The owner's own press. People's own setup: a person signed in by GitHub, the owner is ana.
const outside = { env: ENV, auth: () => made.auth, owner: "ana" };
const routes = hostedRoutes({} as never, { ...outside, pool: () => made.pool as never });
const signedIn = async (login: string, id: number) => {
  const jar = new Map<string, string>();
  const ask = (path: string, init: RequestInit & { headers?: Record<string, string> } = {}) => new Request(ADDRESS + path, { ...init, headers: { cookie: [...jar].map(([k, v]) => `${k}=${v}`).join("; "), "x-forwarded-for": `203.0.113.${id}`, ...init.headers } });
  const take = (r: Response) => {
    for (const c of r.headers.getSetCookie()) jar.set(c.slice(0, c.indexOf("=")), c.slice(c.indexOf("=") + 1).split(";")[0] ?? "");
    return r;
  };
  Object.assign(gitHub.says, { login, id, name: login, email: `${login}@example.com` });
  const to = new URL(take(await signIn(ask(ROUTES.in), outside)).headers.get("location")!);
  gitHub.challenge = to.searchParams.get("code_challenge")!;
  take(await callback(ask(`${ROUTES.back}?code=good&state=${to.searchParams.get("state")}`), outside));
  return async (method: "GET" | "POST", body?: unknown) => {
    const r = await routes.find((x) => x.method === method && x.path === APP_KEY)!.handler(ask(APP_KEY, { method, ...(method === "POST" ? { headers: { origin: ADDRESS }, body: JSON.stringify(body) } : {}) }));
    return { status: r.status, text: await r.text() };
  };
};

test("the owner keeps the key by a press; nothing ever gives it back, not even to them; another key is refused", async () => {
  const call = await signedIn("ana", 7);
  assert.deepEqual(JSON.parse((await call("GET")).text), { kept: false, keptAt: null, ownTokensOnly: false });
  const bad = await call("POST", { do: "keep", key: "not a key" });
  assert.equal(bad.status, 400);
  assert.match(bad.text, /Generate a private key/);
  const kept = await call("POST", { do: "keep", key: KEY });
  assert.equal(kept.status, 200);
  const look = (await call("GET")).text;
  assert.equal(JSON.parse(look).kept, true);
  for (const said of [kept.text, look]) {
    assert.equal(holdsKey(said, KEY), false);
    assert.doesNotMatch(said, /sealed|v1\./);
  }
  const [row] = (await made.db.query(`select "sealed" from "lines_app"`)).rows as { sealed: string }[];
  assert.equal(unseal(SECRET, row!.sealed), KEY.trim());
  assert.deepEqual(JSON.parse((await call("POST", { do: "own-tokens-only", on: true })).text).ownTokensOnly, true);
  assert.equal(JSON.parse((await call("GET")).text).kept, true);
});

test("only the owner: an admin, and a visitor, can neither look nor keep", async () => {
  const bo = await signedIn("bo", 8);
  assert.deepEqual([(await bo("GET")).status, (await bo("POST", { do: "keep", key: KEY })).status], [403, 403]);
  const r = await routes.find((x) => x.method === "POST" && x.path === APP_KEY)!.handler(new Request(ADDRESS + APP_KEY, { method: "POST", headers: { origin: ADDRESS }, body: JSON.stringify({ do: "keep", key: KEY }) }));
  assert.equal(r.status, 401);
  assert.equal((await made.db.query(`select * from "lines_app"`)).rows.length, 0);
});

test("GitHub that gives no answer is no word on the owner's key: a person is told so, and the Brief hears that there is none, as before", async () => {
  const { installationToken } = await import("./app-token.ts");
  const repo = { owner: "ana", repo: "lines" };
  await keep();
  const step = { route: "GET /x", doing: "token", next: "Read again in a minute." };
  const silent = () => Promise.reject(new TypeError("fetch failed: ghs_madeUp", { cause: Object.assign(new Error("ghs_madeUp"), { code: "ECONNRESET" }) }));
  const broken = async () => Response.json({ message: "ghs_madeUp" }, { status: 502 });
  // The first call answers, and the second does not.
  const second = (async (input: string, init: RequestInit) => (init.method === "POST" ? silent() : appGitHub().send(input, init))) as typeof fetch;
  for (const [send, why] of [[silent, "GitHub did not answer."], [broken, "Lines asked GitHub, and could not use what came back."], [second, "GitHub did not answer."]] as [typeof fetch, string][]) {
    const e = await appToken(ENV, pool, repo, { send }).then(() => assert.fail("it gave one"), (x: unknown) => x);
    const logged = mock.method(console, "error", () => {});
    const got = trouble(e, step);
    logged.mock.restore();
    assert.deepEqual([got.status, await got.json(), logged.mock.callCount()], [502, { why: `${why} Read again in a minute.` }, 1]);
    assert.ok(!String(logged.mock.calls[0]!.arguments).includes("ghs_"));
    await assert.rejects(installationToken(ENV, pool, repo, { send }), /^Error: Lines' GitHub App has no token for ana\/lines/);
  }
  assert.equal(await appToken(ENV, pool, repo, { send: appGitHub().send }), "ghs_madeUpInstallationToken", "the next press has it");
});

test("the Brief's own token: own tokens only does not hold it, and with none it says why", async () => {
  const { installationToken } = await import("./app-token.ts");
  const repo = { owner: "ana", repo: "lines" };
  await assert.rejects(installationToken(ENV, pool, repo, { send: appGitHub().send }), /no token for ana\/lines/);
  await keep(KEY, true);
  assert.equal(await appToken(ENV, pool, repo, { send: appGitHub().send }), null);
  assert.equal(await installationToken(ENV, pool, repo, { send: appGitHub().send }), "ghs_madeUpInstallationToken");
});
