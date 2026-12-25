// Where the Brief keeps its tickets, its call log, its Briefs, the cases a person's taps label, and how often a visitor has tried it: files on one
// machine, or Postgres in production. Never an issue's words. No eve import, so a test can hold it.
import { resolve } from "node:path";

import { PostgresStore, TicketStore, type LabeledCase, type Sql, type Store } from "@eve-lines/lane";
import pg from "pg";

import { gaveNoAnswer } from "../../../../apps/workbench/server/no-answer.ts";
import { settingOf } from "../../../../apps/workbench/server/setting-of.ts";
import { makeLinesTables, once, TABLES_MS, tablesFirst } from "./tables.ts";
import { FileTries, PostgresTries, type Tries } from "./tries.ts";
import { whyNotReal, type Env } from "./where.ts";

export class StoreError extends Error {
  override readonly name = "StoreError";
}

/**
 * Neon gave no answer over HTTP. A write that ends so may have been done all the same, so it is sent again only where that changes nothing.
 * Its code is one that gaveNoAnswer knows, and its words hold nothing of the driver's, which can name the host.
 */
export class NoAnswerError extends Error {
  override readonly name = "NoAnswerError";
  readonly code = "ETIMEDOUT";
}

/** How long after a silence Lines goes on as if the database were still silent, where it can: a press in Slack does, and no more is asked. */
const SILENT_MS = 15_000;
let silentAt = Number.NEGATIVE_INFINITY;
/** Whether the database gave no answer a moment ago, to anything this copy asked it. */
export const justSilent = (): boolean => {
  const gone = Date.now() - silentAt;
  return gone >= 0 && gone < SILENT_MS;
};
/** One question to the database, with its silence noted. Only what the database was asked comes here, so another service's silence never does. */
export async function noted<T>(asked: Promise<T>): Promise<T> {
  try {
    return await asked;
  } catch (error) {
    if (gaveNoAnswer(error)) silentAt = Date.now();
    throw error;
  }
}

/** True for an address at Neon, which answers over HTTP as well. */
export function isNeon(url: string): boolean {
  return /(^|\.)neon\.(tech|build)$/.test(URL.parse(url)?.hostname ?? "");
}

const pools = new Map<string, pg.Pool>();
const neonTables = new Map<string, () => Promise<unknown>>();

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

/** How long a question waits for its answer. Making the tables alone may take longer: TABLES_MS, tables.ts. */
export const ANSWER_MS = 10_000;

/**
 * pg's own client, that ends itself once a question of its own got no answer in ANSWER_MS. pg gives the question up and keeps the
 * connection: what is asked next waits behind the silent one, and the pool takes the connection back and gives it to someone else, since
 * Better Auth's driver gives it back with no word of the failure. Ended, it is refused at once and never kept. What is asked of it after
 * that fails with the first error, since Better Auth's driver throws a ROLLBACK's failure in place of the one before it.
 */
class AnsweringClient extends pg.Client {
  #silent: unknown = null;

  // `never`, so that it stands for each of the shapes pg's own query is typed with. What it returns is what pg returned.
  override query(...asked: unknown[]): never {
    const got: unknown = (super.query as (...asked: unknown[]) => unknown)(...asked);
    // By callback, as the pool's own query asks, there is nothing to do: the pool hears the error and drops the connection.
    if (!(got instanceof Promise)) return got as never;
    return got.catch((error: unknown) => {
      if (this.#silent === null && error instanceof Error && error.message === "Query read timeout") {
        this.#silent = error;
        void this.end().catch(() => {});
      }
      throw this.#silent ?? error;
    }) as never;
  }
}

/**
 * The standard driver, `pg`, one pool for each address. It holds few connections and drops an idle one soon, since many
 * copies of a deployed app may run at once. An address says whether it uses TLS, by sslmode, as Postgres addresses do.
 */
