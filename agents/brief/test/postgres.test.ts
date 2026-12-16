// The two drivers, each the real one, each to PGlite: Postgres itself, run in this process. `pg` reaches it over a
// real socket, in Postgres's own wire protocol. Neon's reaches it through its own HTTP call, sent here in place of Neon.
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { createRequire } from "node:module";
import { createServer } from "node:net";
import { readFileSync } from "node:fs";
import { test, type TestContext } from "node:test";

import { neonConfig } from "@neondatabase/serverless";
import { PostgresStore, type CallLogEntry, type Sql, type Ticket } from "@eve-lines/lane";

import "./agent-imports.ts";
// @ts-expect-error A script, with no types of its own.
const { PGlite, postgresHere, WHO } = await import("../scripts/postgres-here.mjs");
const { connectTo, isNeon, openKeep, StoreError, thePool, withPlainTls } = await import("../agent/lib/store.ts");

/** A Postgres on a port of its own, gone when the test is. */
async function postgres(t: TestContext): Promise<{ url: string; drop: () => void; opened: () => number }> {
  const here = await postgresHere();
  t.after(() => here.close());
  return here;
}

/** Neon's own driver, its HTTP call answered from a Postgres here. */
async function neon(t: TestContext): Promise<{ url: string; asked: string[]; transactions: () => number }> {
  const db = new PGlite();
  await db.waitReady;
  const asked: string[] = [];
  let transactions = 0;
  const as = (v: string) => v;
  type Asked = { query: string; params: unknown[] };
  const one = async (on: { query: typeof db.query }, { query, params }: Asked) => {
    const got = await on.query(query, params, { rowMode: "array", parsers: Object.fromEntries([16, 20, 23, 25, 114, 1043, 3802].map((oid) => [oid, as])) });
    return { fields: got.fields, rows: got.rows, rowCount: got.rows.length, command: "SELECT", rowAsArray: true };
  };
  const before = neonConfig.fetchFunction;
  neonConfig.fetchFunction = async (url: string, init: { body: string }) => {
    asked.push(String(url));
    const sent = JSON.parse(init.body) as Asked | { queries: Asked[] };
    try {
      // A transaction, as Neon's driver sends one: every statement in one call, all or none.
      if ("queries" in sent) {
        transactions += 1;
        return Response.json({ results: await db.transaction(async (tx: { query: typeof db.query }) => { const out = []; for (const q of sent.queries) out.push(await one(tx, q)); return out; }) });
      }
      return Response.json(await one(db, sent));
    } catch (error) {
      return Response.json({ message: (error as Error).message }, { status: 400 });
    }
  };
  t.after(async () => {
    neonConfig.fetchFunction = before;
    await db.close();
  });
  return { url: `postgres://${WHO}@ep-made-up.us-east-2.aws.neon.tech/neondb?sslmode=require`, asked, transactions: () => transactions };
}

/** The page a person runs, one statement at a time. */
async function runTables(sql: Sql): Promise<void> {
  const page = readFileSync(new URL("../tables.sql", import.meta.url), "utf8");
  for (const statement of page.replace(/^--.*$/gm, "").split(";").map((s) => s.trim()).filter(Boolean)) await sql.query(statement);
}

const id = (n: number) => `tkt_${String(n).padStart(24, "0")}`;
const ticket = (n: number): Ticket => ({
  id: id(n), decisionId: `dec_${"0".repeat(24)}`, rule: "type", subject: `made-up/sandbox#${n}`, pick: "bug", rank: 0, probability: 0.93, confidence: null,
  band: "sure", floor: false, undo: true, outsideEffect: false, modelId: "made-up/model-1", createdAt: "2026-12-11T00:00:00.000Z", state: "open",
});
const call = (at: string, error: string): CallLogEntry => ({
  at, rule: "type", requestedModel: "made-up/model-1", answeredModel: null, inputTokens: 1, outputTokens: 0, costUsd: 0.0001, ms: 1, zeroDataRetention: true, outcome: "error", error,
});

