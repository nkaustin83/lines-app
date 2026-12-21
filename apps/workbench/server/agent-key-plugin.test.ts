// The key plugin, @better-auth/api-key 1.7.30, made with Lines' own settings, over a real Postgres, Phase J. First written as probe 1 of
// Nate's order of Dec 19, item 1; it stays, so a newer plugin that behaves another way is found here. What Lines does with it is in
// agent-key.test.ts, and its own guard in asks.test.ts.
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { after, before, beforeEach, mock, test } from "node:test";

import { API_KEY_ERROR_CODES, apiKey, defaultKeyHasher } from "@better-auth/api-key";
import { cimd } from "@better-auth/cimd";
import { mcp } from "@better-auth/mcp";
import { PGlite } from "@electric-sql/pglite";
import { betterAuth } from "better-auth";
import { getMigrations } from "better-auth/db/migration";
import { requestToResourceInput, verifyAccessTokenRequest } from "better-auth/oauth2";
import { jwt } from "better-auth/plugins";

import { agentCaller } from "./agent-caller.ts";
import { KEY_FIRST, KEY_ROUTES_OFF, KEY_SHAPE, KEY_TABLE as TABLE } from "./agent-plugins.ts";
import { agentCallerDeps } from "./agent-sign-in.ts";
import { hostedRoutes } from "./hosted.ts";
import { CLIENT_SECRET, poolOver } from "./made-up-auth.mjs";
import type { PeoplePool } from "./people.ts";
import { type Env, signInOptions } from "./sign-in.ts";

const ADDRESS = "http://localhost:3000";
const ENV: Env = { BETTER_AUTH_URL: ADDRESS, BETTER_AUTH_SECRET: "a made-up Secret 4 the tests, long enough", LINES_GITHUB_CLIENT_ID: "Iv23made", LINES_GITHUB_CLIENT_SECRET: CLIENT_SECRET, LINES_ADMINS: "ana:7" };
/** The plugin's own web routes, each with its method. Two have no web route in 1.7.30, and are tried all the same. */
const WEB: [string, string][] = KEY_ROUTES_OFF.map((path) => [/get|list/.test(path) ? "GET" : "POST", path]);
const AUTH = "/eve/v1/lines/auth";

type Row = Record<string, unknown>;
type Key = { id: string; key: string; start: string | null; name: string | null; enabled: boolean };
type Checked = { valid: boolean; error: { code?: string; message?: unknown } | null; key: Row | null };
type Api = {
  createApiKey(a: object): Promise<Key>;
  verifyApiKey(a: object): Promise<Checked>;
  updateApiKey(a: object): Promise<Row>;
  deleteApiKey(a: object): Promise<Row>;
  getSession(a: { headers: Headers }): Promise<{ user: Row } | null>;
};
type Server = { handler(r: Request): Promise<Response>; api: Api };

let db: PGlite;
let asked: { sql: string; values: unknown[] }[] = [];
let logged: string[] = [];
let broken: Error | null = null;
const kit = (more: object = {}) => ({ agents: { jwt, mcp, cimd, fetchClientMetadataResource: async () => new Response(null, { status: 404 }) }, apiKey: ((options: object) => apiKey({ ...options, ...more } as never)) as never });
/** One pool for every server here, which keeps what it was asked, and can be made not to answer. */
const pool = (() => {
  const real = poolOver(db_()) as { query(sql: string, values?: unknown[]): Promise<{ rows: Row[] }> };
  const query = async (sql: string | { text: string; values?: unknown[] }, values?: unknown[]) => {
    const [text, v] = typeof sql === "string" ? [sql, values ?? []] : [sql.text, sql.values ?? []];
    asked.push({ sql: text, values: v });
    if (broken) throw broken;
    return real.query(text, v);
  };
  return { query, connect: async () => ({ query, release() {} }), end: async () => {} };
})();
function db_() {
  db = new PGlite();
  return db;
}
const said = (x: unknown): string => (x instanceof Error ? `${x.name} ${x.message} ${x.stack} ${JSON.stringify(x, Object.getOwnPropertyNames(x))} ${said(x.cause)}` : typeof x === "string" ? x : (JSON.stringify(x) ?? ""));

