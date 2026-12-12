// A member's draft sent to the owner: who may send, who sees, and that nothing here accepts. Better Auth over a real Postgres.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { after, before, beforeEach, test } from "node:test";

import { PGlite } from "@electric-sql/pglite";
import { betterAuth } from "better-auth";
import { getMigrations } from "better-auth/db/migration";

import { DRAFTS } from "./drafts.ts";
import { hostedRoutes } from "./hosted.ts";
import { madeUpAuth, madeUpGitHub, CLIENT_SECRET } from "./made-up-auth.mjs";
import type { PeoplePool } from "./people.ts";
import { callback, type Env, ROUTES, signIn, signInOptions } from "./sign-in.ts";

const ADDRESS = "https://lines.example";
const ENV: Env = { BETTER_AUTH_URL: ADDRESS, BETTER_AUTH_SECRET: "a made-up Secret 4 the tests, long enough", LINES_GITHUB_CLIENT_ID: "Iv23made", LINES_GITHUB_CLIENT_SECRET: CLIENT_SECRET, LINES_ADMINS: "ana,bo" };
let made: Awaited<ReturnType<typeof madeUpAuth>>;
let gitHub = madeUpGitHub();
const realFetch = globalThis.fetch;
before(async () => {
  made = await madeUpAuth({ betterAuth, getMigrations, PGlite, signInOptions }, ENV);
  // tables.sql's own words for the drafts.
  const sql = readFileSync(new URL("./tables.sql", import.meta.url), "utf8");
  await made.db.query(/create table if not exists "lines_drafts"[^;]*;/.exec(sql)![0]);
});
after(async () => {
  globalThis.fetch = realFetch;
  await made.db.close();
});
beforeEach(async () => {
  for (const t of ["lines_drafts", "lines_session", "lines_account", "lines_user", "lines_verification", "lines_rate_limit"]) await made.db.query(`delete from "${t}"`);
  gitHub = madeUpGitHub();
  globalThis.fetch = (...a) => gitHub.fetch(...a);
});
const outside = { env: ENV, auth: () => made.auth, owner: "ana" };
const routes = hostedRoutes({} as never, { ...outside, pool: () => made.pool as PeoplePool });
const route = (method: string) => routes.find((r) => r.method === method && r.path === DRAFTS)!.handler;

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
  const call = async (method: "GET" | "POST", body?: unknown, origin = ADDRESS) => {
    const r = await route(method)(ask(DRAFTS, { method, ...(method === "POST" ? { headers: { origin, "content-type": "application/json" }, body: JSON.stringify(body) } : {}) }));
    return { status: r.status, body: (await r.json()) as { id?: string; why?: string; drafts?: { id: string; by: string; rule: Record<string, unknown>; labels: Record<string, unknown> }[] } };
  };
  return { call };
};
const RULE = { kind: "lines-rule", version: 1, id: "no-steps", question: "Pick whether it gives steps.", options: [{ id: "steps", sentence: "It does." }, { id: "none", sentence: "It does not." }], wayOut: null, floor: "ask", undo: true, outsideEffect: false, askOnly: [], draftedBy: "x", acceptedBy: "mallory", acceptedAt: "now" };
const LABELS = { project: "eve", workflow: null, type: null, tags: [] };

test("a member sends a draft; the owner sees it, with who sent it, accepted by no one; sent again, it takes its own place", async () => {
  const m = await someone("mallory", 99, "member");
  const ana = await someone("ana", 7);
  assert.equal((await m.call("POST", { do: "send", key: "draft-a", rule: RULE, labels: LABELS })).status, 200);
  let { status, body } = await ana.call("GET");
  assert.equal(status, 200);
  assert.deepEqual(body.drafts!.map((d) => [d.by, d.rule["id"], d.rule["acceptedBy"], d.rule["acceptedAt"], d.labels["project"]]), [["mallory", "no-steps", null, null, "eve"]]);
  await m.call("POST", { do: "send", key: "draft-a", rule: { ...RULE, question: "Pick, again." }, labels: LABELS });
  ({ body } = await ana.call("GET"));
  assert.deepEqual(body.drafts!.map((d) => d.rule["question"]), ["Pick, again."]);
});

test("the owner takes one, and it goes; no one else sees or takes any", async () => {
  const m = await someone("mallory", 99, "member");
  const bo = await someone("bo", 8);
  const ana = await someone("ana", 7);
  await m.call("POST", { do: "send", key: "draft-a", rule: RULE, labels: LABELS });
  const [d] = (await ana.call("GET")).body.drafts!;
  for (const who of [m, bo]) {
    assert.equal((await who.call("GET")).status, 403);
    assert.equal((await who.call("POST", { do: "take", id: d!.id })).status, 403);
  }
  assert.equal((await ana.call("POST", { do: "take", id: d!.id })).status, 200);
  assert.deepEqual((await ana.call("GET")).body.drafts, []);
});

test("a visitor, an account that waits, and another site's page send nothing", async () => {
  assert.equal((await (await someone(null, 1)).call("POST", { do: "send", key: "k", rule: RULE, labels: LABELS })).status, 401);
  const waits = await someone("eve-waits", 50);
  assert.equal((await waits.call("POST", { do: "send", key: "k", rule: RULE, labels: LABELS })).status, 403);
  const m = await someone("mallory", 99, "member");
  assert.equal((await m.call("POST", { do: "send", key: "k", rule: RULE, labels: LABELS }, "https://evil.example")).status, 403);
  for (const bad of [{}, { do: "send", key: "k" }, { do: "send", key: "a b", rule: RULE, labels: LABELS }, { do: "send", key: "k", rule: [], labels: LABELS }, { do: "send", key: "k", rule: { ...RULE, question: "x".repeat(20_001) }, labels: LABELS }]) assert.equal((await m.call("POST", bad)).status, 400, JSON.stringify(bad).slice(0, 60));
  assert.deepEqual((await made.db.query(`select * from "lines_drafts"`)).rows, []);
});

test("an admin may send too, and the owner's own never needs to", async () => {
  const bo = await someone("bo", 8);
  assert.equal((await bo.call("POST", { do: "send", key: "draft-b", rule: RULE, labels: LABELS })).status, 200);
});
