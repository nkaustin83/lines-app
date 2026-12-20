// Where the Brief keeps its tickets, its call log, its Briefs, the cases a person's taps label, and how often a visitor has tried it: files on one
// machine, or Postgres in production. Never an issue's words. No eve import, so a test can hold it.
import { resolve } from "node:path";

import { PostgresStore, TicketStore, type Sql, type Store } from "@eve-lines/lane";
import pg from "pg";

import { settingOf } from "../../../../apps/workbench/server/setting-of.ts";
import { makeLinesTables, once, tablesFirst } from "./tables.ts";
import { FileTries, PostgresTries, type Tries } from "./tries.ts";
import { whyNotReal, type Env } from "./where.ts";

export class StoreError extends Error {
  override readonly name = "StoreError";
}

/** True for an address at Neon, which answers over HTTP as well. */
export function isNeon(url: string): boolean {
  return /(^|\.)neon\.(tech|build)$/.test(URL.parse(url)?.hostname ?? "");
}

const pools = new Map<string, pg.Pool>();
const neonTables = new Map<string, () => Promise<void>>();

/**
 * The address with its TLS said plainly. pg 8 treats sslmode prefer, require, and verify-ca as verify-full, and warns
 * once in each process that pg 9 will not: "If you want the current behavior, explicitly use 'sslmode=verify-full'",
 * pg-connection-string 2.14.1, index.js:226. So those three are written as verify-full, which is what each does today,
 * and the warning stops. An address that asks for libpq's own meaning, by uselibpqcompat, and any other mode, are left as
 * they are. Only that one value changes, as text, so nothing else in the address is read again or written another way.
 */
export function withPlainTls(url: string): string {
  if (/[?&]uselibpqcompat=/.test(url)) return url;
  return url.replace(/([?&]sslmode=)(prefer|require|verify-ca)(?=&|#|$)/, "$1verify-full");
}

/**
 * The standard driver, `pg`, one pool for each address. It holds few connections and drops an idle one soon, since many
 * copies of a deployed app may run at once. An address says whether it uses TLS, by sslmode, as Postgres addresses do.
 */
function poolAt(url: string): pg.Pool {
  const made = pools.get(url);
  if (made !== undefined) return made;
  // It makes Lines' tables before its first question, so a fresh database needs no one to run tables.sql.
  const pool = tablesFirst(new pg.Pool({ connectionString: withPlainTls(url), max: 3, idleTimeoutMillis: 5_000, connectionTimeoutMillis: 10_000, allowExitOnIdle: true }));
  // A connection dropped while idle is replaced by the next question. Unheard, it would stop the app.
  pool.on("error", () => console.error("A database connection was dropped while idle."));
  pools.set(url, pool);
  return pool;
}

/**
 * The database's one pool, for what needs a whole Postgres connection, such as a sign-in's sessions. Production alone. It
 * throws a StoreError anywhere else, and where there is no database. Nothing is connected until it is asked something.
 */
export function thePool(env: Env = process.env): pg.Pool {
  const why = whyNotReal(env);
  if (why !== null) throw new StoreError(`${why} It may not reach the database.`);
  return poolAt(databaseOf(env));
}

function databaseOf(env: Env): string {
  const url = settingOf(env, "DATABASE_URL");
  if (url === undefined) throw new StoreError("DATABASE_URL is not set, so there is nowhere to keep a Brief.");
  return url;
}

/**
 * Any Postgres. One at Neon is reached by Neon's own driver, over HTTP, with no connection to hold open. Any other is
 * reached by the standard one.
 */
export async function connectTo(url: string): Promise<Sql> {
  if (isNeon(url)) {
    const { neon } = await import("@neondatabase/serverless");
    const sql = neon(url, { fullResults: true });
    // Its tables first, once in each process: by Neon's own transaction, all of tables.sql in one call.
    let first = neonTables.get(url);
    if (first === undefined) {
      first = once(() => makeLinesTables({ query: (text, params) => sql.query(text, params), inOne: async (all) => void (await sql.transaction(all.map(([text, params]) => sql.query(text, params)))) }));
      neonTables.set(url, first);
    }
    await first();
    return { query: (text, params) => sql.query(text, params) };
  }
  const pool = poolAt(url);
  return { query: (text, params) => pool.query(text, params) };
}

export interface Keep {
  readonly store: Store;
  readonly tries: Tries;
}

/**
 * What is kept where this runs. Only production reaches the database, as only production reaches Slack and GitHub,
 * so a spike or a preview never touches it whatever an env file holds. With no database, production fails: a file there
 * would be gone before a tap could read it.
 */
export async function openKeep(env: Env, connect: (url: string) => Promise<Sql> = connectTo): Promise<Keep> {
  if (whyNotReal(env) !== null) {
    const dir = resolve(settingOf(env, "LINES_STORE_DIR") ?? ".lines");
    return { store: new TicketStore(dir), tries: new FileTries(dir) };
  }
  const sql = await connect(databaseOf(env));
  return { store: new PostgresStore(sql), tries: new PostgresTries(sql) };
}

let opened: Promise<Keep> | undefined;

/** For a test: what to use in place of what this would open. */
export function useKeep(keep: Keep): void {
  opened = Promise.resolve(keep);
}

function theKeep(): Promise<Keep> {
  opened ??= openKeep(process.env).catch((error: unknown) => {
    opened = undefined;
    throw error;
  });
  return opened;
}

export async function theStore(): Promise<Store> {
  return (await theKeep()).store;
}

export async function theTries(): Promise<Tries> {
  return (await theKeep()).tries;
}
