// Applications, Phase J: one list for both ways in, a key made once and shown once, the first ask a page waits for, and Disconnect; who
// sees and ends what; and what a Lines whose tables are not there yet answers. The key plugin is the real one, and the tables are
// tables.sql's. Better Auth over a real Postgres. Every name is made up.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { after, before, beforeEach, test } from "node:test";

import { apiKey } from "@better-auth/api-key";
import { PGlite } from "@electric-sql/pglite";
import { betterAuth } from "better-auth";
import { getMigrations } from "better-auth/db/migration";

import { KEY_MCP_PATH } from "./agent-access.ts";
import { keyCaller, keyCallerDeps } from "./agent-key.ts";
import { KEY_SHAPE } from "./agent-plugins.ts";
import { AGENTS, agentOf, type Application, OAUTH, thisComputer } from "./agent-routes.ts";
import { type Asked, keepAsk } from "./asks.ts";
import { hostedRoutes } from "./hosted.ts";
import { madeUpAuth, madeUpGitHub, CLIENT_SECRET } from "./made-up-auth.mjs";
import { PEOPLE } from "./people.ts";
import type { PeoplePool } from "./people.ts";
import { callback, type Env, ROUTES, signIn, signInOptions } from "./sign-in.ts";

const ADDRESS = "https://lines.example";
const ENV: Env = { BETTER_AUTH_URL: ADDRESS, BETTER_AUTH_SECRET: "a made-up Secret 4 the tests, long enough", LINES_GITHUB_CLIENT_ID: "Iv23made", LINES_GITHUB_CLIENT_SECRET: CLIENT_SECRET, LINES_ADMINS: "ana:7,bo:8" };
const CLAUDE = "https://agent.example/client.json";
const OTHER = "https://other-agent.example/client.json";
let made: Awaited<ReturnType<typeof madeUpAuth>>;
let gitHub = madeUpGitHub();
const realFetch = globalThis.fetch;
before(async () => {
  made = await madeUpAuth({ betterAuth, getMigrations, PGlite, signInOptions }, ENV, { apiKey });
  await (made.db as unknown as PGlite).exec(readFileSync(new URL("./tables.sql", import.meta.url), "utf8"));
});
after(async () => {
  globalThis.fetch = realFetch;
  await made.db.close();
});
beforeEach(async () => {
  for (const t of ["lines_asks", "lines_api_key", OAUTH.refresh, OAUTH.access, OAUTH.consent, OAUTH.client, "lines_session", "lines_account", "lines_user", "lines_verification", "lines_rate_limit"]) await made.db.query(`delete from "${t}"`);
  await made.db.query(`update "lines_asks_since" set "at" = now() - interval '1 day'`);
  await made.db.query(`insert into "${OAUTH.client}" ("id", "clientId", "name", "redirectUris") values ('k1', $1, 'Claude Code', '["http://localhost:53123/callback"]'), ('k2', $2, 'Some Agent', '["https://agent-elsewhere.example/back"]')`, [CLAUDE, OTHER]);
  gitHub = madeUpGitHub();
  globalThis.fetch = (...a) => gitHub.fetch(...a);
});
/** A server that has just started, where a test needs one: Better Auth checks every table it knows at its own first question. */
let started: typeof made.auth | null = null;
const starts = () => void (started = betterAuth({ ...signInOptions(ENV, made.pool, { apiKey } as never)!, logger: { disabled: true } } as never) as unknown as typeof made.auth);
const outside = { env: ENV, auth: () => started ?? made.auth, owner: "ana" };
const pool = () => made.pool as PeoplePool;
let on: readonly string[] = ["urgency", "is-bug"];
const routes = hostedRoutes({} as never, { ...outside, pool, rulesOn: () => on });
let using = routes;
const route = (method: string, path: string) => using.find((r) => r.method === method && r.path === path)!.handler;

