// Who a key's call is from, Phase J: through the real key plugin, with Lines' own settings, over a real Postgres. The person, their role
// and the key are read on every call. Every name is made up.
import assert from "node:assert/strict";
import { after, before, beforeEach, test } from "node:test";

import { apiKey } from "@better-auth/api-key";
import { PGlite } from "@electric-sql/pglite";
import { betterAuth } from "better-auth";
import { getMigrations } from "better-auth/db/migration";

import { KEY_MCP_PATH, MCP_PATH } from "./agent-access.ts";
import { keyApi, keyCaller, keyCallerAt, keyCallerDeps, type KeyDeps, keyOf, SMALL_READ_MS } from "./agent-key.ts";
import { KEY_TABLE } from "./agent-plugins.ts";
import { CLIENT_SECRET, madeUpAuth } from "./made-up-auth.mjs";
import type { PeoplePool } from "./people.ts";
import { type Env, signInOptions } from "./sign-in.ts";

const ADDRESS = "https://lines.example";
const ENV: Env = { BETTER_AUTH_URL: ADDRESS, BETTER_AUTH_SECRET: "a made-up Secret 4 the tests, long enough", LINES_GITHUB_CLIENT_ID: "Iv23made", LINES_GITHUB_CLIENT_SECRET: CLIENT_SECRET, LINES_ADMINS: "ana:7,bo:8,cy@example.com" };
let made: Awaited<ReturnType<typeof madeUpAuth>>;
const outside = { env: ENV, auth: () => made.auth, owner: "ana", pool: () => made.pool as PeoplePool };
before(async () => {
  made = await madeUpAuth({ betterAuth, getMigrations, PGlite, signInOptions }, ENV, { apiKey });
});
after(async () => made.db.close());
beforeEach(async () => {
  await made.db.query(`delete from "${KEY_TABLE}"`);
  await made.db.query(`delete from "lines_user"`);
  await made.db.query(`insert into "lines_user" ("id", "name", "email", "emailVerified", "login", "githubId", "role") values ('mal', 'Mallory M', '99@users.noreply.github.com', true, 'mallory', '99', 'member'), ('ana', 'Ana', '7@users.noreply.github.com', true, 'ana', '7', null), ('cy', 'Cy', 'cy@example.com', true, null, null, null)`);
});
const make = async (userId = "mal", name = "Claude Code, laptop") => keyApi(outside)!.createApiKey({ body: { userId, name } });
const ask = (authorization?: string, more: Record<string, string> = {}) => new Request(ADDRESS + KEY_MCP_PATH, { method: "POST", headers: { ...(authorization === undefined ? {} : { authorization }), ...more } });
const who = (request: Request, deps = keyCallerDeps(outside)!) => keyCaller(request, outside, deps);
/** The word where no one is let in, or their handle. Where it is a word, keyCaller lets no one in for the same request. */
const word = async (request: Request, deps: KeyDeps = keyCallerDeps(outside)!) => {
  const got = await keyCallerAt(request, outside, deps);
  if (typeof got !== "string") return got.handle;
  assert.equal(await who(request, deps), null);
  return got;
};
/** The one pool that the plugin and Lines both ask, made to say this to every question, for as long as `during` takes. Gives what it was asked by Lines. */
async function saying(says: (sql: string) => Promise<never> | undefined, during: (asked: string[]) => Promise<void>) {
  const pool = made.pool as unknown as { query: (sql: string, values?: unknown[]) => Promise<unknown>; connect: () => Promise<unknown> };
  const [query, connect] = [pool.query, pool.connect];
  const asked: string[] = [];
  pool.query = (sql, values) => (asked.push(sql), says(sql) ?? query(sql, values));
  pool.connect = async () => ({ query: (sql: string, values?: unknown[]) => says(sql) ?? query(sql, values), release() {} });
  try {
    await during(asked);
  } finally {
    Object.assign(pool, { query, connect });
  }
}
const SMALL = "select 1";

test("the key address is its own, and not under the one that offers sign-in", () => {
  assert.equal(KEY_MCP_PATH, "/eve/v1/mcp-key");
  assert.ok(!KEY_MCP_PATH.startsWith(`${MCP_PATH}/`));
});