/** Lines' own options, with one of the plugin's settings changed where a test says so, and its routes left open where it says that. */
const optionsWith = (more: object = {}, off = true) => {
  const o = signInOptions(ENV, pool, kit(more) as never)!;
  return { ...o, ...(off ? {} : { disabledPaths: [] }), logger: { level: "debug", log: (level: string, message: string, ...rest: unknown[]) => void logged.push(`${level} ${message} ${rest.map(said).join(" ")}`) } };
};
/** One server of Lines, over the one database. */
const serve = (more: object = {}, off = true) => betterAuth(optionsWith(more, off) as never) as unknown as Server;

let one: Server;
const out: string[] = [];
const was = { log: console.log, warn: console.warn, error: console.error, info: console.info, debug: console.debug };
before(async () => {
  for (const k of Object.keys(was) as (keyof typeof was)[]) console[k] = (...a: unknown[]) => void out.push(a.map(said).join(" "));
  await (await getMigrations(optionsWith() as never)).runMigrations();
  one = serve();
});
after(async () => {
  Object.assign(console, was);
  await db.close();
});
beforeEach(async () => {
  broken = null;
  await db.exec(`delete from "${TABLE}"; delete from "lines_session"; delete from "lines_user"; delete from "lines_rate_limit";`);
  await db.query(`insert into "lines_user" ("id","name","email","emailVerified","login","githubId","role") values ('u1','Mal','99@users.noreply.github.com',true,'mallory','99','member')`);
  asked = [];
  logged = [];
  out.length = 0;
});
const make = (server = one, more: object = {}) => server.api.createApiKey({ body: { userId: "u1", name: "Claude Code, laptop", ...more } });
const check = (key: unknown, server = one) => server.api.verifyApiKey({ body: { key } });
const kindOf = (sql: string) => sql.trim().split(/\s/, 1)[0]!.toLowerCase();
/** Every row of every table, as text. */
const everything = async () => {
  const tables = (await db.query(`select table_name from information_schema.tables where table_schema = 'public'`)).rows as { table_name: string }[];
  let text = "";
  for (const { table_name } of tables) text += JSON.stringify((await db.query(`select * from "${table_name}"`)).rows);
  return text;
};

test("make, check, turn off, check again; and a: the key itself is in no column, log line or error, only its SHA-256 and its first characters", async () => {
  const made = await make();
  assert.equal((await check(made.key)).valid, true);
  await one.api.updateApiKey({ body: { keyId: made.id, userId: "u1", enabled: false } });
  const off = await check(made.key);
  assert.deepEqual([off.valid, off.error?.code, off.key], [false, "KEY_DISABLED", null]);
  await one.api.updateApiKey({ body: { keyId: made.id, userId: "u1", enabled: true } });
  assert.equal((await check(made.key)).valid, true, "and on again");

  const [row] = (await db.query(`select * from "${TABLE}"`)).rows as Row[];
  assert.equal(row!["key"], createHash("sha256").update(made.key).digest("base64url"), "an unkeyed SHA-256, base64url");
  assert.equal(row!["key"], await defaultKeyHasher(made.key));
  assert.equal(row!["start"], made.key.slice(0, KEY_FIRST));
  // Where a key could be said: a refusal, a database that fails as it is made, and one that fails as it is checked.
  await check(`${made.key}x`);
  broken = new Error("connect ECONNREFUSED");
  await check(made.key);
  const failed = await make().then(() => "no error", said);
  broken = null;
  const secret = made.key.slice(10);
  const sent = asked.map((a) => JSON.stringify(a)).join("\n");
  for (const [where, text] of Object.entries({ "a column": await everything(), "a query or its values": sent, "a log line": logged.join("\n"), "the console": out.join("\n"), "an error": failed })) assert.ok(!text.includes(secret), `the key is in ${where}`);
});