const someone = async (login: string | null, id: number, role?: "member" | "admin") => {
  const jar = new Map<string, string>();
  const ask = (path: string, init: RequestInit & { headers?: Record<string, string> } = {}) => new Request(ADDRESS + path, { ...init, headers: { cookie: [...jar].map(([k, v]) => `${k}=${v}`).join("; "), "x-forwarded-for": `203.0.113.${id}`, ...init.headers } });
  const take = (r: Response) => {
    for (const c of r.headers.getSetCookie()) jar.set(c.slice(0, c.indexOf("=")), c.slice(c.indexOf("=") + 1).split(";")[0] ?? "");
  };
  let row = "";
  if (login) {
    Object.assign(gitHub.says, { login, id, name: login });
    const r = await signIn(ask(`${ROUTES.in}?create`, { headers: { "sec-fetch-site": "same-origin" } }), outside);
    take(r);
    const to = new URL(r.headers.get("location")!);
    gitHub.challenge = to.searchParams.get("code_challenge")!;
    take(await callback(ask(`${ROUTES.back}?code=good&state=${to.searchParams.get("state")}`), outside));
    if (role) await made.db.query(`update "lines_user" set "role" = $1 where "login" = $2`, [role, login]);
    row = String(((await made.db.query(`select "id" from "lines_user" where "login" = $1`, [login])).rows[0] as { id: string }).id);
  }
  const list = async () => {
    const r = await route("GET", AGENTS)(ask(AGENTS));
    const body = (await r.json()) as any;
    return { status: r.status, body, rows: (body.applications ?? []) as Application[] };
  };
  const read = async (query: string) => {
    const r = await route("GET", AGENTS)(ask(`${AGENTS}${query}`));
    return { status: r.status, body: (await r.json()) as any };
  };
  const post = async (body: unknown, path = AGENTS, origin = ADDRESS) => {
    const r = await route("POST", path)(ask(path, { method: "POST", headers: { origin, "content-type": "application/json" }, body: JSON.stringify(body) }));
    return { status: r.status, body: (await r.json()) as any, headers: r.headers };
  };
  /** A key, made by the route as a page makes one. */
  const key = async (name = "Claude Code, laptop") => (await post({ do: "make-key", name })).body as { id: string; name: string; first: string; key: string };
  /** An agent connected, as the sign-in server leaves it: an Allow, and a token of each kind. */
  const connect = async (clientId: string) => {
    const n = Math.random().toString(36).slice(2);
    await made.db.query(`insert into "${OAUTH.consent}" ("id", "clientId", "userId", "scopes", "createdAt", "updatedAt") values ($1, $2, $3, '["lines.ask"]', now(), now())`, [`c-${n}`, clientId, row]);
    await made.db.query(`insert into "${OAUTH.refresh}" ("id", "token", "clientId", "userId", "expiresAt", "createdAt", "scopes") values ($1, $1, $2, $3, now(), now(), '[]')`, [`r-${n}`, clientId, row]);
    await made.db.query(`insert into "${OAUTH.access}" ("id", "token", "clientId", "userId", "expiresAt", "createdAt", "scopes") values ($1, $1, $2, $3, now(), now(), '[]')`, [`a-${n}`, clientId, row]);
  };
  return { list, read, post, connect, key, row: () => row };
};
const count = async (table: string) => Number(((await made.db.query(`select count(*)::int as n from "${table}"`)).rows[0] as { n: number }).n);

test("a member lists the agents they signed in: each by its own name, where its metadata came from, and where its sign-in goes", async () => {
  const m = await someone("mallory", 99, "member");
  await m.connect(CLAUDE);
  await m.connect(OTHER);
  const { status, rows } = await m.list();
  assert.equal(status, 200);
  const byId = Object.fromEntries(rows.map((a: any) => [a.id, a]));
  assert.deepEqual([byId[CLAUDE].name, byId[CLAUDE].from, byId[CLAUDE].sentTo, byId[CLAUDE].elsewhere], ["Claude Code", "agent.example", ["localhost:53123"], false]);
  assert.deepEqual([byId[OTHER].name, byId[OTHER].sentTo, byId[OTHER].elsewhere], ["Some Agent", ["agent-elsewhere.example"], true]);
});

