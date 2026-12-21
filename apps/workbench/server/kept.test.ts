// What a person keeps for themselves, shell Part 5: their own alone, of three kinds, usage cut to what Suggested reads, and gone
// with their account or by Forget. Better Auth over a real Postgres. Every name here is made up.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { after, before, beforeEach, test } from "node:test";

import { PGlite } from "@electric-sql/pglite";
import { betterAuth } from "better-auth";
import { getMigrations } from "better-auth/db/migration";

import { hostedRoutes } from "./hosted.ts";
import { KEPT, keptOf, MOST_USES } from "./kept.ts";
import { madeUpAuth, madeUpGitHub, CLIENT_SECRET } from "./made-up-auth.mjs";
import { PEOPLE } from "./people.ts";
import type { PeoplePool } from "./people.ts";
import { callback, type Env, ROUTES, signIn, signInOptions } from "./sign-in.ts";

const ADDRESS = "https://lines.example";
const ENV: Env = { BETTER_AUTH_URL: ADDRESS, BETTER_AUTH_SECRET: "a made-up Secret 4 the tests, long enough", LINES_GITHUB_CLIENT_ID: "Iv23made", LINES_GITHUB_CLIENT_SECRET: CLIENT_SECRET, LINES_ADMINS: "ana:7,bo:8" };
let made: Awaited<ReturnType<typeof madeUpAuth>>;
let gitHub = madeUpGitHub();
const realFetch = globalThis.fetch;
before(async () => {
  made = await madeUpAuth({ betterAuth, getMigrations, PGlite, signInOptions }, ENV);
  // tables.sql's own words for what is kept.
  const sql = readFileSync(new URL("./tables.sql", import.meta.url), "utf8");
  await made.db.query(/create table if not exists "lines_kept"[^;]*;/.exec(sql)![0]);
});
after(async () => {
  globalThis.fetch = realFetch;
  await made.db.close();
});
beforeEach(async () => {
  for (const t of ["lines_kept", "lines_session", "lines_account", "lines_user", "lines_verification", "lines_rate_limit"]) await made.db.query(`delete from "${t}"`);
  gitHub = madeUpGitHub();
  globalThis.fetch = (...a) => gitHub.fetch(...a);
});
const outside = { env: ENV, auth: () => made.auth, owner: "ana" };
const routes = hostedRoutes({} as never, { ...outside, pool: () => made.pool as PeoplePool });
const route = (method: string, path = KEPT) => routes.find((r) => r.method === method && r.path === path)!.handler;

type Body = { kept?: Record<string, unknown> | true; forgot?: true; why?: string };
const someone = async (login: string | null, id: number, role?: "member" | "admin") => {
  const jar = new Map<string, string>();
  const ask = (path: string, init: RequestInit & { headers?: Record<string, string> } = {}) => new Request(ADDRESS + path, { ...init, headers: { cookie: [...jar].map(([k, v]) => `${k}=${v}`).join("; "), "x-forwarded-for": `203.0.113.${id}`, ...init.headers } });
  const take = (r: Response) => {
    for (const c of r.headers.getSetCookie()) jar.set(c.slice(0, c.indexOf("=")), c.slice(c.indexOf("=") + 1).split(";")[0] ?? "");
  };
  if (login) {
    Object.assign(gitHub.says, { login, id, name: login });
    const r = await signIn(ask(`${ROUTES.in}?create`, { headers: { "sec-fetch-site": "same-origin" } }), outside);
    take(r);
    const to = new URL(r.headers.get("location")!);
    gitHub.challenge = to.searchParams.get("code_challenge")!;
    take(await callback(ask(`${ROUTES.back}?code=good&state=${to.searchParams.get("state")}`), outside));
    if (role) await made.db.query(`update "lines_user" set "role" = $1 where "login" = $2`, [role, login]);
  }
  const call = async (method: "GET" | "POST", body?: unknown, path = KEPT, origin = ADDRESS) => {
    const r = await route(method, path)(ask(path, { method, ...(method === "POST" ? { headers: { origin, "content-type": "application/json" }, body: JSON.stringify(body) } : {}) }));
    return { status: r.status, body: (await r.json()) as Body & Record<string, unknown> };
  };
  return { call };
};

const REF = { app: "lines", type: "rule", id: "made-up-size", label: "made-up-size" };
const PINS = [REF];
const NOTES = [{ id: "n1", anchor: REF, words: "A made-up note.", by: { kind: "person", id: "99", name: "mallory" }, at: "2026-12-17T09:00:00-06:00", comments: [] }];
const use = (did: string, at = "2026-12-17T09:00:00-06:00") => ({ at, app: "lines", did, target: REF });

