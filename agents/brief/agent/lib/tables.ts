// Lines makes its own tables, on a deploy's first boot, from tables.sql: no one runs SQL by hand. Nate's order of Dec 16,
// Phase D, D1. No eve import, so a test can hold it.
import { createHash } from "node:crypto";

import type pg from "pg";

import { gaveNoAnswer } from "../../../../apps/workbench/server/no-answer.ts";
import { TABLES_SQL } from "./tables-sql.generated.ts";

/** Which tables.sql a database was last made by, by its SHA-256. A new tables.sql runs once; the same one never again. */
export const TABLES_TABLE = `CREATE TABLE IF NOT EXISTS lines_tables (hash text PRIMARY KEY, at timestamptz NOT NULL DEFAULT now())`;

/** The fingerprint of tables.sql as this build carries it. */
export const TABLES_HASH = hashOf(TABLES_SQL);

// One number for Postgres' advisory lock, so two copies booting at once take turns.
const LOCK = "4911922081413752946";

function hashOf(sql: string): string {
  return createHash("sha256").update(sql).digest("hex");
}

/** tables.sql's statements, as Postgres takes them one at a time: comments dropped, split at each closing semicolon. */
export function statementsOf(sql: string): string[] {
  return sql.replace(/^--.*$/gm, "").split(/;\s*$/m).map((one) => one.trim()).filter(Boolean);
}

/** A database as making the tables needs it: one question, and a list of statements run in one transaction. */
export interface TablesDb {
  query(text: string, params?: unknown[]): Promise<{ readonly rows: readonly Record<string, unknown>[] }>;
  inOne(statements: readonly (readonly [string, unknown[]?])[]): Promise<void>;
}

/**
 * Makes every table and index in tables.sql, unless this database was made by this very tables.sql already: then it asks
 * one question and changes nothing. Otherwise it runs the whole file in one transaction, after a lock that a second copy
 * waits on, and records the file's fingerprint. Every statement in it is safe to run again, so the copy that waited
 * changes nothing.
 */
export async function makeLinesTables(db: TablesDb, sql: string = TABLES_SQL): Promise<"made" | "there"> {
  const hash = sql === TABLES_SQL ? TABLES_HASH : hashOf(sql);
  const there = await db.query("SELECT to_regclass('lines_tables') IS NOT NULL AS there");
  if (there.rows[0]?.there === true && (await db.query("SELECT 1 AS one FROM lines_tables WHERE hash = $1", [hash])).rows.length === 1) return "there";
  await db.inOne([
    [`SELECT pg_advisory_xact_lock(${LOCK})`],
    ...statementsOf(sql).map((statement) => [statement] as const),
    [TABLES_TABLE],
    ["INSERT INTO lines_tables (hash) VALUES ($1) ON CONFLICT (hash) DO NOTHING", [hash]],
  ]);
  return "made";
}

/**
 * How long each step of making the tables may take, and over HTTP all of them, where any other question has ANSWER_MS, 10 seconds: the lock, since a second copy waits
 * there for the first one's whole transaction, and each statement of tables.sql. Before a statement goes in that may take long on a big
 * table, such as an index on one that is there already, or a change to every row: one that takes longer than this is taken back, tried again
 * RETRY_MS later, and never done. It holds its table too, so others' questions of that table wait, and are given up at 10 seconds. Such a
 * change needs a way of its own. tables.test.ts lets no new kind of statement in unseen. It is said here and not in tables.sql, since a word
 * more there changes its fingerprint, and every copy would run the whole file again.
 */
export const TABLES_MS = 60_000;

/** How long a copy that could not make its tables waits before it tries again. */
export const RETRY_MS = 30_000;

/**
 * Makes the tables once in this process, before what `then` does. A failure is said in the log, and what follows goes on:
 * on a database whose tables are there, nothing is lost, and on one where they are not, its question says what is
 * missing. It tries again after RETRY_MS, never on every question. Whoever waited on a try that failed is handed what
 * stopped it, and never a throw.
 */
export function once(make: () => Promise<unknown>, now: () => number = Date.now): () => Promise<unknown> {
  let made: Promise<unknown> | null = null;
  let failedAt = -Infinity;
  return () => {
    if (made !== null) return made;
    if (now() - failedAt < RETRY_MS) return Promise.resolve();
    made = make().then(
      () => undefined,
      (error: unknown) => {
        // Its code alone, such as 42501 or ECONNREFUSED: a driver's words can name the database's host.
        const code = (error as { code?: unknown } | null)?.code;
        console.error(`Lines could not make its tables${typeof code === "string" && /^\w{1,20}$/.test(code) ? ` (${code})` : ""}. It tries again in ${RETRY_MS / 1000} seconds.`);
        failedAt = now();
        made = null;
        return error;
      },
    );
    return made;
  };
}

/** A question as pg takes it, with TABLES_MS to answer in. pg reads the limit from the question itself; its types do not say so. */
const patiently = (text: string, values?: unknown[]) => Object.assign({ text, values }, { query_timeout: TABLES_MS });

type Callback = (error: Error | undefined, client?: pg.PoolClient, done?: (release?: unknown) => void) => void;

/**
 * The standard driver's pool, made to make the tables before its first question, by promise or by callback. Where the
 * database gave no answer as they were made, that question fails at once with the same error: it would only wait out a
 * connection of its own, 10 seconds more, for the same silence. Any other failure lets it go on, as `once` says.
 */
export function tablesFirst(pool: pg.Pool, make: typeof makeLinesTables = makeLinesTables, now: () => number = Date.now): pg.Pool {
  // pg-pool's own connect, by promise or, as its query calls it, by callback. Making the tables uses it as it was.
  const own = pool.connect.bind(pool) as unknown as { (): Promise<pg.PoolClient>; (callback: Callback): void };
  const first = once(async () => {
    const client = await own();
    try {
      await make({
        query: (text, params) => client.query(text, params),
        async inOne(statements) {
          await client.query("BEGIN");
          try {
            for (const [text, params] of [...statements, ["COMMIT"] as const]) await client.query(patiently(text, params));
          } catch (error) {
            await client.query("ROLLBACK").catch(() => undefined);
            throw error;
          }
        },
      });
    } finally {
      client.release();
    }
  }, now);
  const ready = async () => {
    const stopped = await first();
    if (gaveNoAnswer(stopped)) throw stopped;
  };
  pool.connect = ((callback?: Callback) => {
    if (callback === undefined) return ready().then(() => own());
    void ready().then(() => own(callback), (error: Error) => callback(error, undefined, () => undefined));
    return undefined;
  }) as unknown as typeof pool.connect;
  return pool;
}
