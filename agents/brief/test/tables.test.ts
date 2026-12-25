// D1: a deploy makes Lines' tables itself, on its first boot, from tables.sql. No one runs SQL by hand.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createServer, type AddressInfo } from "node:net";
import { test, type TestContext } from "node:test";

import pg from "pg";

import "./agent-imports.ts";

import { gaveNoAnswer } from "../../../apps/workbench/server/no-answer.ts";
// @ts-expect-error A script, with no types of its own.
const { postgresHere, WHO } = await import("../scripts/postgres-here.mjs");
// @ts-expect-error A script, with no types of its own.
const { copyOf, FROM, INTO } = await import("../scripts/tables-sql.mjs");
const { connectTo, thePool } = await import("../agent/lib/store.ts");
const { makeLinesTables, once, RETRY_MS, statementsOf, TABLES_HASH, TABLES_MS, TABLES_TABLE, tablesFirst } = await import("../agent/lib/tables.ts");
const { TABLES_SQL } = await import("../agent/lib/tables-sql.generated.ts");

const SQL = readFileSync(new URL("../tables.sql", import.meta.url), "utf8");

/** Every table and index tables.sql makes, by name. */
const NAMES = [...SQL.matchAll(/create (?:unique )?(?:table|index) if not exists "?(\w+)"?/gi)].map((m) => m[1]!);

async function fresh(t: TestContext): Promise<{ url: string; opened: () => number }> {
  const here = await postgresHere();
  t.after(() => here.close());
  return here;
}

test("the build carries tables.sql word for word", () => {
  assert.equal(readFileSync(INTO, "utf8").replace(/\r\n/g, "\n"), copyOf(readFileSync(FROM, "utf8")), "run node agents/brief/scripts/tables-sql.mjs");
  assert.equal(TABLES_SQL, SQL.replace(/\r\n/g, "\n"));
  assert.ok(NAMES.length >= 20, `${NAMES.length} tables and indexes`);
});

test("a fresh database gets every table at its first question, with no one running tables.sql", async (t) => {
  const { url } = await fresh(t);
  const pool = thePool({ VERCEL_ENV: "production", DATABASE_URL: url });
  // The first question a deploy asks, by the pool's own query, which connects by callback.
  const { rows } = await pool.query("SELECT count(*)::int AS n FROM lines_user");
  assert.deepEqual(rows, [{ n: 0 }]);
  for (const name of NAMES) assert.equal((await pool.query("SELECT to_regclass($1) IS NOT NULL AS there", [`"${name}"`])).rows[0].there, true, name);
  assert.deepEqual((await pool.query("SELECT hash FROM lines_tables")).rows, [{ hash: TABLES_HASH }]);
});

test("by connect as well, as Better Auth asks, and by the store's own driver", async (t) => {
  const { url } = await fresh(t);
  const client = await thePool({ VERCEL_ENV: "production", DATABASE_URL: url }).connect();
  try {
    assert.equal((await client.query("SELECT to_regclass('lines_session') IS NOT NULL AS there")).rows[0].there, true);
  } finally {
    client.release();
  }
  const other = await fresh(t);
  await (await connectTo(other.url)).query("SELECT 1 FROM lines_briefs");
});

/** A database that records what it is asked, and answers as one whose tables are, or are not, made by `made`. */
function recording(made: string | null) {
  const asked: string[] = [];
  const together: string[][] = [];
  return {
    asked,
    together,
    db: {
      async query(text: string, params?: unknown[]) {
        asked.push(text);
        if (/to_regclass\('lines_tables'\)/.test(text)) return { rows: [{ there: made !== null }] };
        if (/FROM lines_tables WHERE hash/.test(text)) return { rows: params?.[0] === made ? [{ one: 1 }] : [] };
        return { rows: [] };
      },
      async inOne(statements: readonly (readonly [string, unknown[]?])[]) {
        together.push(statements.map(([text]) => text));
      },
    },
  };
}

test("a database made by this very tables.sql is asked one question and changed in nothing", async () => {
  const { db, asked, together } = recording(TABLES_HASH);
  assert.equal(await makeLinesTables(db), "there");
  assert.equal(together.length, 0);
  assert.ok(asked.every((text) => /^SELECT/.test(text)), "only questions");
});

