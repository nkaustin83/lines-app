// The server when its database gives no answer: it says so, by a 503, and never that a person is signed out or that nothing is set up here.
// And only then: with the database up, a person whose cookie is damaged reads as signed out and may sign in again, and a database that
// answers with an error has answered. Better Auth is the real one, over a real Postgres in memory that these checks can stop. GitHub is
// made up, and nothing here leaves this machine.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { after, before, beforeEach, test } from "node:test";

import { PGlite } from "@electric-sql/pglite";
import { betterAuth } from "better-auth";
import { getMigrations } from "better-auth/db/migration";

import { agentAuthRoutes } from "./agent-sign-in.ts";
import { theirToken } from "./hosted.ts";
import { CLIENT_SECRET, madeUpAuth, madeUpGitHub, poolOver, TOKEN } from "./made-up-auth.mjs";
import { CHECK_MS, NO_ANSWER, PRESS_MS } from "./no-answer.ts";
import { forgetSettings, loadSettings, type SettingsPool, settingsEnv, withSettings } from "./settings.ts";
import { SETUP_ROUTES, setupRoutes } from "./setup/hosted-setup.ts";
import { account, admin, type Auth, callback, CODE_WORDS, enterCode, type Env, member, type Outside, owner, refused, ROUTES, sendCode, session, signIn, signInOptions, signOut, who } from "./sign-in.ts";
import { stepOf, thrown, trouble } from "./trouble.ts";
import { clock } from "../test/made-up-time.ts";

const ADDRESS = "https://lines.example";
const SECRET = "a made-up Secret 4 the tests, long enough";
/** What a database's own error may hold, and no answer may. */
const HOST = "db.made-up.example";
const ENV: Env = { BETTER_AUTH_URL: ADDRESS, BETTER_AUTH_SECRET: SECRET, LINES_GITHUB_CLIENT_ID: "Iv23made", LINES_GITHUB_CLIENT_SECRET: CLIENT_SECRET, LINES_ADMINS: "ana:7" };
const NAME = "__Secure-lines.session_token";

type Fails = (asked: number) => Error | null;
let made: Awaited<ReturnType<typeof madeUpAuth>>;
let auth: Auth;
let gitHub = madeUpGitHub();
let fails: Fails = () => null;
let asked = 0;
const realFetch = globalThis.fetch;
/** The database as Better Auth and the settings reach it: each question may be stopped, as `fails` says, by its number. */
const pool = {
  query: async (sql: string, values?: unknown[]) => {
    const e = fails(++asked);
    if (e) throw e;
    return (poolOver(made.db) as { query(s: string, v?: unknown[]): Promise<{ rows: Record<string, unknown>[] }> }).query(sql, values);
  },
  connect: async () => ({ query: pool.query, release() {} }),
  end: async () => {},
};
before(async () => {
  made = await madeUpAuth({ betterAuth, getMigrations, PGlite, signInOptions }, ENV);
  await (made.db as unknown as PGlite).exec(readFileSync(new URL("./tables.sql", import.meta.url), "utf8"));
  auth = betterAuth({ ...signInOptions(ENV, pool as never), logger: { disabled: true } } as never) as unknown as Auth;
});
after(async () => {
  globalThis.fetch = realFetch;
  await made.db.close();
});
beforeEach(async () => {
  [fails, asked] = [() => null, 0];
  forgetSettings();
  for (const t of ["lines_session", "lines_account", "lines_user", "lines_verification", "lines_rate_limit", "lines_settings"]) await made.db.query(`delete from "${t}"`);
  gitHub = madeUpGitHub();
  globalThis.fetch = (...a) => gitHub.fetch(...a);
});