test("a person keeps their pins, notes and uses, and reads back their own; kept again, it takes its place", async () => {
  const m = await someone("mallory", 99, "member");
  for (const [kind, value] of [["pins", PINS], ["notes", NOTES], ["usage", [use("open"), use("pin")]]] as const) assert.equal((await m.call("POST", { do: "keep", kind, value })).status, 200, kind);
  assert.deepEqual((await m.call("GET")).body.kept, { pins: PINS, notes: NOTES, usage: [use("open"), use("pin")] });
  await m.call("POST", { do: "keep", kind: "pins", value: [] });
  assert.deepEqual(Object.keys((await m.call("GET")).body.kept as object).sort(), ["notes", "usage"]);
  await m.call("POST", { do: "keep", kind: "notes", value: null });
  assert.deepEqual(Object.keys((await m.call("GET")).body.kept as object), ["usage"]);
});

test("each sees only their own: the owner and another admin read nothing of a member's, and none takes an id", async () => {
  const m = await someone("mallory", 99, "member");
  await m.call("POST", { do: "keep", kind: "notes", value: NOTES });
  for (const [who, id] of [["ana", 7], ["bo", 8]] as const) {
    const them = await someone(who, id);
    assert.deepEqual((await them.call("GET")).body.kept, {}, who);
    // A row's id, a person's name or another's key in the body changes whose rows are read or written: none of it.
    await them.call("POST", { do: "keep", kind: "notes", value: [], userId: "anyone", by: "mallory" });
  }
  assert.deepEqual((await m.call("GET")).body.kept, { notes: NOTES });
});

test("usage keeps only what Suggested reads, opens, pins and unpins, the newest 500; card presses stay in the browser", () => {
  const uses = [use("open"), use("act"), use("first"), use("unpin"), use("later"), use("done"), use("back"), use("undo"), use("pin")];
  assert.deepEqual(keptOf("usage", uses)!.map((u) => u["did"]), ["open", "unpin", "pin"]);
  const many = Array.from({ length: 600 }, (_, i) => use("open", new Date(Date.UTC(2026, 11, 1, 0, i)).toISOString()));
  const cut = keptOf("usage", many)!;
  assert.equal(cut.length, MOST_USES);
  assert.equal(cut[0], many[100]);
  assert.equal(keptOf("pins", "x"), null);
  assert.equal(keptOf("notes", [1, 2]), null);
});

test("Forget deletes all of a person's rows at once, and theirs alone", async () => {
  const m = await someone("mallory", 99, "member");
  const bo = await someone("bo", 8);
  await m.call("POST", { do: "keep", kind: "pins", value: PINS });
  await m.call("POST", { do: "keep", kind: "notes", value: NOTES });
  await bo.call("POST", { do: "keep", kind: "pins", value: PINS });
  assert.deepEqual((await m.call("POST", { do: "forget" })).body, { forgot: true });
  assert.deepEqual((await m.call("GET")).body.kept, {});
  assert.deepEqual((await bo.call("GET")).body.kept, { pins: PINS });
});

test("when the owner removes a person, the database deletes what they kept with their account", async () => {
  const m = await someone("mallory", 99, "member");
  await m.call("POST", { do: "keep", kind: "notes", value: NOTES });
  const [row] = (await made.db.query(`select "id" from "lines_user" where "login" = 'mallory'`)).rows as { id: string }[];
  const ana = await someone("ana", 7);
  assert.equal((await ana.call("POST", { do: "remove", id: row!.id }, PEOPLE)).status, 200);
  assert.deepEqual((await made.db.query(`select * from "lines_kept"`)).rows, []);
});

test("a visitor, an account that waits, another site's page, and what is not kept change nothing", async () => {
  assert.equal((await (await someone(null, 1)).call("GET")).status, 401);
  assert.equal((await (await someone(null, 1)).call("POST", { do: "keep", kind: "pins", value: PINS })).status, 401);
  const waits = await someone("eve-waits", 50);
  assert.equal((await waits.call("POST", { do: "keep", kind: "pins", value: PINS })).status, 403);
  const m = await someone("mallory", 99, "member");
  assert.equal((await m.call("POST", { do: "keep", kind: "pins", value: PINS }, KEPT, "https://evil.example")).status, 403);
  const big = [{ ...NOTES[0], words: "x".repeat(260_000) }];
  for (const bad of [{}, { do: "keep" }, { do: "keep", kind: "settings", value: [] }, { do: "keep", kind: "pins", value: "x" }, { do: "keep", kind: "pins", value: [1] }, { do: "keep", kind: "notes", value: big }, { do: "drop" }]) assert.equal((await m.call("POST", bad)).status, 400, JSON.stringify(bad).slice(0, 60));
  assert.deepEqual((await made.db.query(`select * from "lines_kept"`)).rows, []);
});
