// A GitHub handle can change hands: someone gives it up, and another takes it. GitHub's number never moves. So no one is the owner or an
// admin by a handle alone, the orchestrator's order of Dec 20, and the real owner of a copy from before that is never shut out by it.
// Better Auth over a real Postgres, GitHub made up. Ana is number 7. Whoever takes her handle is number 99.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { after, before, beforeEach, test } from "node:test";

import { PGlite } from "@electric-sql/pglite";
import { betterAuth } from "better-auth";
import { getMigrations } from "better-auth/db/migration";

import { silentPool } from "../test/silent-pool.ts";
import { hostedRoutes } from "./hosted.ts";
import { madeUpAuth, madeUpGitHub, CLIENT_SECRET } from "./made-up-auth.mjs";
import type { PeoplePool } from "./people.ts";
import { standInOwnerFile } from "./owner-file.ts";
import { forgetSettings, loadSettings, NUMBERS, saveFirst, saveOwner, settingsEnv, withSettings } from "./settings.ts";
import { type Auth, callback, type Env, ROUTES, signIn, signInOptions, who } from "./sign-in.ts";

const ADDRESS = "https://lines.example";
const VERCEL: Record<string, string | undefined> = {};
const ALWAYS = { BETTER_AUTH_URL: ADDRESS, BETTER_AUTH_SECRET: "a made-up Secret 4 the tests, long enough", LINES_GITHUB_CLIENT_ID: "Iv23made", LINES_GITHUB_CLIENT_SECRET: CLIENT_SECRET, LINES_RULES_REPO: "ana/rules", LINES_RULES_BRANCH: "main" };
Object.assign(VERCEL, ALWAYS);
const env: Env = settingsEnv(VERCEL as Env);
const SQL = readFileSync(new URL("./tables.sql", import.meta.url), "utf8");
let made: Awaited<ReturnType<typeof madeUpAuth>>;
let gitHub = madeUpGitHub();
const realFetch = globalThis.fetch;
before(async () => {
  made = await madeUpAuth({ betterAuth, getMigrations, PGlite, signInOptions }, env);
  for (const t of ["lines_settings", "lines_comments", "lines_comments_seen", "lines_drafts"]) await made.db.query(new RegExp(`create table if not exists "${t}"[^;]*;`).exec(SQL)![0]);
});
after(async () => {
  standInOwnerFile();
  globalThis.fetch = realFetch;
  await made.db.close();
});
beforeEach(async () => {
  for (const t of ["lines_comments", "lines_comments_seen", "lines_settings", "lines_session", "lines_account", "lines_user", "lines_verification", "lines_rate_limit"]) await made.db.query(`delete from "${t}"`);
  for (const k of Object.keys(VERCEL)) delete VERCEL[k];
  Object.assign(VERCEL, ALWAYS);
  forgetSettings();
  yeses = [];
  gitHub = madeUpGitHub();
  globalThis.fetch = (...a) => gitHub.fetch(...a);
});
const pool = () => made.pool as never;
/** Who the rules repo's yes was given by: packages/rules, as much of it as a press needs. It knows the owner by the handle alone. */
let yeses: { by: string; proved?: unknown }[] = [];
const give = async (_f: unknown, _a: unknown, given: { by: string }) => (yeses.push(given), { ok: true, files: {}, message: "made up" });
const rules = { convert: give, giveYes: give, githubRepo: () => ({ read: async () => ({ files: {}, at: "a" }), write: async () => ({ at: "b" }) }) };
const outsideOf = (owner: string | null) => ({ env, auth: () => made.auth as unknown as Auth, owner, ownerLines: null, pool: () => made.pool as PeoplePool });