const outside: Outside = { env: ENV, auth: () => auth };
const ask = (path: string, cookie = "", init: RequestInit = {}) => new Request(ADDRESS + path, { ...init, headers: { "x-forwarded-for": "203.0.113.9", ...(cookie ? { cookie } : {}), ...(init.method === "POST" ? { origin: ADDRESS, "content-type": "application/json" } : {}) } });
/** Signs in, and gives the cookie a browser would then send. */
const cookieOf = async (): Promise<string> => {
  const jar = (r: Response) => r.headers.getSetCookie().map((c) => c.split(";")[0]!).join("; ");
  const begun = await signIn(ask(ROUTES.in), outside);
  const to = new URL(begun.headers.get("location")!);
  gitHub.challenge = to.searchParams.get("code_challenge")!;
  const came = await callback(ask(`${ROUTES.back}?code=good&state=${to.searchParams.get("state")}`, jar(begun)), outside);
  const cookie = came.headers.getSetCookie().map((c) => c.split(";")[0]!).find((c) => c.startsWith(`${NAME}=`));
  assert.ok(cookie, "signed in");
  return cookie;
};
const whoSays = async (cookie: string, at: Outside = outside) => {
  const r = await who(ask(ROUTES.who, cookie), at);
  return { status: r.status, body: (await r.json()) as Record<string, unknown>, cache: r.headers.get("cache-control") };
};
const GUARDS = { member, admin, owner };
/** What each guard answers, and that nothing ran behind it. */
const guarded = async (cookie: string, at: Outside = outside) => {
  let ran = 0;
  const all = await Promise.all(Object.values(GUARDS).map((g) => g(() => ((ran += 1), Response.json({})), at)(ask("/x", cookie))));
  return { ran, said: await Promise.all(all.map(async (r) => [r.status, ((await r.json()) as { why?: string }).why, r.headers.get("cache-control")])) };
};

test("with the database up, a damaged cookie is no one signed in, with the ways in shown, so they may sign in again", async () => {
  const good = await cookieOf();
  assert.equal((await whoSays(good)).body["handle"], "ana");
  const [token = "", signed = ""] = decodeURIComponent(good.slice(NAME.length + 1)).split(".");
  const cookie = (v: string) => `${NAME}=${encodeURIComponent(v)}`;
  const other = betterAuth({ ...signInOptions({ ...ENV, BETTER_AUTH_SECRET: "another made-up Secret, also long enough" }, pool as never), logger: { disabled: true } } as never) as unknown as Auth;
  const [mine, theirs] = [outside.auth, () => other];
  const damaged: [string, string, Outside?][] = [
    ["made up", cookie("made-up.made-up")],
    ["made up, with nothing to sign it", `${NAME}=x`],
    ["not even text a cookie holds", `${NAME}=%E0%A4%A`],
    ["cut short", good.slice(0, -12)],
    ["cut to its first half", cookie(token)],
    ["with one letter of its token changed", cookie(`${token.slice(0, -1)}${token.endsWith("a") ? "b" : "a"}.${signed}`)],
    ["signed under another secret", good, { env: ENV, auth: theirs }],
    ["very long", cookie(`${"a".repeat(60_000)}.${signed}`)],
    ["empty", `${NAME}=`],
  ];
  for (const [what, c, at = { env: ENV, auth: mine }] of damaged) {
    const got = await whoSays(c, at);
    assert.deepEqual([got.status, got.body], [200, { setUp: true, ways: { github: true, google: false, email: false }, handle: null }], what);
    assert.deepEqual(await guarded(c, at), { ran: 0, said: Object.keys(GUARDS).map(() => [401, "Sign in first.", "no-store"]) }, what);
  }
  // Theirs, whole, once its session has ended.
  await made.db.query(`delete from "lines_session"`);
  assert.deepEqual([(await whoSays(good)).status, (await whoSays(good)).body["handle"]], [200, null]);
});