test("an Allow page reads the agent it asks about, as its metadata named it; an unknown one is not found", async () => {
  const m = await someone("mallory", 99, "member");
  const r = await route("GET", AGENTS)(new Request(`${ADDRESS}${AGENTS}?client=${encodeURIComponent(OTHER)}`, { headers: { cookie: "" } }));
  assert.equal(r.status, 401);
  const one = await m.read(`?client=${encodeURIComponent(OTHER)}`);
  assert.deepEqual([one.status, one.body.agent.name, one.body.agent.from, one.body.agent.elsewhere], [200, "Some Agent", "other-agent.example", true]);
  assert.equal((await m.read(`?client=${encodeURIComponent("https://nobody.example/c.json")}`)).status, 404);
});

test("Disconnect takes the Allow and every token that agent was given, and leaves the person's other agents", async () => {
  const m = await someone("mallory", 99, "member");
  await m.connect(CLAUDE);
  await m.connect(OTHER);
  assert.deepEqual((await m.post({ do: "disconnect", clientId: CLAUDE })).body, { disconnected: true });
  assert.deepEqual((await m.list()).rows.map((a) => a.id), [OTHER]);
  for (const t of [OAUTH.refresh, OAUTH.access, OAUTH.consent]) assert.equal(await count(t), 1, t);
  assert.equal((await m.post({ do: "disconnect", clientId: CLAUDE })).status, 404);
});

test("each sees and disconnects only their own", async () => {
  const m = await someone("mallory", 99, "member");
  await m.connect(CLAUDE);
  const bo = await someone("bo", 8);
  assert.deepEqual((await bo.list()).rows, []);
  assert.equal((await bo.post({ do: "disconnect", clientId: CLAUDE })).status, 404);
  assert.equal(await count(OAUTH.consent), 1);
});

test("a person taken off takes every agent of theirs, and its tokens, with them", async () => {
  const m = await someone("mallory", 99, "member");
  await m.connect(CLAUDE);
  const ana = await someone("ana", 7);
  assert.equal((await ana.post({ do: "remove", id: m.row() }, PEOPLE)).status, 200);
  for (const t of [OAUTH.refresh, OAUTH.access, OAUTH.consent]) assert.equal(await count(t), 0, t);
});

test("one who waits, a visitor, and another site's page see and disconnect nothing", async () => {
  assert.equal((await (await someone(null, 1)).list()).status, 401);
  const waits = await someone("eve-waits", 50);
  assert.equal((await waits.list()).status, 403);
  const m = await someone("mallory", 99, "member");
  await m.connect(CLAUDE);
  assert.equal((await m.post({ do: "disconnect", clientId: CLAUDE }, AGENTS, "https://evil.example")).status, 403);
  for (const bad of [{}, { do: "disconnect" }, { do: "disconnect", clientId: "" }, { do: "delete", clientId: CLAUDE }, { do: "disconnect", clientId: "x".repeat(2049) }, { do: "end-key" }, { do: "end-key", id: "short" }, { do: "end-key", id: "x".repeat(65) }, { do: "disconnect", clientId: CLAUDE, person: 7 }]) assert.equal((await m.post(bad)).status, 400, JSON.stringify(bad).slice(0, 50));
  assert.equal(await count(OAUTH.consent), 1);
});