test("a good key is its person, their role, and the application by its name; the owner and one named by email too", async () => {
  const k = await make();
  assert.deepEqual(await who(ask(`Bearer ${k.key}`)), { userId: "mal", handle: "mallory", role: "member", keyId: k.id, name: "Claude Code, laptop" });
  assert.equal((await who(ask(`bearer ${k.key}`)))?.keyId, k.id, "the word Bearer in any letters, as the header's rule has it");
  assert.equal((await who(ask(`Bearer ${(await make("ana")).key}`)))?.role, "owner");
  assert.equal((await who(ask(`Bearer ${(await make("cy")).key}`)))?.role, "admin");
});

test("one named by email alone who did not prove the address is refused; an owner kept by LINES_OWNER_ACCOUNT is the owner either way", async () => {
  const { key } = await make("cy");
  const asOwner = { ...outside, env: { ...ENV, LINES_OWNER_ACCOUNT: "lines:cy Cy" } };
  assert.equal((await keyCaller(ask(`Bearer ${key}`), asOwner, keyCallerDeps(outside)!))?.role, "owner");
  await made.db.query(`update "lines_user" set "emailVerified" = false where "id" = 'cy'`);
  assert.equal(await who(ask(`Bearer ${key}`)), null);
  assert.equal((await keyCaller(ask(`Bearer ${key}`), asOwner, keyCallerDeps(outside)!))?.role, "owner");
});

test("a key that is ended is out on the next call", async () => {
  const k = await make();
  const other = await make("mal", "Nightly script");
  assert.ok(await who(ask(`Bearer ${k.key}`)));
  await made.db.query(`update "${KEY_TABLE}" set "enabled" = false where "id" = $1`, [k.id]);
  assert.equal(await who(ask(`Bearer ${k.key}`)), null);
  assert.ok(await who(ask(`Bearer ${other.key}`)), "and no other");
});

test("a person taken off is out on the next call; one set back to waiting too, and in again when they are let in again", async () => {
  const k = await make();
  await made.db.query(`update "lines_user" set "role" = null where "id" = 'mal'`);
  assert.equal(await who(ask(`Bearer ${k.key}`)), null);
  await made.db.query(`update "lines_user" set "role" = 'admin' where "id" = 'mal'`);
  assert.equal((await who(ask(`Bearer ${k.key}`)))?.role, "admin", "their role as it is now");
  await made.db.query(`delete from "lines_user" where "id" = 'mal'`);
  assert.equal(await who(ask(`Bearer ${k.key}`)), null);
});

test("a key counts in the Authorization header alone, whole, and what is not shaped like one never reaches the database", async () => {
  const { key } = await make();
  const silent = { pool: () => assert.fail("asked"), check: async () => assert.fail("checked") } as never;
  for (const request of [ask(), ask(key), ask("Bearer"), ask("Bearer "), ask(`Basic ${key}`), ask(`Bearer ${key}x`), ask(`Bearer ${key} ${key}`), ask(`Bearer ${"x".repeat(1_000_000)}`), ask(undefined, { "x-api-key": key }), ask(undefined, { cookie: `lines.session_token=${key}` }), new Request(`${ADDRESS}${KEY_MCP_PATH}?key=${key}`, { method: "POST" })]) {
    assert.equal(keyOf(request), null);
    assert.equal(await word(request, silent), "ended");
  }
});

test("a key that is none of this Lines', a database that does not answer, and no plugin each give null, never a throw", async () => {
  const k = await make();
  assert.equal(await who(ask(`Bearer lines_${"a".repeat(64)}`)), null);
  const deps = keyCallerDeps(outside)!;
  const down = { query: async () => Promise.reject(new Error("no database")) } as unknown as PeoplePool;
  assert.equal(await who(ask(`Bearer ${k.key}`), { ...deps, pool: () => down }), null);
  assert.equal(await who(ask(`Bearer ${k.key}`), { ...deps, check: async () => Promise.reject(new Error("no database")) }), null);
  assert.equal(keyCallerDeps({ ...outside, auth: () => null }), null);
  assert.equal(keyCallerDeps({ ...outside, auth: () => { throw new Error("no database"); } }), null);
  assert.equal(keyCallerDeps({ ...outside, auth: () => ({ ...made.auth, api: {} }) as never }), null, "made without the plugin");
  assert.ok(await who(ask(`Bearer ${k.key}`)), "and a good one still works");
});