test("a, beside it: with the plugin's own setting, the first characters kept are lines_ and tell no key from another", async () => {
  const server = serve({ startingCharactersConfig: undefined });
  const [x, y] = [await make(server), await make(server)];
  assert.deepEqual([x.start, y.start], ["lines_", "lines_"]);
});

test("b: it works by server calls alone, with every web route of the plugin's own answering 404", async () => {
  const made = await make();
  assert.equal((await check(made.key)).valid, true);
  const routes = hostedRoutes({} as never, { env: ENV, auth: () => one as never, owner: "ana", pool: () => pool as unknown as PeoplePool });
  assert.deepEqual(routes.filter((r) => r.path.includes("api-key")), [], "Lines mounts none of them");
  const answers = async (server: Server) => Promise.all(WEB.map(async ([method, path]) => [path, (await server.handler(new Request(`${ADDRESS}${AUTH}${path}`, { method, headers: { origin: ADDRESS, "content-type": "application/json" }, ...(method === "POST" ? { body: "{}" } : {}) }))).status]));
  const shut = await answers(one);
  assert.ok(shut.every(([, status]) => status === 404), JSON.stringify(shut));
  // And what they answer with nothing shut, so a 404 above is known to mean something.
});

test("c: tables.sql makes the plugin's table as its own migration does, and on a Lines that is already live it only adds", async () => {
  const sql = readFileSync(new URL("./tables.sql", import.meta.url), "utf8");
  const at = sql.indexOf("-- A key for each application, Phase J");
  assert.ok(at > 0);
  const live = new PGlite();
  const shape = async (of = live) => (await of.query(`select table_name, column_name, data_type, is_nullable, column_default from information_schema.columns where table_schema = 'public' order by 1, 2`)).rows as Row[];
  // A Lines from before, then the same one given the whole file, twice, as a deploy does.
  await live.exec(sql.slice(0, at));
  const was = await shape();
  await live.exec(sql);
  const now = await shape();
  const NEW = [TABLE, "lines_ask_minutes", "lines_asks", "lines_asks_since", "lines_keys_ended"];
  assert.deepEqual(now.filter((c) => !NEW.includes(String(c["table_name"]))), was, "every other table is as it was");
  assert.deepEqual([...new Set(now.map((c) => c["table_name"]))].filter((t) => !new Set(was.map((c) => c["table_name"])).has(t)).sort(), NEW);
  await live.query(`update "lines_asks_since" set "at" = '2026-12-20T00:00:00Z'`);
  await live.exec(sql);
  assert.equal(((await live.query(`select "at" from "lines_asks_since"`)).rows as { at: Date }[]).map((r) => r.at.toISOString()).join(), "2026-12-20T00:00:00.000Z", "the day it began to count never moves");
  const mine = (rows: Row[]) => rows.filter((c) => c["table_name"] === TABLE);
  assert.deepEqual(mine(now), mine(await shape(db)), "the plugin's columns");
  const m = await getMigrations({ ...optionsWith(), database: poolOver(live) } as never);
  assert.deepEqual([m.toBeCreated, m.toBeAdded], [[], []], "and Better Auth finds nothing left to make");
  assert.ok(!/^\s*(alter|drop|delete|update|truncate)\b/im.test(sql.slice(at).replace(/^--.*$/gm, "")), "it only adds");
  await live.close();
});

test("c: the plugin alone still says yes to a key whose person is gone, so Lines reads the person on every call", async () => {
  const left = await make();
  await db.query(`delete from "lines_user"`);
  assert.equal((await check(left.key)).valid, true);
});