const HOUR = 3_600_000;
const moved = new Set<string>();
const yes: Asked = { rule: "is-bug", model: "made/up-1", outcome: "sure", costUsd: 0.00004 };
/** An ask that was kept, at a time of its own. */
const asked = async (way: "key" | "signed-in", id: string, userId: string, more: Partial<Asked> = {}, at = new Date()) => {
  await keepAsk(pool(), { way, id, userId, name: "then" }, { ...yes, ...more });
  // The one just kept is the one no test has moved yet.
  for (const { id: row } of (await made.db.query(`select "id" from "lines_asks"`)).rows as { id: string }[]) {
    if (!moved.has(row)) await made.db.query(`update "lines_asks" set "at" = $1 where "id" = $2`, [at.toISOString(), row]);
    moved.add(row);
  }
};
const caller = (key: string) => keyCaller(new Request(ADDRESS + KEY_MCP_PATH, { method: "POST", headers: { authorization: `Bearer ${key}` } }), outside, keyCallerDeps({ ...outside, pool })!);

test("a member makes a key: it is in that one answer, marked no-store, and in no list, log or row after it", async () => {
  const logs: string[] = [];
  const was = { log: console.log, warn: console.warn, error: console.error };
  for (const k of ["log", "warn", "error"] as const) console[k] = (...a: unknown[]) => void logs.push(a.map(String).join(" "));
  try {
    const m = await someone("mallory", 99, "member");
    const r = await m.post({ do: "make-key", name: "  Claude Code,\n laptop " });
    assert.equal(r.status, 200, JSON.stringify(r.body));
    assert.equal(r.headers.get("cache-control"), "no-store");
    assert.match(r.body.key, KEY_SHAPE);
    assert.deepEqual([r.body.name, r.body.first], ["Claude Code, laptop", r.body.key.slice(0, 10)]);
    assert.equal((await caller(r.body.key))?.name, "Claude Code, laptop");
    const secret = r.body.key.slice(10);
    const { rows, body } = await m.list();
    assert.deepEqual([rows.length, rows[0]!.way, rows[0]!.id, rows[0]!.first], [1, "key", r.body.id, r.body.first]);
    const tables = (await made.db.query(`select table_name from information_schema.tables where table_schema = 'public'`)).rows as { table_name: string }[];
    let all = JSON.stringify(body) + logs.join();
    for (const t of tables) all += JSON.stringify((await made.db.query(`select * from "${t.table_name}"`)).rows);
    assert.ok(!all.includes(secret));
  } finally {
    Object.assign(console, was);
  }
});

test("a key needs a name, up to 64 characters", async () => {
  const m = await someone("mallory", 99, "member");
  for (const name of [undefined, "", "  \n ", 7, "x".repeat(65)]) {
    const r = await m.post({ do: "make-key", name });
    assert.deepEqual([r.status, r.body.why], [400, "It needs a name, up to 64 characters."], String(name));
  }
  assert.equal((await m.post({ do: "make-key", name: "x".repeat(64) })).status, 200);
});

test("only the owner, an admin or a member makes a key: never a visitor, one who waits, or another site's page", async () => {
  for (const [as, status] of [[await someone(null, 1), 401], [await someone("eve-waits", 50), 403]] as const) assert.equal((await as.post({ do: "make-key", name: "x" })).status, status);
  for (const as of [await someone("ana", 7), await someone("bo", 8), await someone("mallory", 99, "member")]) {
    assert.equal((await as.post({ do: "make-key", name: "x" }, AGENTS, "https://evil.example")).status, 403);
    assert.equal((await as.post({ do: "make-key", name: "x" })).status, 200);
  }
  assert.equal(await count("lines_api_key"), 3);
  const k = await (await someone("mallory", 99, "member")).key();
  const m = await someone("mallory", 99, "member");
  assert.equal((await m.post({ do: "end-key", id: k.id }, AGENTS, "https://evil.example")).status, 403);
  assert.ok(await caller(k.key), "and it still works");
});

