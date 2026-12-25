// People: who has an account, the owner's yes and no, and what each ends. Better Auth itself, over a real Postgres in memory.
import assert from "node:assert/strict";
import { after, before, beforeEach, test } from "node:test";

import { PGlite } from "@electric-sql/pglite";
import { betterAuth } from "better-auth";
import { getMigrations } from "better-auth/db/migration";

import { hostedRoutes } from "./hosted.ts";
import { madeUpAuth, madeUpGitHub, CLIENT_SECRET } from "./made-up-auth.mjs";
import { PEOPLE, type PeoplePool } from "./people.ts";
import { NO_ANSWER } from "./no-answer.ts";
import { account, callback, type Env, ROUTES, signIn, signInOptions } from "./sign-in.ts";

const ADDRESS = "https://lines.example";
const ENV: Env = { BETTER_AUTH_URL: ADDRESS, BETTER_AUTH_SECRET: "a made-up Secret 4 the tests, long enough", LINES_GITHUB_CLIENT_ID: "Iv23made", LINES_GITHUB_CLIENT_SECRET: CLIENT_SECRET, LINES_ADMINS: "ana:7,bo:8" };
let made: Awaited<ReturnType<typeof madeUpAuth>>;
let gitHub = madeUpGitHub();
let down = false;
const realFetch = globalThis.fetch;
before(async () => {
  made = await madeUpAuth({ betterAuth, getMigrations, PGlite, signInOptions }, ENV);
});
after(async () => {
  globalThis.fetch = realFetch;
  await made.db.close();
});
beforeEach(async () => {
  for (const t of ["lines_session", "lines_account", "lines_user", "lines_verification", "lines_rate_limit"]) await made.db.query(`delete from "${t}"`);
  gitHub = madeUpGitHub();
  down = false;
  globalThis.fetch = (...a) => gitHub.fetch(...a);
});
const outside = { env: ENV, auth: () => made.auth, owner: "ana" };
const pool = (): PeoplePool => {
  if (down) throw Object.assign(new Error("no database"), { code: "ECONNREFUSED" });
  return made.pool as PeoplePool;
};
const routes = hostedRoutes({} as never, { ...outside, pool });

/** A browser with someone signed in, or no one. */
const someone = async (login: string | null, id = 1, how: "create" | "in" = "create") => {
  const jar = new Map<string, string>();
  const ask = (path: string, init: RequestInit & { headers?: Record<string, string> } = {}) => new Request(ADDRESS + path, { ...init, headers: { cookie: [...jar].map(([k, v]) => `${k}=${v}`).join("; "), "x-forwarded-for": `203.0.113.${id}`, ...init.headers } });
  const take = (r: Response) => {
    for (const c of r.headers.getSetCookie()) jar.set(c.slice(0, c.indexOf("=")), c.slice(c.indexOf("=") + 1).split(";")[0] ?? "");
    return r;
  };
  if (login) {
    Object.assign(gitHub.says, { login, id, name: `${login} of Lines`, email: `${login}@example.com` });
    const to = new URL(take(await signIn(ask(`${ROUTES.in}${how === "create" ? "?create" : ""}`, { headers: { "sec-fetch-site": "same-origin" } }), outside)).headers.get("location")!);
    gitHub.challenge = to.searchParams.get("code_challenge")!;
    take(await callback(ask(`${ROUTES.back}?code=good&state=${to.searchParams.get("state")}`), outside));
  }
  const call = async (method: "GET" | "POST", body?: unknown, origin = ADDRESS) => {
    const r = await routes.find((x) => x.method === method && x.path === PEOPLE)!.handler(ask(PEOPLE, { method, ...(method === "POST" ? { headers: { origin }, body: JSON.stringify(body) } : {}) }));
    return { status: r.status, body: (await r.json()) as { people?: { id: string; login: string; name: string; email?: string | null; role: string; named: boolean }[]; why?: string } };
  };
  return { call, role: async () => { const a = await account(ask("/"), outside); return a === NO_ANSWER ? a : (a?.role ?? null); } };
};
const idOf = async (login: string) => String((await made.rows("lines_user")).find((u) => u.login === login)?.id);

test("the owner sees everyone: who is in, how, and who waits", async () => {
  const ana = await someone("ana", 7);
  await someone("mallory", 99);
  const { status, body } = await ana.call("GET");
  assert.equal(status, 200);
  assert.deepEqual(body.people!.map(({ login, name, role, named }) => [login, name, role, named]), [["ana", "ana of Lines", "owner", true], ["mallory", "mallory of Lines", "waiting", false]]);
  assert.deepEqual(Object.keys(body.people![0]!).sort(), ["email", "id", "login", "name", "named", "role", "since", "ways"]);
  // How each may come in, and since when: never an address.
  assert.deepEqual(body.people!.map((p) => ((p as unknown as Record<string, unknown>)["ways"] as { way: string; at: string }[]).map((w) => [w.way, Object.keys(w).sort().join(), Number.isNaN(Date.parse(w.at))])), [[["github", "at,way", false]], [["github", "at,way", false]]]);
  // A GitHub account's address is GitHub's own, which reaches no one: it is not shown.
  assert.deepEqual(body.people!.map((p) => p["email"]), [null, null]);
});