const withCode = (code: string, more = {}) => Object.assign(new Error(`made up ${code}: ${HOST} with ${SECRET}`), { code, ...more });
/** Each way a real one gives no answer, as Postgres' driver throws it. */
const NONE: Record<string, Error> = {
  "refused": withCode("ECONNREFUSED"),
  "refused at each of its addresses": Object.assign(new AggregateError([withCode("ECONNREFUSED")], ""), { code: "ECONNREFUSED" }),
  "no such address": withCode("ENOTFOUND"),
  "cut off": withCode("ECONNRESET"),
  "10 seconds to connect": new Error("timeout exceeded when trying to connect"),
  "ended in the middle": new Error("Connection terminated unexpectedly"),
  "too slow to connect": new Error("Connection terminated due to connection timeout"),
  "starting up": withCode("57P03", { severity: "FATAL" }),
  "shutting down": withCode("57P01", { severity: "FATAL" }),
  "full": withCode("53300", { severity: "FATAL" }),
  // A hosted Postgres has a front door of its own, which speaks for a database that it could not start or reach: neon.com/docs/connect/connection-errors.
  "its front door could not reach it": new Error(`ERROR: Couldn't connect to compute node ${HOST} with ${SECRET}`),
  "its front door could not start it": new Error(`${HOST} with ${SECRET}: You have exceeded the limit of concurrently active endpoints. Made up.`),
  "its front door could not start it, in its other words": new Error(`${HOST} with ${SECRET}: ACTIVE ENDPOINTS LIMIT EXCEEDED`),
  "its front door is full": withCode("made up", { message: `made up: no more connections allowed (max_client_conn), ${HOST} with ${SECRET}` }),
  "its front door let it wait too long": withCode("08P01", { severity: "FATAL", message: `query_wait_timeout ${HOST} with ${SECRET}` }),
  "a fault of its own": withCode("XX000", { severity: "ERROR" }),
};
const SAID = { why: CODE_WORDS.noDatabase };

test("a database that gives no answer is said, by a 503 that holds none of its words, and no one is told that they are signed out", async () => {
  const cookie = await cookieOf();
  for (const [what, e] of Object.entries(NONE)) {
    // From the first question, and from the second: the session is read, and then the ways in.
    for (const from of [1, 2]) {
      [asked, fails] = [0, (n) => (n >= from ? e : null)];
      const got = await whoSays(cookie);
      assert.deepEqual([got.status, got.body, got.cache], [503, SAID, "no-store"], `${what}, from question ${from}`);
      for (const here of [account, session]) assert.equal((asked = 0, await here(ask("/", cookie), outside)), NO_ANSWER, what);
    }
    asked = 0;
    fails = () => e;
    assert.deepEqual(await guarded(cookie), { ran: 0, said: Object.keys(GUARDS).map(() => [503, CODE_WORDS.noDatabase, "no-store"]) }, what);
  }
  // An application that connects is told so too, where it was sent to sign in, or refused.
  const [authorize, consent] = ["/oauth2/authorize", "/oauth2/consent"].map((end) => agentAuthRoutes(outside, () => pool as never).find((r) => r.path.endsWith(end))!);
  fails = () => NONE["refused"]!;
  for (const [route, method] of [[authorize, "GET"], [consent, "POST"]] as const) {
    const r = await route!.handler(ask(`${route!.path}?client_id=x`, cookie, method === "POST" ? { method, body: JSON.stringify({ accept: true, oauth_query: "client_id=x" }) } : {}));
    const words = await r.text();
    assert.deepEqual([r.status, r.headers.get("cache-control"), words.includes("could not reach its database, so nothing was allowed"), words.includes(HOST)], [503, "no-store", true, false], route!.path);
  }
  // The same page, once it is back.
  fails = () => null;
  assert.equal((await whoSays(cookie)).body["handle"], "ana");
});

test("one who sends no cookie is signed out, and is told so with the database out: there is nothing to ask it", async () => {
  fails = () => NONE["refused"]!;
  const got = await whoSays("");
  assert.deepEqual([got.status, got.body, asked], [200, { setUp: true, ways: { github: true, google: false, email: false }, handle: null }, 0]);
  assert.deepEqual((await guarded("")).said.map(([status]) => status), [401, 401, 401]);
});