test("d: a key never makes a web session, and sent to every route of Lines it gets just what no key gets", async () => {
  const { key } = await make();
  const ways = (k: string): Record<string, string>[] => [{ "x-api-key": k }, { authorization: `Bearer ${k}` }, { cookie: `lines.session_token=${k}` }];
  for (const h of ways(key)) assert.equal(await one.api.getSession({ headers: new Headers(h) }), null, Object.keys(h)[0]);
  // The setting that would let a key stand in for a sign-in is the plugin's enableSessionForAPIKeys. Turned on, the same key is a person.
  const open = serve({ enableSessionForAPIKeys: true });
  assert.equal((await open.api.getSession({ headers: new Headers({ "x-api-key": key }) }))?.user["id"], "u1", "so the check above can see one");

  const realFetch = globalThis.fetch;
  globalThis.fetch = async () => Promise.reject(new Error("nothing here goes out"));
  try {
    const routes = hostedRoutes({} as never, { env: ENV, auth: () => one as never, owner: "ana", pool: () => pool as unknown as PeoplePool });
    const ask = async (r: (typeof routes)[number], headers: Record<string, string>) => {
      await db.exec(`delete from "lines_rate_limit"`);
      try {
        const a = await r.handler(new Request(`${ADDRESS}${r.path}`, { method: r.method, headers: { origin: ADDRESS, "sec-fetch-site": "same-origin", "x-forwarded-for": "203.0.113.9", ...headers }, ...(r.method === "GET" ? {} : { body: "{}" }) }));
        return { status: a.status, text: `${a.headers.get("location")} ${await a.text()}`, cookies: a.headers.getSetCookie().join("; ") };
      } catch (e) {
        return { status: 0, text: String(e), cookies: "" };
      }
    };
    const statuses: Record<string, number> = {};
    for (const r of routes) {
      const [bare, again] = [await ask(r, {}), await ask(r, {})];
      statuses[String(bare.status)] = (statuses[String(bare.status)] ?? 0) + 1;
      for (const h of ways(key)) {
        const got = await ask(r, h);
        const why = `${r.method} ${r.path} with ${Object.keys(h)[0]}`;
        assert.equal(got.status, bare.status, why);
        // Where the answer is the same each time, it is the same with a key. One with a fresh state in it differs from itself.
        if (bare.text === again.text) assert.equal(got.text, bare.text, why);
        assert.ok(!/session_token=[^;]/.test(got.cookies), `${why} set a session`);
      }
    }
  } finally {
    globalThis.fetch = realFetch;
  }
  assert.equal(((await db.query(`select count(*)::int as n from "lines_session"`)).rows[0] as { n: number }).n, 0, "not a session row was made");
  // Nor is it a signed-in agent's token at today's address.
  const outside = { env: ENV, auth: () => one as never, owner: "ana", pool: () => pool as unknown as PeoplePool };
  const deps = agentCallerDeps(outside, { verifyAccessTokenRequest, requestToResourceInput } as never)!;
  assert.equal(await agentCaller(new Request(`${ADDRESS}/eve/v1/mcp`, { method: "POST", headers: { authorization: `Bearer ${key}` } }), outside, deps), null);
});

test("e: the plugin's own limit is on by default, 10 asks, in a window of a day; no expiry, and no use count", async () => {
  const server = serve({ rateLimit: undefined });
  const made = await make(server);
  const [row] = (await db.query(`select * from "${TABLE}"`)).rows as Row[];
  assert.deepEqual([row!["rateLimitEnabled"], row!["rateLimitMax"], Number(row!["rateLimitTimeWindow"]), row!["expiresAt"], row!["remaining"], row!["refillAmount"]], [true, 10, 86_400_000, null, null, null]);
  const got = [];
  for (let i = 0; i < 11; i++) got.push(await check(made.key, server));
  assert.deepEqual(got.map((g) => g.valid), [...Array(10).fill(true), false]);
  assert.equal(got[10]!.error?.code, "RATE_LIMITED");
});

test("e: two servers at once never let more than its limit through, so its counter is safe between them", async () => {
  const limit = { rateLimit: { enabled: true, timeWindow: 60_000, maxRequests: 10 } };
  const [a, b] = [serve(limit), serve(limit)];
  const { key } = await make(a);
  const got = await Promise.all(Array.from({ length: 40 }, (_, i) => check(key, i % 2 ? a : b)));
  assert.equal(got.filter((g) => g.valid).length, 10);
  assert.ok(got.filter((g) => !g.valid).every((g) => g.error?.code === "RATE_LIMITED"));
});