test("a yes lets them in at once, as what it says, and can be changed", async () => {
  const ana = await someone("ana", 7);
  const m = await someone("mallory", 99);
  assert.equal(await m.role(), "waiting");
  for (const role of ["member", "admin", "member"] as const) {
    const { status, body } = await ana.call("POST", { do: role, id: await idOf("mallory") });
    assert.deepEqual([status, body.people!.find((p) => p.login === "mallory")!.role, await m.role()], [200, role, role]);
  }
});

test("a no, or Remove, deletes the row, ends every session, and drops the GitHub token", async () => {
  const ana = await someone("ana", 7);
  const m = await someone("mallory", 99);
  const id = await idOf("mallory");
  await ana.call("POST", { do: "member", id });
  assert.equal(await m.role(), "member");
  const { status, body } = await ana.call("POST", { do: "remove", id });
  assert.deepEqual([status, body.people!.map((p) => p.login), await m.role()], [200, ["ana"], null]);
  for (const t of ["lines_user", "lines_session", "lines_account"]) assert.equal((await made.rows(t)).length, 1, t);
  // They may ask again, and wait again.
  assert.equal(await (await someone("mallory", 99)).role(), "waiting");
  assert.equal((await ana.call("POST", { do: "member", id })).status, 404);
});

test("no one but the owner sees anyone or says yes: not a visitor, one who waits, a member, or an admin", async () => {
  const ana = await someone("ana", 7);
  const m = await someone("mallory", 99);
  const id = await idOf("mallory");
  const refused = async (who: Awaited<ReturnType<typeof someone>>, want: number, what: string) => {
    for (const got of [await who.call("GET"), await who.call("POST", { do: "admin", id }), await who.call("POST", { do: "remove", id })]) assert.deepEqual([got.status, got.body.people], [want, undefined], what);
  };
  await refused(await someone(null), 401, "a visitor");
  await refused(m, 403, "one who waits");
  for (const role of ["member", "admin"]) {
    await ana.call("POST", { do: role, id });
    await refused(m, 403, role);
  }
  await refused(await someone("bo", 8, "in"), 403, "an admin by LINES_ADMINS");
  assert.equal(await m.role(), "admin");
});

test("the role of someone LINES_ADMINS names is not changed here, and the owner's own account is neither changed nor removed; the other is removed", async () => {
  const ana = await someone("ana", 7);
  await someone("bo", 8, "in");
  for (const what of ["member", "remove"]) {
    const { status, body } = await ana.call("POST", { do: what, id: await idOf("ana") });
    assert.deepEqual([status, body.why], [409, "That is the owner's own account. It is not removed or changed here. Nothing changed."]);
  }
  const { status, body } = await ana.call("POST", { do: "member", id: await idOf("bo") });
  assert.deepEqual([status, body.why], [409, "bo is in by LINES_ADMINS, which is changed on Vercel. Nothing changed."]);
  // Their account may go, Phase K: it may be the owner's own second one.
  const gone = await ana.call("POST", { do: "remove", id: await idOf("bo") });
  assert.deepEqual([gone.status, gone.body.people?.map((p) => p.login)], [200, ["ana"]]);
  assert.equal(await ana.role(), "owner");
});

test("a press from another site, or one that is none, changes nothing", async () => {
  const ana = await someone("ana", 7);
  const m = await someone("mallory", 99);
  const id = await idOf("mallory");
  assert.equal((await ana.call("POST", { do: "admin", id }, "https://evil.example")).status, 403);
  for (const bad of [{}, { do: "admin" }, { do: "owner", id }, { do: "admin", id: "" }, { do: "admin", id: [id] }, { do: "remove", id: "' or 1=1 --" }, [], "x"]) assert.equal((await ana.call("POST", bad)).status, 400, JSON.stringify(bad));
  assert.equal(await m.role(), "waiting");
});

test("with no database, it says so and does nothing", async () => {
  const ana = await someone("ana", 7);
  down = true;
  for (const got of [await ana.call("GET"), await ana.call("POST", { do: "admin", id: "12345678" })]) assert.deepEqual([got.status, got.body.why], [503, "This Lines could not reach its database. Look again before you press again."]);
});