test("a person ends their own key: it is out at the next call, and its row goes at once", async () => {
  const m = await someone("mallory", 99, "member");
  const [k, other] = [await m.key(), await m.key("Nightly script")];
  assert.deepEqual((await m.post({ do: "end-key", id: k.id })).body, { disconnected: true });
  assert.equal(await caller(k.key), null);
  assert.ok(await caller(other.key));
  assert.deepEqual((await m.list()).rows.map((r) => r.name), ["Nightly script"]);
  assert.equal((await m.post({ do: "end-key", id: k.id })).status, 404, "once");
});

test("the server decides who ends what: another's id gets a member, and an admin, just what one that is not there gets", async () => {
  const m = await someone("mallory", 99, "member");
  const k = await m.key();
  await m.connect(CLAUDE);
  await asked("key", k.id, m.row());
  assert.equal((await m.read(`?waits&key=${k.id}`)).body.asked.rule, "is-bug", "its own person hears it");
  for (const as of [await someone("nia", 61, "member"), await someone("bo", 8)]) {
    const none = await as.post({ do: "end-key", id: "notAKeyOfAnyoneHere12345678901234" });
    const theirs = await as.post({ do: "end-key", id: k.id });
    assert.deepEqual([theirs.status, theirs.body], [none.status, none.body]);
    const signedIn = await as.post({ do: "disconnect", clientId: CLAUDE, person: m.row() });
    assert.deepEqual([signedIn.status, signedIn.body], [404, none.body]);
    assert.deepEqual((await as.list()).rows, [], "nor do they see it");
    assert.deepEqual((await as.read(`?waits&key=${k.id}`)).body, { asked: null });
  }
  assert.ok(await caller(k.key));
  assert.equal(await count(OAUTH.consent), 1);
});

test("the owner sees everyone's, by the name of whose it is, and may end any", async () => {
  const m = await someone("mallory", 99, "member");
  const k = await m.key();
  await m.connect(CLAUDE);
  const ana = await someone("ana", 7);
  const own = await ana.key("Mine");
  const rows = (await ana.list()).rows;
  assert.deepEqual(rows.map((r) => [r.way, r.name, r.by ?? null, r.person ?? null]).sort(), [["key", "Claude Code, laptop", "mallory", m.row()], ["key", "Mine", null, null], ["signed-in", "Claude Code", "mallory", m.row()]].sort());
  assert.equal((await ana.post({ do: "end-key", id: k.id })).status, 200);
  assert.equal((await ana.post({ do: "disconnect", clientId: CLAUDE, person: m.row() })).status, 200);
  assert.equal(await caller(k.key), null);
  for (const t of [OAUTH.refresh, OAUTH.access, OAUTH.consent]) assert.equal(await count(t), 0, t);
  assert.deepEqual((await ana.list()).rows.map((r) => r.id), [own.id], "both leave the owner's list at once");
});

test("a key the owner ended stays in its person's list for 30 days, and says when; one that signed in leaves none", async () => {
  const m = await someone("mallory", 99, "member");
  const k = await m.key();
  await m.connect(CLAUDE);
  const ana = await someone("ana", 7);
  await ana.post({ do: "end-key", id: k.id });
  await ana.post({ do: "disconnect", clientId: CLAUDE, person: m.row() });
  const [row, ...more] = (await m.list()).rows;
  assert.deepEqual([row!.id, more.length], [k.id, 0]);
  assert.ok(Math.abs(Date.now() - new Date(row!.ended!).getTime()) < HOUR);
  assert.equal((await m.post({ do: "end-key", id: k.id })).status, 404, "there is nothing left to end");
  await made.db.query(`update "lines_keys_ended" set "at" = now() - interval '29 days 23 hours'`);
  assert.equal((await m.list()).rows.length, 1);
  await made.db.query(`update "lines_keys_ended" set "at" = now() - interval '30 days 1 minute'`);
  assert.equal((await m.list()).rows.length, 0);
});