/** What the Brief asks of a database, all of it, through one driver. */
async function holds(url: string): Promise<void> {
  const sql = await connectTo(url);
  await runTables(sql);
  await runTables(sql); // Safe to run again.
  const env = { VERCEL_ENV: "production", DATABASE_URL: url };
  const { store, tries } = await openKeep(env);
  assert.ok(store instanceof PostgresStore);

  // Words a person may type, kept whole: quotes, a statement, another alphabet, and a line's end.
  const words = `it's "quoted"; DROP TABLE lines_tickets; -- \u00e9 \u65e5\u672c \u{1f600}\n$1`;
  await store.logCall(call("2026-12-11T01:00:00.000Z", words));
  await store.logCall(call("2026-12-11T03:00:00.000Z", "later"));
  assert.deepEqual((await store.calls()).map((c) => c.error), [words, "later"]);
  assert.deepEqual((await store.callsSince("2026-12-11T02:00:00.000Z")).map((c) => c.error), ["later"]);

  await store.put(ticket(1), ticket(2));
  await store.put({ ...ticket(1), state: "superseded" });
  assert.deepEqual((await store.list()).map((x) => [x.id, x.state]), [[id(1), "superseded"], [id(2), "open"]]);
  assert.deepEqual(await store.get(id(2)), ticket(2));
  assert.ok(!(await store.get(id(9))));

  // Twenty at once, over more questions than there are connections, and each is counted.
  const counted = await Promise.all(Array.from({ length: 20 }, () => tries.count("a-visitor", "2026-12-11T01")));
  assert.deepEqual(counted.toSorted((a, b) => a - b), Array.from({ length: 20 }, (_, i) => i + 1));
  await assert.rejects(Promise.resolve(sql.query("SELECT * FROM not_there")), /not_there/);
  assert.equal((await sql.query("SELECT 1 AS n")).rows.length, 1, "and it answers after a question that failed");
}

test("a Postgres that is not at Neon is reached by the standard driver, and keeps everything the Brief does", async (t) => {
  const { url, opened } = await postgres(t);
  await holds(url);
  assert.ok(opened() >= 1 && opened() <= 3, `${opened()} connections, over one pool of at most 3`);
});

test("a Postgres at Neon is reached by Neon's own driver, over HTTP, and keeps the same", async (t) => {
  const { url, asked, transactions } = await neon(t);
  await holds(url);
  assert.ok(asked.length > 10);
  assert.equal(transactions(), 1, "its tables were made by one transaction, once");
  for (const to of asked) assert.equal(new URL(to).hostname, "api.us-east-2.aws.neon.tech");
});

test("which driver goes by the address's host alone", () => {
  for (const url of [`postgres://${WHO}@ep-a-1.us-east-2.aws.neon.tech/db`, `postgresql://${WHO}@ep-a-1-pooler.eu-central-1.aws.neon.tech:5432/db?sslmode=require`, `postgres://${WHO}@x.neon.build/db`]) assert.equal(isNeon(url), true, url);
  for (const url of [`postgres://${WHO}@db.example.com/neon.tech`, `postgres://${["neon.tech", "p"].join(":")}@localhost/db`, `postgres://${WHO}@notneon.tech/db`, `postgres://${WHO}@neon.tech.evil.example/db`, `postgres://${WHO}@localhost:5432/db`, "not an address"]) assert.equal(isNeon(url), false, url);
});