test("a new tables.sql runs once, whole, in one transaction, after the lock a second copy waits on", async () => {
  const { db, together } = recording("an older tables.sql");
  assert.equal(await makeLinesTables(db), "made");
  assert.equal(together.length, 1);
  const [all] = together as [string[]];
  assert.match(all[0]!, /^SELECT pg_advisory_xact_lock\(\d+\)$/, "the lock comes first");
  assert.deepEqual(all.slice(1, -2), statementsOf(TABLES_SQL), "then every statement, in order");
  assert.equal(all.at(-2), TABLES_TABLE);
  assert.match(all.at(-1)!, /^INSERT INTO lines_tables \(hash\) VALUES \(\$1\) ON CONFLICT \(hash\) DO NOTHING$/);
  // tables.sql never names lines_tables: it records which tables.sql made the rest.
  assert.ok(!/lines_tables/.test(SQL));
});

/** The indexes there are today, each looked at: every table was small, or new, when its index was first made. */
const INDEXES = `
  lines_calls_at lines_session_userId_idx lines_account_userId_idx lines_account_email lines_account_one_email
  lines_verification_identifier_idx lines_races_one lines_races_started lines_comments_rule lines_comments_touched
  lines_oauth_client_userId_idx lines_oauth_client_resource_clientId_idx lines_oauth_client_resource_resourceId_idx
  lines_oauth_refresh_token_clientId_idx lines_oauth_refresh_token_sessionId_idx lines_oauth_refresh_token_userId_idx
  lines_oauth_refresh_token_authorizationCodeId_idx lines_oauth_access_token_clientId_idx lines_oauth_access_token_sessionId_idx
  lines_oauth_access_token_userId_idx lines_oauth_access_token_authorizationCodeId_idx lines_oauth_access_token_refreshId_idx
  lines_oauth_consent_clientId_idx lines_oauth_consent_userId_idx lines_oauth_client_resource_clientId_resourceId_uidx
  lines_api_key_configId_idx lines_api_key_referenceId_idx lines_api_key_key_idx lines_asks_connection lines_asks_at
`.trim().split(/\s+/);

test("each statement of tables.sql is quick on a table of any size, or was looked at: it has TABLES_MS, 60 seconds, and one that needs more would never be done", () => {
  // Made only where it is not there; a column with nothing to fill in or check; and one row.
  const quick = [/^create table if not exists /i, /^alter table "\w+" add column if not exists "\w+" \w+$/i, /^alter table "\w+" alter column "\w+" drop not null$/i, /^insert into "\w+" \("id"\) values \(1\) on conflict \("id"\) do nothing$/i];
  for (const statement of statementsOf(TABLES_SQL)) {
    const index = /^create (?:unique )?index if not exists "?(\w+)"?/i.exec(statement)?.[1];
    assert.ok(index === undefined ? quick.some((one) => one.test(statement)) : INDEXES.includes(index), `${statement.slice(0, 90)}: say how long it may take on a big table, beside TABLES_MS in agent/lib/tables.ts, then add it here`);
  }
  assert.equal(TABLES_MS, 60_000);
});

test("on a real Postgres, a changed tables.sql runs again, and the same one never does", async (t) => {
  const { url } = await fresh(t);
  const pool = thePool({ VERCEL_ENV: "production", DATABASE_URL: url });
  await pool.query("SELECT 1");
  const client = await pool.connect();
  const db = {
    query: (text: string, params?: unknown[]) => client.query(text, params),
    async inOne(statements: readonly (readonly [string, unknown[]?])[]) {
      await client.query("BEGIN");
      for (const [text, params] of statements) await client.query(text, params);
      await client.query("COMMIT");
    },
  };
  try {
    assert.equal(await makeLinesTables(db), "there");
    const more = `${TABLES_SQL}\ncreate table if not exists "lines_made_up" ("n" integer);\n`;
    assert.equal(await makeLinesTables(db, more), "made");
    assert.equal(await makeLinesTables(db, more), "there");
    assert.equal((await client.query("SELECT count(*)::int AS n FROM lines_tables")).rows[0].n, 2);
  } finally {
    client.release();
  }
});

test("a copy that cannot make its tables says so by a code alone, goes on, and tries again only after a while", async (t) => {
  let clock = 0;
  let tries = 0;
  const said: string[] = [];
  t.mock.method(console, "error", (...words: unknown[]) => said.push(words.join(" ")));
  const first = once(async () => {
    tries += 1;
    throw Object.assign(new Error("connect ECONNREFUSED 10.0.0.1:5432 at made-up.example"), { code: "ECONNREFUSED" });
  }, () => clock);
  await first();
  await first();
  assert.equal(tries, 1, "not on every question");
  assert.deepEqual(said, [`Lines could not make its tables (ECONNREFUSED). It tries again in ${RETRY_MS / 1000} seconds.`]);
  clock = RETRY_MS;
  await first();
  assert.equal(tries, 2);
  // A code that is not one is left out.
  const odd = once(async () => { throw Object.assign(new Error("x"), { code: "made-up.example:5432" }); }, () => 0);
  await odd();
  assert.equal(said.at(-1), `Lines could not make its tables. It tries again in ${RETRY_MS / 1000} seconds.`);
});