test("a row adds up its own asks: how many, what they cost, how many did not say, and the last; a stopped one is none of these", async () => {
  const m = await someone("mallory", 99, "member");
  const [k, quiet] = [await m.key(), await m.key("Quiet")];
  await m.connect(CLAUDE);
  const at = (h: number) => new Date(Date.now() + h * HOUR);
  await asked("key", k.id, m.row(), {}, at(1));
  await asked("key", k.id, m.row(), { rule: "urgency", costUsd: null }, at(2));
  await asked("key", k.id, m.row(), { rule: null, outcome: "stopped", costUsd: 0 }, at(3));
  await asked("signed-in", CLAUDE, m.row(), { rule: null, outcome: "not on", costUsd: 0 }, at(4));
  // Another person's, by the same client, is not theirs.
  await asked("signed-in", CLAUDE, "someone-else", {}, at(5));
  const by = Object.fromEntries((await m.list()).rows.map((r) => [r.id, r]));
  const one = by[k.id]!;
  assert.deepEqual([one.asks, one.spent, one.unsaid, one.last!.rule], [2, 0.00004, 1, "urgency"]);
  assert.ok(Math.abs(new Date(one.last!.at!).getTime() - at(2).getTime()) < 60_000 && Math.abs(new Date(one.stopped!).getTime() - at(3).getTime()) < 60_000);
  assert.deepEqual([by[quiet.id]!.asks, by[quiet.id]!.spent, by[quiet.id]!.last, by[quiet.id]!.stopped], [0, 0, null, null]);
  assert.deepEqual([by[CLAUDE]!.asks, by[CLAUDE]!.last!.rule], [1, null]);
});

test("one that connected before Lines began to count says so, and its row never claims it has not asked", async () => {
  const m = await someone("mallory", 99, "member");
  await m.connect(CLAUDE);
  assert.equal((await m.list()).rows[0]!.early, false);
  await made.db.query(`update "lines_asks_since" set "at" = now() + interval '1 hour'`);
  const { rows, body } = await m.list();
  assert.equal(rows[0]!.early, true);
  assert.ok(body.began);
});

test("the page that waits hears the first ask, and which rule: of one key, or of any the person signed in since it began to wait", async () => {
  const m = await someone("mallory", 99, "member");
  const k = await m.key();
  await m.connect(CLAUDE);
  const since = new Date(Date.now() - 1000).toISOString();
  const key = () => m.read(`?waits&key=${k.id}`);
  const signed = () => m.read(`?waits&since=${encodeURIComponent(since)}`);
  assert.deepEqual([(await key()).body, (await signed()).body], [{ asked: null }, { asked: null }]);
  await asked("key", k.id, m.row(), { rule: null, outcome: "stopped", costUsd: 0 });
  await asked("signed-in", CLAUDE, m.row(), {}, new Date(Date.now() - HOUR));
  assert.deepEqual([(await key()).body, (await signed()).body], [{ asked: null }, { asked: null }], "a stopped one is none, nor is one from before");
  await asked("key", k.id, m.row());
  await asked("signed-in", CLAUDE, m.row(), { rule: null, outcome: "not on" });
  assert.deepEqual([(await key()).body.asked.rule, (await key()).body.asked.id], ["is-bug", k.id]);
  assert.deepEqual([(await signed()).body.asked.rule, (await signed()).body.asked.id], [null, CLAUDE]);
  for (const bad of ["?waits", "?waits&key=x", "?waits&since=never"]) assert.equal((await m.read(bad)).status, 400, bad);
});

test("the list names the first rule that is on, says when none is, and says nothing where the channel does not", async () => {
  const m = await someone("mallory", 99, "member");
  assert.equal((await m.list()).body.rule, "urgency");
  on = [];
  assert.equal((await m.list()).body.rule, null);
  on = ["urgency", "is-bug"];
});