test("the pool's address says verify-full plainly, which is what pg 8 does today, so pg's warning on every cold start stops", () => {
  const at = (query: string) => `postgresql://${WHO}@ep-a-1-pooler.us-east-2.aws.neon.tech/db${query}`;
  // Neon's address as the integration sets it, with channel_binding beside it.
  assert.equal(withPlainTls(at("?sslmode=require&channel_binding=require")), at("?sslmode=verify-full&channel_binding=require"));
  for (const mode of ["prefer", "require", "verify-ca"]) assert.equal(withPlainTls(at(`?sslmode=${mode}`)), at("?sslmode=verify-full"), mode);
  assert.equal(withPlainTls(at("?channel_binding=require&sslmode=prefer")), at("?channel_binding=require&sslmode=verify-full"));
  // Left as they are: no mode, verify-full already, no TLS, libpq's own meaning asked for, and a word that only starts the same.
  for (const query of ["", "?sslmode=verify-full", "?sslmode=disable", "?sslmode=no-verify", "?uselibpqcompat=true&sslmode=require", "?sslmode=required", "?xsslmode=require"]) assert.equal(withPlainTls(at(query)), at(query), query);

  // pg's own parser, in a fresh process, since it warns once a process: the address as set warns, and the pool's does not.
  const pgAt = createRequire(import.meta.url).resolve("pg");
  const warns = (url: string) => spawnSync(process.execPath, ["-e", `const p = require(require.resolve("pg-connection-string", { paths: [${JSON.stringify(pgAt)}] })); p.parse(${JSON.stringify(url)}); setTimeout(() => {}, 10);`], { encoding: "utf8" }).stderr;
  assert.match(warns(at("?sslmode=require")), /SECURITY WARNING: The SSL modes/, "the warning is there to be seen");
  assert.doesNotMatch(warns(withPlainTls(at("?sslmode=require&channel_binding=require"))), /SECURITY WARNING/);

  // The pool itself is made with it. Made, and never asked anything, so nothing connects.
  const pool = thePool({ VERCEL_ENV: "production", DATABASE_URL: at("?sslmode=require&channel_binding=require") });
  assert.equal((pool as unknown as { options: { connectionString: string } }).options.connectionString, at("?sslmode=verify-full&channel_binding=require"));
});

test("there is one pool, the store's own, and production alone may have it", async (t) => {
  const { url, opened } = await postgres(t);
  const env = { VERCEL_ENV: "production", DATABASE_URL: url };
  const pool = thePool(env);
  assert.equal(thePool(env), pool);
  const client = await pool.connect();
  await client.query("BEGIN");
  await client.query("CREATE TABLE made_up (n integer)");
  await client.query("ROLLBACK");
  await assert.rejects(client.query("SELECT * FROM made_up"), /made_up/, "a whole connection, so what is taken back is gone");
  client.release();
  await (await connectTo(url)).query("SELECT 1");
  assert.equal(opened(), 1, "and the store takes its turn on it");
  for (const extra of [{ VERCEL_ENV: "preview" }, { VERCEL_ENV: undefined }, { LINES_SPIKE: "1" }, { DATABASE_URL: undefined }]) assert.throws(() => thePool({ ...env, ...extra }), StoreError);
});

test("a connection dropped while idle does not stop the app, and the next question gets a new one", async (t) => {
  const { url, drop, opened } = await postgres(t);
  const sql = await connectTo(url);
  const ask = async () => (await sql.query("SELECT 1 AS n")).rows;
  assert.deepEqual(await ask(), [{ n: 1 }]);
  const said: unknown[] = [];
  t.mock.method(console, "error", (...words: unknown[]) => said.push(words.join(" ")));
  drop();
  await new Promise((r) => setTimeout(r, 100));
  assert.deepEqual(await ask(), [{ n: 1 }]);
  assert.equal(opened(), 2);
  assert.equal(said.length, 1);
  assert.doesNotMatch(String(said[0]), /made-up|127\.0\.0\.1/, "and the log holds no part of the address");
});

test("a database that cannot be reached is an error, and never a Brief that looks kept", async () => {
  // A port nothing listens on.
  const server = createServer();
  await new Promise<void>((ready) => server.listen(0, "127.0.0.1", ready));
  const { port } = server.address() as { port: number };
  await new Promise((done) => server.close(done));
  const { store } = await openKeep({ VERCEL_ENV: "production", DATABASE_URL: `postgres://${WHO}@127.0.0.1:${port}/db` });
  await assert.rejects(Promise.resolve(store.put(ticket(1))));
});