/** A browser at this Lines. Every request reads the settings first, as the Brief's channel does. */
const browser = (owner: string | null) => {
  // This copy's config/owner.json names the owner this browser's server is built with.
  standInOwnerFile(owner);
  const jar = new Map<string, string>();
  const outside = outsideOf(owner);
  const ask = (path: string, init: RequestInit & { headers?: Record<string, string> } = {}) => new Request(ADDRESS + path, { ...init, headers: { cookie: [...jar].map(([k, v]) => `${k}=${v}`).join("; "), ...init.headers } });
  const take = (r: Response) => {
    for (const c of r.headers.getSetCookie()) jar.set(c.slice(0, c.indexOf("=")), c.slice(c.indexOf("=") + 1).split(";")[0] ?? "");
    return r;
  };
  const by = (handler: (r: Request) => Promise<Response>) => withSettings({ handler }, pool, VERCEL as Env).handler;
  const enters = async (login: string, id: number, create = false) => {
    Object.assign(gitHub.says, { login, id, name: login });
    await made.db.query(`delete from "lines_rate_limit"`);
    const r = take(await by((q) => signIn(q, outside))(ask(`${ROUTES.in}${create ? "?create" : ""}`, { headers: { "sec-fetch-site": "same-origin" } })));
    const to = new URL(r.headers.get("location")!);
    gitHub.challenge = to.searchParams.get("code_challenge")!;
    take(await by((q) => callback(q, outside))(ask(`${ROUTES.back}?code=good&state=${to.searchParams.get("state")}`)));
    return here();
  };
  const here = async () => (await (await by((q) => who(q, outside))(ask(ROUTES.who))).json()) as { handle: string | null; role?: string; toSet?: { setting: string; entry: string } };
  const call = async (method: string, path: string, body?: unknown) => {
    const route = hostedRoutes(rules as never, outside).find((r) => r.method === method && r.path === path.split("?")[0])!;
    const r = await by(route.handler)(ask(path, { method, ...(body ? { body: JSON.stringify(body), headers: { origin: ADDRESS, "content-type": "application/json" } } : {}) }));
    return { status: r.status, body: (await r.json()) as any };
  };
  return { enters, here, call };
};
const numbers = async () => JSON.parse(String((await made.db.query(`select "value" from "lines_settings" where "name" = $1`, [NUMBERS])).rows.map((r) => (r as { value: string }).value)[0] ?? "null"));
/** The copy as it stood before Dec 20, with the rows its sign-ins made: no number is kept. Then it is updated. */
const asBefore = async () => {
  await made.db.query(`delete from "lines_settings" where "name" = $1`, [NUMBERS]);
  forgetSettings();
};

/** The three ways a copy names an owner who came by GitHub, as each stood before Dec 20. */
const COPIES: { how: string; owner: string | null; set: () => Promise<unknown>; setting: string }[] = [
  { how: "kept by the setup page", owner: null, set: async () => (await loadSettings(pool(), VERCEL as Env), await saveFirst(pool(), VERCEL as Env, "LINES_OWNER_ACCOUNT", "ana")), setting: "LINES_OWNER_ACCOUNT" },
  { how: "LINES_ADMINS with the handle alone", owner: "ana", set: async () => void (VERCEL["LINES_ADMINS"] = "ana"), setting: "LINES_ADMINS" },
  { how: "config/owner.json alone", owner: "ana", set: async () => void (VERCEL["LINES_ADMINS"] = undefined), setting: "LINES_ADMINS" },
  { how: "LINES_ADMINS with the number", owner: "ana", set: async () => void (VERCEL["LINES_ADMINS"] = "ana:7"), setting: "" },
];

for (const { how, owner, set, setting } of COPIES) {
  test(`a copy from before, ${how}: its owner is the owner after the update, still signed in and signed in again, and whoever took the handle waits`, async () => {
    const ana = browser(owner);
    await ana.enters("ana", 7, true);
    await set();
    await asBefore();
    // The very session she had, at the first request after the update.
    assert.equal((await ana.here()).role, "owner");
    assert.equal((await browser(owner).enters("ana", 7)).role, "owner");
    // She gives the handle up, and someone takes it. They are someone new: they wait, and are told nothing of it.
    const taker = browser(owner);
    const { handle, role, toSet } = await taker.enters("ana", 99, true);
    assert.deepEqual([handle, role, toSet], ["ana", "waiting", undefined]);
    // With both here, she is still the owner, and they still wait, also after another read of everything.
    forgetSettings();
    assert.deepEqual([(await ana.here()).role, (await taker.here()).role], ["owner", "waiting"]);
    // The owner sees them in People as one who waits, and can take them off: they are not the owner's own account.
    const { people } = (await ana.call("GET", "/eve/v1/lines/people")).body;
    const them = people.find((p: any) => p.role === "waiting");
    assert.equal(people.length, 2);
    assert.equal((await ana.call("POST", "/eve/v1/lines/people", { do: "remove", id: them.id })).status, 200);
    assert.equal((await ana.here()).role, "owner");
  });

  if (setting)
    test(`a copy from before, ${how}, that cannot say whose the handle was: no one is the owner by it, and its owner is told the one setting that lets them in`, async () => {
      // Two have held it: she, and one who took it before the update.
      const [ana, taker] = [browser(owner), browser(owner)];
      await ana.enters("ana", 7, true);
      await set();
      await taker.enters("ana", 99, true);
      await asBefore();
      for (const [b, id] of [[ana, 7], [taker, 99]] as const) {
        const got = await b.here();
        assert.deepEqual([got.role, got.toSet], ["waiting", { setting, entry: `ana:${id}` }]);
      }
      // Only the one who runs this Lines can set it on Vercel.
      VERCEL[setting] = "ana:7";
      assert.deepEqual([(await ana.here()).role, (await taker.here()).role], ["owner", "waiting"]);
      assert.equal((await taker.here()).toSet, undefined);

      // None has: the first who comes with the handle is no one yet, with no Create pressed, and is told the same.
      for (const t of ["lines_session", "lines_account", "lines_user"]) await made.db.query(`delete from "${t}"`);
      delete VERCEL["LINES_OWNER_ACCOUNT"];
      await set();
      await asBefore();
      const first = await browser(owner).enters("ana", 99);
      assert.deepEqual([first.role, first.toSet], ["waiting", { setting, entry: "ana:99" }]);
      assert.deepEqual(await numbers(), {}, "who signs in next says nothing of whose it was");
    });
}