test("a database that answers with an error has answered, and anything else that goes wrong is not the database: each is no one signed in, as before", async () => {
  const cookie = await cookieOf();
  for (const e of [withCode("42P01", { severity: "ERROR" }), withCode("42703", { severity: "ERROR" }), withCode("22P02", { severity: "ERROR" }), new TypeError("made up"), new Error(`made up, of ${HOST}`)]) {
    fails = () => e;
    const got = await whoSays(cookie);
    assert.deepEqual([got.status, got.body["handle"], got.body["setUp"]], [200, null, true], e.message);
    assert.deepEqual((await guarded(cookie)).said.map(([status]) => status), [401, 401, 401], e.message);
  }
  fails = () => null;
  for (const e of [new TypeError("made up"), "made up", null, undefined]) {
    const odd: Outside = { env: ENV, auth: () => ({ ...auth, api: { ...auth.api, getSession: () => Promise.reject(e) } }) as unknown as Auth };
    assert.deepEqual([(await whoSays(cookie, odd)).status, (await whoSays(cookie, odd)).body["handle"]], [200, null]);
  }
  assert.equal((await whoSays(cookie)).body["handle"], "ana");
});

// A copy of the server keeps what it read of the settings. One that starts with the database out has read nothing, so it does not know
// whether sign-in is set up, nor by which ways.
const KEPT: Env = { BETTER_AUTH_URL: ADDRESS };
const cold = () => {
  const env = settingsEnv(KEPT);
  const at: Outside = { env, auth: () => { const o = signInOptions(env, pool as never); return o ? (betterAuth({ ...o, logger: { disabled: true } } as never) as unknown as Auth) : null; }, pool: () => pool as never };
  const post = (path: string, body: object) => ask(path, "", { method: "POST", body: JSON.stringify(body) });
  const through = (handler: (r: Request) => Promise<Response>) => withSettings({ handler }, () => pool as unknown as SettingsPool, KEPT).handler;
  return {
    who: () => through((r) => who(r, at))(ask(ROUTES.who)),
    in: () => through((r) => signIn(r, at))(ask(ROUTES.in)),
    back: () => through((r) => callback(r, at))(ask(`${ROUTES.back}?code=good&state=x`)),
    code: () => through((r) => sendCode(r, at))(post(ROUTES.code, { email: "ana@example.com" })),
    enter: () => through((r) => enterCode(r, at))(post(ROUTES.enter, { email: "ana@example.com", code: "123456" })),
    out: () => through((r) => signOut(r, at))(post(ROUTES.out, {})),
    read: () => through(member(() => Response.json({}), at))(ask("/x")),
    /** The sign-in server for applications, each of its addresses. */
    ...Object.fromEntries(agentAuthRoutes(at, () => pool as never).map((r) => [`${r.method} ${r.path}`, () => through(r.handler)(r.method === "GET" ? ask(r.path) : post(r.path, {}))])),
  } as Record<"who" | "in" | "back" | "code" | "enter" | "out" | "read", () => Promise<Response>>;
};

test("a copy that never could read its settings says so at who, at each sign-in address, and behind a guard; and the first good read ends it", async () => {
  const all = cold();
  for (const e of Object.values(NONE)) {
    fails = () => e;
    for (const [name, go] of Object.entries(all)) {
      const r = await go();
      const words = await r.text();
      assert.equal(r.status, 503, `${name}, ${e.message}: ${words}`);
      assert.equal(r.headers.get("cache-control"), "no-store", name);
      const says = name === "out" ? "You may still be signed in. Try again." : name.includes("/") ? "This Lines could not reach its database, so nothing was allowed." : CODE_WORDS.noDatabase;
      assert.ok(words.includes(says), `${name}: ${words}`);
      for (const s of [HOST, SECRET, CLIENT_SECRET, TOKEN, "made up"]) assert.ok(!words.includes(s), `${name} said ${s}`);
    }
  }
  // Back, in the same copy: nothing is set up here yet, and it says that, as it always did.
  fails = () => null;
  assert.deepEqual([(await all.who()).status, await (await all.who()).json()], [200, { setUp: false, ways: { github: false, google: false, email: false }, handle: null }]);
  assert.deepEqual([(await all.in()).status, (await all.back()).status, (await all.code()).status, (await all.enter()).status, (await all.out()).status, (await all.read()).status], [404, 404, 404, 404, 204, 401]);
  // Out again: what was read is kept, so nothing is claimed that is not known.
  fails = () => NONE["refused"]!;
  assert.equal((await all.who()).status, 200);
});

