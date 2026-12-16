// D1: a deploy makes Lines' tables itself, on its first boot, from tables.sql. No one runs SQL by hand.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test, type TestContext } from "node:test";

import "./agent-imports.ts";
// @ts-expect-error A script, with no types of its own.
const { postgresHere } = await import("../scripts/postgres-here.mjs");
// @ts-expect-error A script, with no types of its own.
const { copyOf, FROM, INTO } = await import("../scripts/tables-sql.mjs");
const { connectTo, thePool } = await import("../agent/lib/store.ts");
const { makeLinesTables, once, RETRY_MS, statementsOf, TABLES_HASH, TABLES_TABLE } = await import("../agent/lib/tables.ts");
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