test("the owner gave the handle up before the update, and only whoever took it has it on a row: the claim was made before that account was, so they are no one", async () => {
  const ana = browser(null);
  await ana.enters("ana", 7, true);
  await COPIES[0]!.set();
  await made.db.query(`update "lines_settings" set "at" = now() - interval '2 days' where "name" = 'LINES_OWNER_ACCOUNT'`);
  await made.db.query(`update "lines_user" set "createdAt" = now() - interval '2 days', "login" = 'ana-new'`);
  const taker = browser(null);
  await taker.enters("ana", 99, true);
  await asBefore();
  assert.equal((await taker.here()).role, "waiting");
  assert.deepEqual(await numbers(), {});
});

test("a copy set up now keeps the number at the claim, with the owner, by one statement: the first alone, and no one after by the handle", async () => {
  await loadSettings(pool(), VERCEL as Env);
  const both = await Promise.all([saveOwner(pool(), VERCEL as Env, "Ana", "7"), saveOwner(pool(), VERCEL as Env, "bo", "8")]);
  assert.equal(both.filter(Boolean).length, 1);
  assert.equal(Object.keys(await numbers()).length, 1, "only who won has a number kept");
  const [login, id] = both[0] ? (["Ana", 7] as const) : (["bo", 8] as const);
  assert.equal((await browser(null).enters(login, id)).role, undefined, "no account is made without Create, as before");
  assert.equal((await browser(null).enters(login, id, true)).role, "owner");
  assert.equal((await browser(null).enters(login, 99, true)).role, "waiting");
});

test("an admin named by a handle is held to the number too: the one who was here stays an admin, and whoever took it waits", async () => {
  VERCEL["LINES_ADMINS"] = "ana:7, bo";
  const bo = browser("ana");
  await bo.enters("bo", 8, true);
  await asBefore();
  assert.equal((await bo.here()).role, "admin");
  assert.equal((await browser("ana").enters("bo", 98, true)).role, "waiting");
  // One named after the update with no number is no one yet, and is told what to ask for. With it, they are in.
  VERCEL["LINES_ADMINS"] = "ana:7, bo, cy";
  const cy = browser("ana");
  assert.deepEqual((await cy.enters("cy", 9)).toSet, { setting: "LINES_ADMINS", entry: "cy:9" });
  VERCEL["LINES_ADMINS"] = "ana:7, bo, cy:9";
  assert.equal((await cy.here()).role, "admin");
});

test("one who took the owner's handle and was made an admin gives no yes in it; the owner does, and an admin by number is left to packages/rules", async () => {
  VERCEL["LINES_ADMINS"] = "ana:7, bo:8";
  const [ana, taker, bo] = [browser("ana"), browser("ana"), browser("ana")];
  await ana.enters("ana", 7);
  await taker.enters("ana", 99, true);
  await bo.enters("bo", 8);
  await made.db.query(`update "lines_user" set "role" = 'admin' where "githubId" = '99'`);
  assert.equal((await taker.here()).role, "admin");
  for (const press of [{ do: "off", rule: "stale" }, { do: "convert", rule: { id: "stale" }, labels: {} }]) {
    const no = await taker.call("POST", "/eve/v1/lines/rules", press);
    assert.deepEqual([no.status, yeses.length], [403, 0]);
    assert.match(no.body.why, /not known here as theirs/);
  }
  assert.equal((await ana.call("POST", "/eve/v1/lines/rules", { do: "off", rule: "stale" })).status, 200);
  assert.equal((await bo.call("POST", "/eve/v1/lines/rules", { do: "off", rule: "stale" })).status, 200);
  assert.deepEqual(yeses.map((y) => [y.by, y.proved]), [["ana", true], ["bo", true]]);
});

