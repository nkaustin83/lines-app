// Comments, shell Part 6: each rule's channel, read by anyone signed in, said by people alone, a mention in the named person's Needs
// you, landing by polling, a removed line's words gone, a removed person's lines staying as they were, and a deleted rule's lines
// going with it. Better Auth over a real Postgres. Every name here is made up.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { after, before, beforeEach, test } from "node:test";

import { PGlite } from "@electric-sql/pglite";
import { betterAuth } from "better-auth";
import { getMigrations } from "better-auth/db/migration";

import { COMMENTS, forgetGone, goneRules } from "./comments.ts";
import { hostedRoutes } from "./hosted.ts";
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
  const sql = readFileSync(new URL("./tables.sql", import.meta.url), "utf8");
  for (const t of ["lines_comments", "lines_comments_seen"]) await made.db.query(new RegExp(`create table if not exists "${t}"[^;]*;`).exec(sql)![0]);
});
after(async () => {
  globalThis.fetch = realFetch;
  await made.db.close();
});
beforeEach(async () => {
  for (const t of ["lines_comments", "lines_comments_seen", "lines_session", "lines_account", "lines_user", "lines_verification", "lines_rate_limit"]) await made.db.query(`delete from "${t}"`);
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
  if (login) {
    Object.assign(gitHub.says, { login, id, name: `${login} made-up` });
    const r = await signIn(ask(`${ROUTES.in}?create`, { headers: { "sec-fetch-site": "same-origin" } }), outside);
    take(r);
    const to = new URL(r.headers.get("location")!);
    gitHub.challenge = to.searchParams.get("code_challenge")!;
    take(await callback(ask(`${ROUTES.back}?code=good&state=${to.searchParams.get("state")}`), outside));
    if (role) await made.db.query(`update "lines_user" set "role" = $1 where "login" = $2`, [role, login]);
  }
  const get = async (query: string) => {
    const r = await route("GET", COMMENTS)(ask(`${COMMENTS}?${query}`));
    return { status: r.status, body: (await r.json()) as any };
  };
  const post = async (body: unknown, path = COMMENTS, origin = ADDRESS) => {
    const r = await route("POST", path)(ask(path, { method: "POST", headers: { origin, "content-type": "application/json" }, body: JSON.stringify(body) }));
    return { status: r.status, body: (await r.json()) as any };
  };
  return { get, post };
};
const say = (id: string, words: unknown, more: object = {}) => ({ do: "say", id, rule: "made-up-size", words, names: [], ...more });

test("anyone signed in reads a rule's channel and says a line in it; who said it is the server's to say", async () => {
  const m = await someone("mallory", 99, "member");
  const bo = await someone("bo", 8);
  const said = await m.post({ ...say("l1", "A made-up comment."), by: { kind: "person", id: "ana", name: "ana" } });
  assert.equal(said.status, 200, JSON.stringify(said.body));
  assert.deepEqual(said.body.line.by, { kind: "person", id: "mallory", name: "mallory made-up" });
  const { body } = await bo.get("rule=made-up-size");
  assert.deepEqual(body.on, { app: "lines", type: "rule", id: "made-up-size", label: "made-up-size" });
  assert.deepEqual(body.lines.map((l: any) => [l.id, l.words, l.mine]), [["l1", "A made-up comment.", false]]);
  assert.equal(body.seen, null);
  // Said again, by a retry: one line.
  await m.post(say("l1", "A made-up comment."));
  assert.equal((await bo.get("rule=made-up-size")).body.lines.length, 1);
  assert.equal((await m.get("rule=made-up-size")).body.lines[0].mine, true);
});

test("a name that may be an address is shown to no one else: not in who one may name, not on a line, and not in a line kept before", async () => {
  const m = await someone("mallory", 9, "member");
  const bo = await someone("bo", 8, "member");
  const typed = "bo@at-google.example";
  const idOf = async (login: string) => String(((await made.db.query(`select "id" from "lines_user" where "login" = $1`, [login])).rows as any[])[0].id);
  const id = await idOf("bo");
  await made.db.query(`update "lines_user" set "name" = $2 where "id" = $1`, [id, typed]);
  // By their GitHub handle, where they have one.
  assert.ok((await m.get("people=")).body.people.some((p: any) => p.id === "bo" && p.name === "bo"));
  assert.equal((await bo.post(say("l1", "By one with a handle."))).body.line.by.name, "bo");
  // With none, by their account.
  await made.db.query(`update "lines_user" set "login" = null, "githubId" = null where "id" = $1`, [id]);
  const shown = { kind: "person", id: `lines:${id} Lines account`, name: `Lines account ${id.slice(-4)}` };
  assert.ok((await m.get("people=")).body.people.some((p: any) => p.id === shown.id && p.name === shown.name));
  assert.deepEqual((await bo.post(say("l2", "By one with none."))).body.line.by, shown);
  // Lines as they were kept before: who said it, who it names, in its words and in its words before a change.
  const old = { kind: "person", id: `lines:${id} bo at-google.example`, name: typed };
  const to = { app: "lines", type: "person", id: old.id, label: typed };
  const words = { text: `@${typed} have a look.`, mentions: [{ words: `@${typed}`, to }] };
  await made.db.query(`insert into "lines_comments" ("id", "rule", "by", "words", "names", "was") values ('old', 'made-up-size', $1, $2, $3, $4)`, [JSON.stringify(old), JSON.stringify(words), JSON.stringify([old]), JSON.stringify([{ words, at: new Date().toISOString() }])]);
  await made.db.query(`insert into "lines_comments" ("id", "rule", "by", "words", "names", "was") values ('changed', 'made-up-size', $1, $2, '[]', $3)`, [JSON.stringify(old), JSON.stringify("No one named now."), JSON.stringify([{ words, at: new Date().toISOString() }])]);
  const all = (await m.get("rule=made-up-size")).body;
  assert.ok(!/at-google/.test(JSON.stringify(all)), JSON.stringify(all));
  const line = all.lines.find((l: any) => l.id === "old");
  assert.deepEqual([line.by, line.names, line.words.text, line.words.mentions[0].words], [shown, [shown], `@${shown.name} have a look.`, `@${shown.name}`]);
  assert.ok(!/at-google/.test(JSON.stringify((await bo.get("heard=")).body)));
});

test("a reply is one level deep, on the same rule; eve is not asked here", async () => {
  const m = await someone("mallory", 99, "member");
  await m.post(say("l1", "First."));
  assert.equal((await m.post(say("l2", "A reply.", { replyTo: "l1" }))).status, 200);
  assert.equal((await m.post(say("l3", "Too deep.", { replyTo: "l2" }))).status, 400);
  assert.equal((await m.post({ ...say("l4", "Elsewhere.", { replyTo: "l1" }), rule: "made-up-other" })).status, 400);
  const asks = await m.post(say("l5", "@eve what is this?", { asks: true }));
  assert.equal(asks.status, 409);
  assert.match(asks.body.why, /eve does not answer in a rule's comments/);
});

test("a line that names a person is in their Needs you until they read the channel; unread is for lines by others", async () => {
  const m = await someone("mallory", 99, "member");
  const bo = await someone("bo", 8);
  const people = (await m.get("people")).body.people;
  assert.deepEqual(people.map((p: any) => p.id).sort(), ["bo", "mallory"]);
  const named = await m.post(say("l1", { text: "@bo made-up have a look.", mentions: [] }, { names: [{ kind: "person", id: "bo", name: "anything" }] }));
  assert.equal(named.status, 200, JSON.stringify(named.body));
  assert.deepEqual(named.body.line.names, [{ kind: "person", id: "bo", name: "bo made-up" }]);
  let heard = (await bo.get("heard")).body;
  assert.deepEqual([heard.talk[0].unread, heard.named.map((l: any) => l.id)], [true, ["l1"]]);
  assert.deepEqual((await m.get("heard")).body.talk[0].unread, false, "your own line is never unread to you");
  await bo.post({ do: "seen", rule: "made-up-size", at: new Date().toISOString() });
  heard = (await bo.get("heard")).body;
  assert.deepEqual([heard.talk[0].unread, heard.named], [false, []]);
  assert.ok((await bo.get("rule=made-up-size")).body.seen);
  // A name that is not in this Lines, or not in the words, says nothing.
  assert.equal((await m.post(say("l2", "@zed hi", { names: [{ kind: "person", id: "zed", name: "zed" }] }))).status, 400);
  assert.equal((await m.post(say("l3", "no name here", { names: [{ kind: "person", id: "bo", name: "bo" }] }))).status, 400);
});

test("its author changes a line, and its old words stay one press away; removed, its words and old words are deleted", async () => {
  const m = await someone("mallory", 99, "member");
  const bo = await someone("bo", 8);
  await m.post(say("l1", "Fisrt words."));
  assert.equal((await bo.post({ do: "change", id: "l1", words: "Not mine.", names: [] })).status, 403);
  const changed = await m.post({ do: "change", id: "l1", words: "First words.", names: [] });
  assert.equal(changed.body.line.words, "First words.");
  assert.deepEqual(changed.body.line.was.map((w: any) => w.words), ["Fisrt words."]);
  assert.equal((await bo.post({ do: "remove", id: "l1" })).status, 403, "only its author");
  const removed = await m.post({ do: "remove", id: "l1" });
  assert.equal(removed.status, 200);
  const [kept] = (await made.db.query(`select "words", "was", "names", "removed" from "lines_comments"`)).rows as any[];
  assert.deepEqual([kept.words, kept.was, kept.names, kept.removed !== null], [null, [], [], true]);
  const [line] = (await bo.get("rule=made-up-size")).body.lines;
  assert.deepEqual([line.words, line.was, typeof line.removed], [undefined, [], "string"]);
});

test("a removed person's lines stay, named as they were; what they had read goes with their account", async () => {
  const m = await someone("mallory", 99, "member");
  await m.post(say("l1", "Still here after I go."));
  await m.post({ do: "seen", rule: "made-up-size", at: new Date().toISOString() });
  const [row] = (await made.db.query(`select "id" from "lines_user" where "login" = 'mallory'`)).rows as { id: string }[];
  const ana = await someone("ana", 7);
  assert.equal((await ana.post({ do: "remove", id: row!.id }, PEOPLE)).status, 200);
  const [line] = (await ana.get("rule=made-up-size")).body.lines;
  assert.deepEqual([line.by, line.words], [{ kind: "person", id: "mallory", name: "mallory made-up" }, "Still here after I go."]);
  assert.deepEqual((await made.db.query(`select * from "lines_comments_seen"`)).rows, []);
});

test("lines land by polling: what changed since, and the time to ask from next", async () => {
  const m = await someone("mallory", 99, "member");
  const first = (await m.get(`landed=${encodeURIComponent(new Date(0).toISOString())}`)).body;
  assert.deepEqual(first.landed, []);
  await m.post(say("l1", "New."));
  const next = (await m.get(`landed=${encodeURIComponent(first.now)}`)).body;
  assert.deepEqual(next.landed, [{ on: { app: "lines", type: "rule", id: "made-up-size", label: "made-up-size" }, line: "l1" }]);
  assert.deepEqual((await m.get(`landed=${encodeURIComponent(next.now)}`)).body.landed, []);
});

test("a rule the owner deleted takes its lines with it; one turned off or undone keeps them", async () => {
  const m = await someone("mallory", 99, "member");
  await m.post(say("l1", "On a rule that goes."));
  await m.post({ ...say("l2", "On a rule that stays."), rule: "made-up-kept" });
  const at = (h: number) => `2026-12-17T0${h}:00:00-06:00`;
  const files = {
    "rules/yeses.json": JSON.stringify({ yeses: [{ kind: "accept", rule: "made-up-size", at: at(1) }, { kind: "delete", rule: "made-up-size", at: at(2) }, { kind: "delete", rule: "made-up-kept", at: at(3) }, { kind: "accept", rule: "made-up-kept", at: at(4) }] }),
    "rules/made-up-kept/rule.json": "{}",
  };
  assert.deepEqual(goneRules(files), ["made-up-size"]);
  assert.deepEqual(goneRules({ "rules/yeses.json": "not json" }), []);
  await forgetGone(() => made.pool as PeoplePool, files);
  assert.deepEqual(((await made.db.query(`select "id" from "lines_comments"`)).rows as any[]).map((r) => r.id), ["l2"]);
});

test("a visitor, an account that waits, another site's page, and what is not a line say and read nothing", async () => {
  assert.equal((await (await someone(null, 1)).get("rule=made-up-size")).status, 401);
  assert.equal((await (await someone(null, 1)).post(say("l1", "x"))).status, 401);
  const waits = await someone("eve-waits", 50);
  assert.equal((await waits.post(say("l1", "x"))).status, 403);
  const m = await someone("mallory", 99, "member");
  assert.equal((await m.post(say("l1", "x"), COMMENTS, "https://evil.example")).status, 403);
  for (const bad of [{}, { do: "say" }, say("a b", "x"), say("l1", ""), say("l1", "x".repeat(4001)), { ...say("l1", "x"), rule: "Not A Slug" }, { do: "seen", rule: "made-up-size", at: "never" }, { do: "nope", id: "l1" }]) assert.equal((await m.post(bad)).status, 400, JSON.stringify(bad).slice(0, 60));
  assert.equal((await m.get("rule=Not%20a%20rule")).status, 400);
  assert.deepEqual((await made.db.query(`select * from "lines_comments"`)).rows, []);
});