test("e: but it does not count by the minute: at 10 a minute, one ask every 30 seconds is refused at the 11th", async () => {
  const server = serve({ rateLimit: { enabled: true, timeWindow: 60_000, maxRequests: 10 } });
  const { key } = await make(server);
  mock.timers.enable({ apis: ["Date"], now: Date.now() });
  try {
    const got = [];
    for (let i = 0; i < 11; i++) {
      got.push((await check(key, server)).valid);
      mock.timers.tick(30_000);
    }
    assert.deepEqual(got, [...Array(10).fill(true), false], "each ask moves the start of its window, so the count never starts again while asks keep coming");
  } finally {
    mock.timers.reset();
  }
});

test("f: what one check costs, in reads and writes", async () => {
  const cost = async (key: string) => {
    await check(key);
    await check(key);
    asked = [];
    await check(key);
    return asked.map((a) => kindOf(a.sql));
  };
  assert.deepEqual(await cost((await make()).key), ["select", "update", "update"]);
  assert.deepEqual(await cost(`lines_${"a".repeat(64)}`), ["select"], "a wrong key is one read, and no write");
});

test("g: the lines_ prefix works: 64 letters after it, one pattern a secret scanner can hold", async () => {
  for (let i = 0; i < 20; i++) {
    const { key } = await make();
    assert.match(key, KEY_SHAPE);
    assert.equal((await check(key)).valid, true);
    assert.equal((await check(key.slice("lines_".length))).valid, false, "without its prefix it is no key");
  }
});

test("h: a wrong key, an empty one, a very long one, odd ones, and a database that does not answer let no one in, and nothing throws", async () => {
  const { key } = await make();
  const codes: Record<string, unknown> = {};
  for (const [what, bad] of Object.entries({ wrong: `lines_${"b".repeat(64)}`, empty: "", space: " ", long: `lines_${"c".repeat(5_000_000)}`, "its own hash": await defaultKeyHasher(key), "a nul": "lines_\u0000", "broken letters": "\ud800", quotes: `' or 1=1 --`, "with a space after": `${key} ` })) {
    const got = await check(bad).catch((e: unknown) => `threw ${String(e)}`);
    assert.ok(typeof got !== "string" && !got.valid && got.key === null, `${what}: ${JSON.stringify(got)}`);
    codes[what] = got.error?.code;
  }
  broken = new Error("connect ECONNREFUSED");
  const down = await check(key).catch((e: unknown) => `threw ${String(e)}`);
  broken = null;
  assert.ok(typeof down !== "string" && !down.valid, JSON.stringify(down));
  codes["the database not answering"] = down.error?.code;
  assert.equal(API_KEY_ERROR_CODES.INVALID_API_KEY.code, "INVALID_API_KEY");
  assert.equal((await check(key)).valid, true, "and the key works once it answers again");
  // Not a string at all: no header can be one, but the call itself is tried.
  const odd: Record<string, string> = {};
  for (const [what, bad] of Object.entries({ none: undefined, nothing: null, number: 7, list: [key] })) odd[what] = await check(bad).then((g) => (g.valid ? "LET IN" : "refused"), (e: unknown) => `threw ${(e as Error).name}`);
  assert.ok(!Object.values(odd).includes("LET IN"));
});

test("c, beside it: new code on a live Lines before its table is there lets no one in by a key, and leaves sign-in as it was", async () => {
  const { key } = await make();
  await db.exec(`alter table "${TABLE}" rename to "probe_gone"`);
  try {
    // Just started, so its own first look at the tables finds this one missing.
    const fresh = serve();
    assert.equal((await check(key, fresh)).valid, false);
    assert.equal(await fresh.api.getSession({ headers: new Headers() }), null);
    assert.equal((await fresh.handler(new Request(`${ADDRESS}${AUTH}/get-session`))).status, 200);
  } finally {
    await db.exec(`alter table "probe_gone" rename to "${TABLE}"`);
  }
});