test("whoever took a handle changes and removes none of the older person's comments, and the older person still may", async () => {
  VERCEL["LINES_ADMINS"] = "boss:1";
  const bo = browser("boss");
  await bo.enters("bo", 8, true);
  await made.db.query(`update "lines_user" set "role" = 'member'`);
  const say = (id: string, words = "Made up.") => ({ do: "say", id, rule: "stale", words, names: [] });
  const AT = "/eve/v1/lines/comments";
  assert.equal((await bo.call("POST", AT, say("new"))).body.line.mine, true);
  // Two from before: his, and one under the same handle from before he had an account, so by someone else.
  await made.db.query(`insert into "lines_comments" ("id", "rule", "by", "words", "names", "was", "at") values ('old', 'stale', $1, '"Old."', '[]', '[]', now()), ('older', 'stale', $1, '"Older."', '[]', '[]', now() - interval '9 days')`, [JSON.stringify({ kind: "person", id: "bo", name: "bo" })]);
  await asBefore();
  const taker = browser("boss");
  await taker.enters("bo", 98, true);
  await made.db.query(`update "lines_user" set "role" = 'member'`);
  const mine = async (b: typeof bo) => Object.fromEntries((await b.call("GET", `${AT}?rule=stale`)).body.lines.map((l: any) => [l.id, l.mine]));
  assert.deepEqual([await mine(bo), await mine(taker)], [{ new: true, old: true, older: false }, { new: false, old: false, older: false }]);
  for (const id of ["new", "old", "older"]) {
    assert.equal((await taker.call("POST", AT, { do: "remove", id })).status, 403, id);
    assert.equal((await taker.call("POST", AT, { do: "change", id, words: "Mine now.", names: [] })).status, 403, id);
  }
  assert.equal((await bo.call("POST", AT, { do: "change", id: "old", words: "Mended.", names: [] })).status, 200);
  // The number is kept and never sent.
  assert.ok(!JSON.stringify((await bo.call("GET", `${AT}?rule=stale`)).body).includes('"of"'));
});

test("the database goes silent as a copy from before gives its comments their numbers: it is not marked done, and the next read finishes it", async () => {
  const of = async () => ((await made.db.query(`select "id", "by" ->> 'of' as "of" from "lines_comments" order by "id"`)).rows as { id: string; of: string | null }[]).map((r) => [r.id, r.of]);
  for (const done of [true, false]) {
    for (const t of ["lines_comments", "lines_settings", "lines_session", "lines_account", "lines_user"]) await made.db.query(`delete from "${t}"`);
    await browser("ana").enters("ana", 7, true);
    VERCEL["LINES_ADMINS"] = "ana";
    for (const id of ["c1", "c2"]) await made.db.query(`insert into "lines_comments" ("id", "rule", "by", "words", "names", "was") values ($1, 'stale', '{"kind":"person","id":"ana","name":"ana"}', '"Made up."', '[]', '[]')`, [id]);
    await asBefore();
    const silent = silentPool(made.pool as never, { at: /^update "lines_comments"/, done, times: 1 });
    await assert.rejects(loadSettings(silent as never, VERCEL as Env), /Query read timeout/);
    assert.deepEqual([await numbers(), await of()], [null, done ? [["c1", "7"], ["c2", "7"]] : [["c1", null], ["c2", null]]]);
    // The next read is the next request's, and does not wait for the 30 seconds a good read lasts.
    await loadSettings(silent as never, VERCEL as Env);
    assert.deepEqual([await numbers(), await of(), silent.lost], [{ ana: "7" }, [["c1", "7"], ["c2", "7"]], 1]);
    // Once: it asks for no comment again.
    forgetSettings();
    silent.asked.length = 0;
    await loadSettings(silent as never, VERCEL as Env);
    assert.equal(silent.asked.filter((sql) => sql.includes("lines_comments")).length, 0);
  }
});

test("a copy from before comments has no such table, and its numbers are kept all the same", async () => {
  await browser("ana").enters("ana", 7, true);
  VERCEL["LINES_ADMINS"] = "ana";
  await asBefore();
  const none = { query: async (sql: string, values: unknown[] = []) => (sql.startsWith(`update "lines_comments"`) ? Promise.reject(Object.assign(new Error('relation "lines_comments" does not exist'), { code: "42P01" })) : (made.pool as unknown as PeoplePool).query(sql, values)) };
  await loadSettings(none as never, VERCEL as Env);
  assert.deepEqual(await numbers(), { ana: "7" });
});