test("where the rules are kept in another repo, the list says so, and names no repo to a member", async () => {
  const m = await someone("mallory", 99, "member");
  assert.equal("elsewhere" in (await m.list()).body, false);
  using = hostedRoutes({} as never, { ...outside, env: { ...ENV, VERCEL_GIT_REPO_OWNER: "ana", VERCEL_GIT_REPO_SLUG: "lines", VERCEL_GIT_COMMIT_REF: "main", LINES_RULES_REPO: "ana/rules" }, pool, rulesOn: () => on });
  try {
    const { body } = await m.list();
    assert.equal(body.elsewhere, true);
    assert.ok(!JSON.stringify(body).includes("ana/rules"));
  } finally {
    using = routes;
  }
});

test("a Lines whose tables are not there yet: people sign in, what signed in is listed, works and is ended as before, and the page says what is missing; and it needs no restart once they are", async () => {
  const m = await someone("mallory", 99, "member");
  await m.connect(CLAUDE);
  const gone = ["lines_asks_since", "lines_asks", "lines_ask_minutes", "lines_keys_ended", "lines_api_key"];
  for (const t of gone) await made.db.query(`alter table "${t}" rename to "away_${t}"`);
  // The deploy's own first question comes when they are not there: a server already up would have passed Better Auth's check of them.
  starts();
  try {
    const { status, body, rows } = await m.list();
    assert.deepEqual([status, body.keys, rows.map((r) => [r.id, r.asks])], [200, false, [[CLAUDE, 0]]]);
    assert.match(body.missing, /has not made its tables for applications yet/);
    const r = await m.post({ do: "make-key", name: "x" });
    assert.deepEqual([r.status, r.body.why], [503, body.missing]);
    assert.equal(await caller(`lines_${"a".repeat(64)}`), null);
    const nia = await someone("nia", 61, "member");
    assert.equal((await nia.list()).status, 200, "someone new signs in too");
    assert.equal((await m.post({ do: "disconnect", clientId: CLAUDE })).status, 200);
    assert.deepEqual((await m.list()).rows, []);
  } finally {
    for (const t of gone) await made.db.query(`alter table "away_${t}" rename to "${t}"`);
  }
  try {
    const k = await m.key();
    assert.ok(await caller(k.key), "the tables are there now, and the very same server makes a key and lets it in");
    assert.deepEqual((await m.list()).rows.map((r) => r.id), [k.id]);
  } finally {
    started = null;
  }
});

test("with no answer from the database, nothing is claimed to have changed, and no key is made", async () => {
  const m = await someone("mallory", 99, "member");
  const k = await m.key();
  using = hostedRoutes({} as never, { ...outside, pool: () => ({ query: async () => Promise.reject(Object.assign(new Error("no database at db.example"), { code: "ECONNREFUSED" })) }) as unknown as PeoplePool });
  try {
    const answers = [await m.list(), await m.post({ do: "make-key", name: "x" }), await m.post({ do: "end-key", id: k.id }), await m.post({ do: "disconnect", clientId: CLAUDE })];
    assert.deepEqual(answers.map((r) => r.status), [503, 503, 503, 503]);
    for (const { body } of answers) assert.match(body.why, /^This Lines could not reach its database[.,]/);
    for (const { body } of answers.slice(1)) assert.doesNotMatch(body.why, /nothing changed|no key/i);
    assert.ok(!JSON.stringify(answers).includes("db.example"));
  } finally {
    using = routes;
  }
  assert.equal(await count("lines_api_key"), 1);
  assert.ok(await caller(k.key));
});

test("this computer is localhost, 127.0.0.1 or ::1, with any port; anything else is not", () => {
  for (const h of ["localhost:53123", "127.0.0.1:8080", "[::1]:9000", "localhost"]) assert.equal(thisComputer(h), true, h);
  for (const h of ["agent.example", "localhost.example", "127.0.0.2", null]) assert.equal(thisComputer(h), false, String(h));
  assert.deepEqual(agentOf({ clientId: "plain-id", redirectUris: "not json", createdAt: null }), { clientId: "plain-id", name: "plain-id", from: null, sentTo: [], elsewhere: false, since: null });
});