function poolAt(url: string): pg.Pool {
  const made = pools.get(url);
  if (made !== undefined) return made;
  // It makes Lines' tables before its first question, so a fresh database needs no one to run tables.sql.
  const pool = tablesFirst(new pg.Pool({ Client: AnsweringClient, connectionString: withPlainTls(url), max: 3, idleTimeoutMillis: 5_000, connectionTimeoutMillis: 10_000, query_timeout: ANSWER_MS, allowExitOnIdle: true }));
  // A connection dropped while idle is replaced by the next question. Unheard, it would stop the app.
  pool.on("error", () => console.error("A database connection was dropped while idle."));
  // One cut while someone holds it says so on itself, where the pool listens only while it is idle, and Better Auth never does. Unheard, that
  // too would stop the app. Nothing is hidden by hearing it: whoever asked is told, since their question is refused, and the pool drops the
  // connection as it is given back, since it can be asked nothing more.
  pool.on("connect", (client) => void client.on("error", () => {}));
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
 * One call to Neon over HTTP, given up after `ms`. Its driver has no limit of its own, and fetch waits 5 minutes for the first word of an
 * answer, longer than Vercel lets a function run. Its driver says `sourceError` where the call itself failed.
 */
async function inTime<T>(ms: number, ask: (fetchOptions: { signal: AbortSignal }) => Promise<T>): Promise<T> {
  const given = new AbortController();
  const timer = setTimeout(() => given.abort(), ms);
  try {
    return await ask({ signal: given.signal });
  } catch (error) {
    const { sourceError, message } = error as { sourceError?: unknown; message?: unknown };
    if (given.signal.aborted || sourceError !== undefined || /^Server error \(HTTP status 5\d\d\)/.test(String(message))) throw new NoAnswerError("The database gave no answer.", { cause: error });
    throw error;
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Any Postgres. One at Neon is reached by Neon's own driver, over HTTP, with no connection to hold open. Any other is
 * reached by the standard one. Either way a question has ANSWER_MS, and one that waited on the tables fails with them where the database
 * gave no answer as they were made: tablesFirst says why.
 */
export async function connectTo(url: string): Promise<Sql> {
  if (isNeon(url)) {
    const { neon } = await import("@neondatabase/serverless");
    const sql = neon(url, { fullResults: true });
    const query = (text: string, params?: unknown[]) => noted(inTime(ANSWER_MS, (fetchOptions) => sql.query(text, params, { fetchOptions })));
    // Its tables first, once in each process: by Neon's own transaction, all of tables.sql in one call.
    let first = neonTables.get(url);
    if (first === undefined) {
      first = once(() => makeLinesTables({ query, inOne: async (all) => void (await inTime(TABLES_MS, (fetchOptions) => sql.transaction(all.map(([text, params]) => sql.query(text, params)), { fetchOptions }))) }));
      neonTables.set(url, first);
    }
    const stopped = await first();
    if (gaveNoAnswer(stopped)) throw stopped;
    return { query };
  }
  const pool = poolAt(url);
  return { query: (text, params) => noted(pool.query(text, params)) };
}

/**
 * The lane's store, with a person's answer on a card kept as one case, however often it is pressed: a second press may be made while the
 * first still works, at another copy of the server too. It is one statement, so it needs no question before it.
 */
class BriefStore extends PostgresStore {
  readonly #sql: Sql;
  constructor(sql: Sql) {
    super(sql);
    this.#sql = sql;
  }
  override async saveCase(entry: LabeledCase): Promise<void> {
    const same = ["decisionId", "how", "label", "not"].map((name) => `kept.body -> '${name}' = one.body -> '${name}'`).join(" AND ");
    await this.#sql.query(`INSERT INTO lines_cases (body) SELECT one.body FROM (SELECT $1::text::jsonb AS body) AS one WHERE NOT EXISTS (SELECT 1 FROM lines_cases AS kept WHERE ${same})`, [JSON.stringify(entry)]);
  }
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
  return { store: new BriefStore(sql), tries: new PostgresTries(sql) };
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

/**
 * For what a person waits on in Slack. Where the database was silent a moment ago, the signature's own read of the settings has waited it out
 * already. So one small thing is asked first, and given less time, or the person would hear nothing for 20 seconds. It is a read, so nothing
 * is left half done.
 */
const SOONER_MS = 5_000;
export async function answersAgain(): Promise<void> {
  if (!justSilent()) return;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const late = new Promise<never>((_, no) => void (timer = setTimeout(() => no(new NoAnswerError("The database gave no answer.")), SOONER_MS)));
  try {
    await Promise.race([theStore().then((store) => store.get(`tkt_${"0".repeat(24)}`)), late]);
  } finally {
    clearTimeout(timer);
  }
}

export async function theTries(): Promise<Tries> {
  return (await theKeep()).tries;
}