test("a database that is not there at all, and one whose tables are not made yet, are not one that gives no answer", async () => {
  const all = cold();
  fails = () => withCode("42P01", { severity: "ERROR" });
  assert.deepEqual([(await all.who()).status, (await all.in()).status, (await all.read()).status], [200, 404, 401]);
  forgetSettings();
  const none = withSettings({ handler: (r: Request) => who(r, { env: settingsEnv(KEPT), auth: () => { throw new Error("DATABASE_URL is not set"); } }) }, () => { throw new Error("DATABASE_URL is not set, so there is nowhere to keep a Brief."); }, KEPT);
  assert.equal((await none.handler(ask(ROUTES.who))).status, 200);
});

test("a route that asks nothing of who is here answers as it did, with the database out, on a copy that never read its settings", async () => {
  fails = () => NONE["refused"]!;
  const open = withSettings({ handler: async (_: Request) => Response.json({ rules: 5 }) }, () => pool as unknown as SettingsPool, KEPT).handler;
  assert.deepEqual([(await open(ask("/"))).status, await (await open(ask("/"))).json()], [200, { rules: 5 }]);
  const ended = withSettings({ handler: async (_: Request) => refused() }, () => pool as unknown as SettingsPool, KEPT).handler;
  assert.equal((await ended(ask(ROUTES.refused))).status, 400);
});

test("settings read before are kept while the database is out, and a sign-in begun then does not finish, as before", async () => {
  await loadSettings(pool as unknown as SettingsPool, ENV);
  fails = () => NONE["10 seconds to connect"]!;
  const go = (h: (r: Request) => Promise<Response>, r: Request) => withSettings({ handler: h }, () => pool as unknown as SettingsPool, ENV).handler(r);
  assert.equal((await go((r) => who(r, outside), ask(ROUTES.who))).status, 200);
  for (const r of [await go((r) => signIn(r, outside), ask(ROUTES.in)), await go((r) => callback(r, outside), ask(`${ROUTES.back}?code=good&state=x`))]) {
    const words = await r.text();
    assert.deepEqual([r.status, r.headers.get("cache-control")], [502, "no-store"]);
    for (const s of [HOST, SECRET, CLIENT_SECRET, TOKEN]) assert.ok(!words.includes(s));
  }
});

/** The same database, where each question that `is` stopped has no answer for as long as its own limit, 10 seconds. */
const slowPool = (is: (sql: string) => boolean) => {
  const query = async (sql: string, values?: unknown[]) => (is(sql) ? new Promise<never>((_, no) => setTimeout(() => no(new Error("Query read timeout")), 10_000)) : pool.query(sql, values));
  return { query, connect: async () => ({ query, release() {} }), end: async () => {} };
};
/** Whether it has ended, and with what. */
const watched = <T>(work: Promise<T>) => {
  const w = { got: undefined as T | undefined, ended: false };
  void work.then((got) => Object.assign(w, { got, ended: true }));
  return w;
};