// The plugin catches a database's error itself, and says of it what it says of a bad key: so the words are asked of the real one.
for (const [how, error] of [
  ["cannot be reached", Object.assign(new Error("connect ECONNREFUSED 192.0.2.1:5432"), { code: "ECONNREFUSED" })],
  ["takes no connection in time", new Error("timeout exceeded when trying to connect")],
  ["is shutting down", Object.assign(new Error("terminating connection due to administrator command"), { code: "57P01" })],
] as const)
  test(`a database that ${how} is "unread" for a good key, a bad one and an ended one alike, and keyCaller lets none in`, async () => {
    const [good, ended] = [await make(), await make("mal", "Nightly script")];
    await made.db.query(`update "${KEY_TABLE}" set "enabled" = false where "id" = $1`, [ended.id]);
    const keys = [good.key, `lines_${"a".repeat(64)}`, ended.key];
    await saying(() => Promise.reject(error), async () => {
      for (const key of keys) assert.equal(await word(ask(`Bearer ${key}`)), "unread");
      assert.equal(await word(ask("Bearer none-of-its-shape")), "ended", "and one that is no key asked nothing");
    });
    assert.deepEqual([await word(ask(`Bearer ${keys[0]}`)), await word(ask(`Bearer ${keys[1]}`)), await word(ask(`Bearer ${keys[2]}`))], ["mallory", "ended", "ended"], "once it answers, each is told as it is");
  });

test("the small read is one, and only for a key the plugin says is not valid; a good key asks the database no more than it did", async () => {
  const { key } = await make();
  await saying(() => undefined, async (asked) => {
    assert.equal(await word(ask(`Bearer ${key}`)), "mallory");
    assert.equal(asked.filter((sql) => sql === SMALL).length, 0);
    assert.equal(await keyCallerAt(ask(`Bearer lines_${"a".repeat(64)}`), outside, keyCallerDeps(outside)!), "ended");
    assert.equal(asked.filter((sql) => sql === SMALL).length, 1);
  });
});

test("whatever goes wrong before Lines has looked is \"unread\", the database's fault or not: an application throws a key away at \"ended\"", async () => {
  const { key } = await make();
  const deps = keyCallerDeps(outside)!;
  assert.equal(await word(ask(`Bearer ${key}`), { ...deps, check: async () => Promise.reject(new TypeError("a fault of ours")) }), "unread");
  assert.equal(await word(ask(`Bearer ${key}`), { ...deps, pool: () => { throw new Error("DATABASE_URL is not set"); } }), "unread");
  const noColumn = Object.assign(new Error('column "role" does not exist'), { code: "42703" });
  await saying((sql) => (/from "lines_user"/.test(sql) ? Promise.reject(noColumn) : undefined), async () => assert.equal(await word(ask(`Bearer ${key}`)), "unread", "an error, where its person is read"));
  // Inside the plugin a fault looks as a bad key does, and the database answers the small read. It was noted at the plugin's own question.
  const noTable = Object.assign(new Error('relation "lines_api_key" does not exist'), { code: "42P01" });
  await saying((sql) => (sql.includes(KEY_TABLE) ? Promise.reject(noTable) : undefined), async () => assert.equal(await word(ask(`Bearer ${key}`)), "unread"));
});

test("a database that goes silent after the plugin's question is \"unread\" too, and so is one that comes back before the small read", async () => {
  const { key } = await make();
  const gone = Object.assign(new Error("read ECONNRESET"), { code: "ECONNRESET" });
  await saying((sql) => (/from "lines_user"/.test(sql) ? Promise.reject(gone) : undefined), async () => assert.equal(await word(ask(`Bearer ${key}`)), "unread"));
  await saying((sql) => (sql === SMALL ? undefined : Promise.reject(gone)), async () => assert.equal(await word(ask(`Bearer ${key}`)), "unread"));
});

// With a limit on the test itself, so a small read with none fails here and does not hold the run.
test("a small read that is never answered is given up in its own time, and that is \"unread\"", { timeout: 5_000 }, async () => {
  const deps = { ...keyCallerDeps(outside)!, most: 30 };
  await saying((sql) => (sql === SMALL ? new Promise<never>(() => {}) : undefined), async () => {
    const since = performance.now();
    assert.equal(await keyCallerAt(ask(`Bearer lines_${"a".repeat(64)}`), outside, deps), "unread");
    assert.ok(performance.now() - since < SMALL_READ_MS, "by the limit it was given");
  });
  assert.ok(10_000 + SMALL_READ_MS < 15_000, "with the pool's own 10 seconds before it, a caller hears within 15");
});
