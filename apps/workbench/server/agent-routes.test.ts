// Your coding agents, G2 redone: each person lists and disconnects only their own; Disconnect takes the Allow and every token the
// agent was given; one who waits connects none; and a person's agents go with them. The sign-in server's tables here are stand-ins
// with the columns its schema names, until the install brings its own. Better Auth over a real Postgres. Every name is made up.
import assert from "node:assert/strict";
import { after, before, beforeEach, test } from "node:test";

import { PGlite } from "@electric-sql/pglite";
import { betterAuth } from "better-auth";
import { getMigrations } from "better-auth/db/migration";

import { AGENTS, agentOf, OAUTH, thisComputer } from "./agent-routes.ts";
import { hostedRoutes } from "./hosted.ts";
import { madeUpAuth, madeUpGitHub, CLIENT_SECRET } from "./made-up-auth.mjs";
import { PEOPLE } from "./people.ts";
import type { PeoplePool } from "./people.ts";
import { callback, type Env, ROUTES, signIn, signInOptions } from "./sign-in.ts";

const ADDRESS = "https://lines.example";
const ENV: Env = { BETTER_AUTH_URL: ADDRESS, BETTER_AUTH_SECRET: "a made-up Secret 4 the tests, long enough", LINES_GITHUB_CLIENT_ID: "Iv23made", LINES_GITHUB_CLIENT_SECRET: CLIENT_SECRET, LINES_ADMINS: "ana,bo" };
const CLAUDE = "https://agent.example/client.json";
const OTHER = "https://other-agent.example/client.json";
let made: Awaited<ReturnType<typeof madeUpAuth>>;
let gitHub = madeUpGitHub();
const realFetch = globalThis.fetch;
before(async () => {
  made = await madeUpAuth({ betterAuth, getMigrations, PGlite, signInOptions }, ENV);
  for (const sql of [
    `create table "${OAUTH.client}" ("id" text primary key, "clientId" text not null unique, "name" text, "redirectUris" text not null)`,
    `create table "${OAUTH.consent}" ("id" text primary key, "clientId" text not null, "userId" text references "lines_user" ("id") on delete cascade, "scopes" text not null, "createdAt" timestamptz default now() not null)`,
    `create table "${OAUTH.refresh}" ("id" text primary key, "token" text not null, "clientId" text not null, "userId" text references "lines_user" ("id") on delete cascade)`,
    `create table "${OAUTH.access}" ("id" text primary key, "token" text not null, "clientId" text not null, "userId" text references "lines_user" ("id") on delete cascade)`,
  ])
    await made.db.query(sql);
});
after(async () => {
  globalThis.fetch = realFetch;
  await made.db.close();
});
beforeEach(async () => {
  for (const t of [OAUTH.refresh, OAUTH.access, OAUTH.consent, OAUTH.client, "lines_session", "lines_account", "lines_user", "lines_verification", "lines_rate_limit"]) await made.db.query(`delete from "${t}"`);
  await made.db.query(`insert into "${OAUTH.client}" values ('k1', $1, 'Claude Code', '["http://localhost:53123/callback"]'), ('k2', $2, 'Some Agent', '["https://agent-elsewhere.example/back"]')`, [CLAUDE, OTHER]);
  gitHub = madeUpGitHub();
  globalThis.fetch = (...a) => gitHub.fetch(...a);
});
const outside = { env: ENV, auth: () => made.auth, owner: "ana" };
const routes = hostedRoutes({} as never, { ...outside, pool: () => made.pool as PeoplePool });
const route = (method: string, path: string) => routes.find((r) => r.method === method && r.path === path)!.handler;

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
    return { status: r.status, body: (await r.json()) as any };
  };
  const read = async (query: string) => {
    const r = await route("GET", AGENTS)(ask(`${AGENTS}${query}`));
    return { status: r.status, body: (await r.json()) as any };
  };
  const post = async (body: unknown, path = AGENTS, origin = ADDRESS) => {
    const r = await route("POST", path)(ask(path, { method: "POST", headers: { origin, "content-type": "application/json" }, body: JSON.stringify(body) }));
    return { status: r.status, body: (await r.json()) as any };
  };
  /** An agent connected, as the sign-in server leaves it: an Allow, and a token of each kind. */
  const connect = async (clientId: string) => {
    const n = Math.random().toString(36).slice(2);
    await made.db.query(`insert into "${OAUTH.consent}" ("id", "clientId", "userId", "scopes") values ($1, $2, $3, '["lines.ask"]')`, [`c-${n}`, clientId, row]);
    await made.db.query(`insert into "${OAUTH.refresh}" values ($1, 'r', $2, $3)`, [`r-${n}`, clientId, row]);
    await made.db.query(`insert into "${OAUTH.access}" values ($1, 'a', $2, $3)`, [`a-${n}`, clientId, row]);
  };
  return { list, read, post, connect, row: () => row };
};
const count = async (table: string) => Number(((await made.db.query(`select count(*)::int as n from "${table}"`)).rows[0] as { n: number }).n);

test("a member lists their connected agents: each by its own name, where its metadata came from, and where its sign-in goes", async () => {
  const m = await someone("mallory", 99, "member");
  await m.connect(CLAUDE);
  await m.connect(OTHER);
  const { status, body } = await m.list();
  assert.equal(status, 200);
  const byId = Object.fromEntries(body.agents.map((a: any) => [a.clientId, a]));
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
  assert.deepEqual((await m.list()).body.agents.map((a: any) => a.clientId), [OTHER]);
  for (const t of [OAUTH.refresh, OAUTH.access, OAUTH.consent]) assert.equal(await count(t), 1, t);
  assert.equal((await m.post({ do: "disconnect", clientId: CLAUDE })).status, 404);
});

test("each sees and disconnects only their own", async () => {
  const m = await someone("mallory", 99, "member");
  await m.connect(CLAUDE);
  const bo = await someone("bo", 8);
  assert.deepEqual((await bo.list()).body.agents, []);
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
  for (const bad of [{}, { do: "disconnect" }, { do: "disconnect", clientId: "" }, { do: "delete", clientId: CLAUDE }, { do: "disconnect", clientId: "x".repeat(2049) }]) assert.equal((await m.post(bad)).status, 400, JSON.stringify(bad).slice(0, 50));
  assert.equal(await count(OAUTH.consent), 1);
});

test("this computer is localhost, 127.0.0.1 or ::1, with any port; anything else is not", () => {
  for (const h of ["localhost:53123", "127.0.0.1:8080", "[::1]:9000", "localhost"]) assert.equal(thisComputer(h), true, h);
  for (const h of ["agent.example", "localhost.example", "127.0.0.2", null]) assert.equal(thisComputer(h), false, String(h));
  assert.deepEqual(agentOf({ clientId: "plain-id", redirectUris: "not json", createdAt: null }), { clientId: "plain-id", name: "plain-id", from: null, sentTo: [], elsewhere: false, since: null });
});