test("who is asking has one limit over all of it: with the settings silent and then the sign-in, a person is told in 15 seconds that Lines could not say, and never that they are signed out", async (t) => {
  const cookie = await cookieOf();
  await loadSettings(pool as unknown as SettingsPool, ENV);
  const pass = clock(t);
  let silent = true;
  const slow = slowPool(() => silent);
  const at: Outside = { env: ENV, auth: () => slowAuth };
  const slowAuth = betterAuth({ ...signInOptions(ENV, slow as never), logger: { disabled: true } } as never) as unknown as Auth;
  // The settings were read 30 seconds ago, so each request reads them again first.
  await pass(31_000);
  const through = (h: (r: Request) => Promise<Response>, given: string) => watched(withSettings({ handler: h }, () => slow as unknown as SettingsPool, ENV).handler(ask(ROUTES.who, given)));
  const all = { who: through((r) => who(r, at), cookie), read: through(member(() => Response.json({}), at), cookie), "one with no cookie": through((r) => who(r, at), "") };
  await pass(9_500);
  assert.deepEqual(Object.values(all).map((w) => w.ended), [false, false, false]);
  await pass(1_000);
  assert.equal(all["one with no cookie"].got?.status, 200, "there is nothing to ask of them, so they see how to sign in");
  await pass(CHECK_MS - 10_500 - 500);
  assert.deepEqual([all.who.ended, all.read.ended], [false, false]);
  await pass(500);
  for (const w of [all.who, all.read]) assert.deepEqual([w.got?.status, await w.got?.json()], [503, { why: CODE_WORDS.noDatabase }]);
  // It answers again, and they are who they were.
  silent = false;
  await pass(30_000);
  const back = through((r) => who(r, at), cookie);
  await pass(500);
  assert.deepEqual([back.got?.status, ((await back.got?.json()) as { handle: string }).handle], [200, "ana"]);
});

/** The same database, where the questions are answered this late, one after another, and from then on not at all. */
const lateThenSilent = (...late: number[]) => {
  const query = async (sql: string, values?: unknown[]) => {
    const ms = late.shift();
    if (ms === undefined) return new Promise<never>((_, no) => setTimeout(() => no(new Error("Query read timeout")), 10_000));
    if (ms) await new Promise((r) => setTimeout(r, ms));
    return pool.query(sql, values);
  };
  return { query, connect: async () => ({ query, release() {} }), end: async () => {} };
};

test("a press that needs a person's own GitHub token is answered in 20 seconds in all, by what was silent, and never that their sign-in has ended", async (t) => {
  t.mock.method(console, "error", () => {});
  const cookie = await cookieOf();
  const pass = clock(t);
  const press = (slow: ReturnType<typeof slowPool>) => {
    const own = betterAuth({ ...signInOptions(ENV, slow as never), logger: { disabled: true } } as never) as unknown as Auth;
    return watched(admin(async (r, a) => {
      const step = stepOf(r, "Next.");
      try {
        return Response.json({ why: (await theirToken(a, step)) ? null : "ended" });
      } catch (e) {
        return trouble(e, step);
      }
    }, { env: ENV, auth: () => own })(ask("/x", cookie)));
  };
  const DATABASE = [503, "This Lines could not reach its database. Next."];
  // Who is asking takes three questions, and their token six.
  const all: [string, ReturnType<typeof press>, number][] = [
    ["silent from the token on", press(lateThenSilent(0, 0, 0)), 10_000],
    ["late once, and silent from the token on", press(lateThenSilent(9_500, 0, 0)), 19_500],
    ["late twice, and silent from the token on", press(lateThenSilent(7_000, 7_000, 0)), PRESS_MS],
    ["never silent, and late each time", press(lateThenSilent(0, 0, 0, 5_000, 5_000, 5_000, 5_000, 5_000, 5_000)), PRESS_MS],
  ];
  let gone = 0;
  for (const at of [...new Set(all.map(([, , ends]) => ends))].sort((a, b) => a - b)) {
    await pass(at - 500 - gone);
    assert.deepEqual(all.filter(([, w, ends]) => ends >= at && w.ended).map(([what]) => what), [], `none has ended ${at / 1000 - 0.5} seconds in`);
    await pass(500);
    gone = at;
    for (const [what, w] of all.filter(([, , ends]) => ends === at)) assert.deepEqual([w.got?.status, ((await w.got?.json()) as { why: string } | undefined)?.why], DATABASE, what);
  }

  // The database answers, and GitHub, asked for a new token, never does.
  await pass(60_000);
  await made.db.query(`update "lines_account" set "accessTokenExpiresAt" = $1`, [new Date(Date.now() - 60_000)]);
  globalThis.fetch = () => new Promise(() => {});
  const waits = press(slowPool(() => false));
  await pass(PRESS_MS - 500);
  assert.equal(waits.ended, false);
  await pass(1_000);
  assert.deepEqual([waits.got?.status, await waits.got?.json()], [502, { why: "GitHub did not answer. Next." }]);

  // Where a route asked GitHub for something first, and that took the time, its next token still has its own 5 seconds.
  const [r, slow] = [ask("/x", cookie), lateThenSilent(0, 0, 0, 500, 500, 500, 500, 500, 500)];
  const own = betterAuth({ ...signInOptions(ENV, slow as never), logger: { disabled: true } } as never) as unknown as Auth;
  await made.db.query(`update "lines_account" set "accessTokenExpiresAt" = $1`, [new Date(Date.now() + 3_600_000)]);
  const later = watched(admin(async (_, a) => {
    await new Promise((done) => setTimeout(done, 30_000));
    return Response.json({ has: Boolean(await a.token()) });
  }, { env: ENV, auth: () => own })(r));
  await pass(30_000);
  await pass(4_500);
  assert.deepEqual([later.got?.status, await later.got?.json()], [200, { has: true }]);
});