test("once made, it is made once in each process", async () => {
  let tries = 0;
  const first = once(async () => void (tries += 1));
  await Promise.all([first(), first(), first()]);
  await first();
  assert.equal(tries, 1);
});

/** A pool on a real Postgres whose tables are made, or not, as `make` says, by a clock of the test's own. */
async function poolMaking(t: TestContext, make: () => Promise<"made">) {
  const { url } = await fresh(t);
  const time = { now: 0 };
  const pool = tablesFirst(new pg.Pool({ connectionString: url, max: 1 }), make, () => time.now);
  t.after(() => pool.end());
  return { pool, time };
}
const quiet = (t: TestContext) => void t.mock.method(console, "error", () => {});

test("where the database gave no answer as the tables were made, the question fails at once with that very error, and asks for no second connection", async (t) => {
  quiet(t);
  const gone = Object.assign(new Error("connect ECONNREFUSED 192.0.2.1:5432"), { code: "ECONNREFUSED" });
  let tries = 0;
  const { pool, time } = await poolMaking(t, async () => { tries += 1; throw gone; });
  const same = (error: unknown) => error === gone;
  await assert.rejects(pool.query("SELECT 1"), same, "by callback, as the pool's own query connects");
  // Until RETRY_MS the tables are not tried again, and a question goes to the database, as before.
  assert.deepEqual([(await pool.query("SELECT 1 AS one")).rows, tries], [[{ one: 1 }], 1]);
  time.now = RETRY_MS;
  await assert.rejects(pool.connect().then((client) => client.release()), same, "by promise, as Better Auth connects");
  time.now = 2 * RETRY_MS;
  const both = await Promise.allSettled([pool.query("SELECT 1"), pool.query("SELECT 1")]);
  assert.deepEqual([both.map((one) => one.status === "rejected" && same(one.reason)), tries], [[true, true], 3], "all who waited on one try hear of it");
});

test("the lock, each statement and the commit have TABLES_MS, and the two looks before them no more than any question", async () => {
  const asked: [string, number | undefined][] = [];
  const client = {
    async query(question: string | { text: string; query_timeout?: number }) {
      const { text, query_timeout } = typeof question === "string" ? { text: question } : question;
      asked.push([text, query_timeout]);
      return { rows: [{ there: /to_regclass/.test(text) }].slice(/WHERE hash/.test(text) ? 1 : 0) };
    },
    release() {},
  };
  await tablesFirst({ connect: async () => client } as unknown as pg.Pool).connect();
  const [looks, inOne] = [asked.slice(0, 2), asked.slice(3)];
  assert.deepEqual(looks.map(([, ms]) => ms), [undefined, undefined]);
  assert.equal(asked[2]![0], "BEGIN");
  assert.equal(inOne.length, statementsOf(TABLES_SQL).length + 4);
  assert.deepEqual([inOne[0]![0].includes("pg_advisory_xact_lock"), inOne.at(-1)![0]], [true, "COMMIT"]);
  assert.deepEqual(new Set(inOne.map(([, ms]) => ms)), new Set([TABLES_MS]));
});

test("where the tables could not be made for any other reason, the question goes on, as before", async (t) => {
  quiet(t);
  const { pool } = await poolMaking(t, async () => { throw Object.assign(new Error("permission denied for schema public"), { code: "42501" }); });
  assert.deepEqual((await pool.query("SELECT 1 AS one")).rows, [{ one: 1 }]);
  const client = await pool.connect();
  client.release();
});

test("a fresh copy that meets a database which takes no one asks for one connection, and not two", async (t) => {
  quiet(t);
  let taken = 0;
  const server = createServer((socket) => { taken += 1; socket.destroy(); });
  await new Promise<void>((ready) => server.listen(0, "127.0.0.1", ready));
  t.after(() => server.close());
  const pool = thePool({ VERCEL_ENV: "production", DATABASE_URL: `postgres://${WHO}@127.0.0.1:${(server.address() as AddressInfo).port}/postgres` });
  await assert.rejects(pool.query("SELECT 1"), (error: unknown) => gaveNoAnswer(error));
  assert.equal(taken, 1);
});