test("a request that asks for the person's token twice asks once: a slow database is waited for once, and the second is told what the first was", async (t) => {
  t.mock.method(console, "error", () => {});
  const cookie = await cookieOf();
  const pass = clock(t);
  const twice = (slow: ReturnType<typeof lateThenSilent>) => {
    const own = betterAuth({ ...signInOptions(ENV, slow as never), logger: { disabled: true } } as never) as unknown as Auth;
    return watched(admin(async (_, a) => {
      const each = [];
      for (let i = 0; i < 2; i++) each.push(await a.token().then((token) => token === TOKEN, (e: unknown) => (thrown(e) as { code?: unknown }).code));
      return Response.json(each);
    }, { env: ENV, auth: () => own })(ask("/x", cookie)));
  };
  // Who is asking takes three questions and their token six, at 2 seconds each. It has 20 seconds, and at 2.5 seconds each it is late.
  const [slow, slower] = [twice(lateThenSilent(...Array(9).fill(2_000))), twice(lateThenSilent(...Array(18).fill(2_500)))];
  await pass(18_500);
  assert.deepEqual([slow.got?.status, await slow.got?.json(), slower.ended], [200, [true, true], false]);
  await pass(2_000);
  assert.deepEqual([slower.got?.status, await slower.got?.json()], [200, ["ETIMEDOUT", "ETIMEDOUT"]]);
});

test("signing out has 20 seconds in all, and says then what is so at any time: they may still be signed in", async (t) => {
  const cookie = await cookieOf();
  const pass = clock(t);
  const out = (slow: ReturnType<typeof lateThenSilent>) => {
    const own = betterAuth({ ...signInOptions(ENV, slow as never), logger: { disabled: true } } as never) as unknown as Auth;
    return watched(signOut(ask(ROUTES.out, cookie, { method: "POST", body: "{}" }), { env: ENV, auth: () => own }));
  };
  const STILL = "You may still be signed in. Try again.";
  // Its first two questions count its tries. Then three can be silent, one after another, 10 seconds each. Or none is, and each is late.
  const [silent, slow] = [out(lateThenSilent(0, 0)), out(lateThenSilent(0, 0, ...Array(12).fill(6_000)))];
  await pass(19_500);
  assert.deepEqual([silent.ended, slow.ended], [false, false]);
  await pass(1_000);
  for (const w of [silent, slow]) assert.deepEqual([w.got?.status, await w.got?.json(), w.got?.headers.getSetCookie()], [503, { why: STILL }, []]);
  // What was late has gone on by itself, and the next press finds no one signed in.
  await pass(60_000);
  assert.equal((await made.rows("lines_session")).length, 0);
  const again = out(lateThenSilent(...Array(9).fill(0)));
  await pass(500);
  assert.equal(again.got?.status, 204);
});

test("the setup page, and the way back to it from GitHub, are held to the same limit", async (t) => {
  await loadSettings(pool as unknown as SettingsPool, ENV);
  const pass = clock(t);
  const slow = slowPool(() => true) as unknown as SettingsPool;
  await pass(31_000);
  const routes = setupRoutes({ env: ENV, auth: () => auth, owner: null, ownerLines: null } as Outside, { pool: () => slow, base: ENV, send: () => assert.fail("nothing is sent") });
  const all = [SETUP_ROUTES.state, `${SETUP_ROUTES.made}?code=good&state=made-up`].map((path) => {
    const route = routes.find((r) => r.method === "GET" && r.path === path.split("?")[0])!;
    return watched(withSettings(route, () => slow, ENV).handler(ask(path)));
  });
  await pass(CHECK_MS - 500);
  assert.deepEqual(all.map((w) => w.ended), [false, false]);
  await pass(1_500);
  assert.deepEqual(all.map((w) => [w.got?.status, w.got?.headers.get("content-type")?.split(";")[0]]), [[503, "application/json"], [503, "text/html"]]);
});

test("a copy whose first read of its settings is late says that it could not reach its database, not that nothing is set up; and once that read ends, it knows", async (t) => {
  const cookie = await cookieOf();
  const pass = clock(t);
  // Four questions, each slow and none silent: 8 seconds, so no one of them ends the read.
  const slow = { query: async (sql: string, values?: unknown[]) => (await new Promise((r) => setTimeout(r, 8_000)), pool.query(sql, values)) } as unknown as SettingsPool;
  const known: Env = { ...ENV, BETTER_AUTH_SECRET: undefined };
  const at: Outside = { env: settingsEnv(known), auth: () => (settingsEnv(known)["BETTER_AUTH_SECRET"] ? auth : null) };
  const go = (p: SettingsPool) => watched(withSettings({ handler: (r: Request) => who(r, at) }, () => p, known).handler(ask(ROUTES.who, cookie)));
  const first = go(slow);
  await pass(CHECK_MS - 500);
  assert.equal(first.ended, false);
  await pass(1_500);
  assert.deepEqual([first.got?.status, await first.got?.json()], [503, { why: CODE_WORDS.noDatabase }]);
  // The read that was late has gone on by itself.
  await pass(60_000);
  const next = go(slow);
  await pass(500);
  assert.equal(next.got?.status, 200);
  assert.equal(((await next.got?.json()) as { setUp: boolean }).setUp, true);
  // Read again 30 seconds on, and late again: what it knew is kept, and there is still a moment to ask who this is.
  await pass(31_000);
  const later = go(slow);
  await pass(CHECK_MS - 500);
  assert.equal(later.ended, false);
  await pass(1_000);
  assert.deepEqual([later.got?.status, ((await later.got?.json()) as { handle: string }).handle], [200, "ana"]);
});

test("a check that is answered leaves no clock running, so nothing holds the server open", async (t) => {
  const cookie = await cookieOf();
  const [set, cleared] = [t.mock.method(globalThis, "setTimeout"), t.mock.method(globalThis, "clearTimeout")];
  assert.equal((await whoSays(cookie)).status, 200);
  const mine = set.mock.calls.filter((c) => typeof c.arguments[1] === "number" && c.arguments[1] > CHECK_MS - 5_000 && c.arguments[1] <= CHECK_MS).map((c) => c.result);
  assert.equal(mine.length, 1);
  assert.ok(cleared.mock.calls.some((c) => c.arguments[0] === mine[0]));
});
