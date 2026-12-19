// The store in Postgres, for a deployed agent: Neon, through the Vercel Marketplace, once Nate provisions it. It takes
// any client with a query function, so this package holds no driver and no address: `pg`, Neon's pool, and the PGlite
// the tests run all fit. docs/handoff/store.md says what each table holds.
//
// Every write is one statement, so it lands whole or not at all, on a client with no transactions too. Parameters are
// sent as text and read as jsonb in the statement, so each client sends them the same way.
import { parseTicket } from "@eve-lines/shapes";

import { UNDO_GUARD } from "./guard.ts";
import type { Store } from "./store.ts";
import { isTicketId } from "./tickets.ts";
import type { BriefRecord, CallLogEntry, LabeledCase, Ticket } from "./types.ts";

/** What the store needs of a Postgres client. */
export interface Sql {
  query(text: string, params?: unknown[]): Promise<{ rows: unknown[] }>;
}

/**
 * The tables, one statement each, safe to run again. `seq` is the order rows were first written. Run once, when the
 * database is made, by `makeTables`, and never by an agent as it starts.
 */
export const POSTGRES_TABLES: readonly string[] = [
  `CREATE TABLE IF NOT EXISTS lines_tickets (seq bigint GENERATED ALWAYS AS IDENTITY, id text PRIMARY KEY, body jsonb NOT NULL)`,
  `CREATE TABLE IF NOT EXISTS lines_calls (seq bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY, body jsonb NOT NULL)`,
  `CREATE TABLE IF NOT EXISTS lines_briefs (seq bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY, body jsonb NOT NULL)`,
  `CREATE TABLE IF NOT EXISTS lines_cases (seq bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY, body jsonb NOT NULL)`,
];

/**
 * What makes a read quick, one statement each, safe to run again. The store answers the same without it. Calls are
 * kept with the time the lane wrote, always UTC to the thousandth, so as plain text they sort by time.
 */
export const POSTGRES_INDEXES: readonly string[] = [`CREATE INDEX IF NOT EXISTS lines_calls_at ON lines_calls (((body ->> 'at') COLLATE "C"))`];

export async function makeTables(sql: Sql): Promise<void> {
  for (const statement of [...POSTGRES_TABLES, ...POSTGRES_INDEXES]) await sql.query(statement);
}

const CALLS_SINCE = `SELECT body FROM lines_calls WHERE (body ->> 'at') COLLATE "C" >= $1 ORDER BY seq`;

/**
 * What lastFilings in guard.ts keeps, asked of the database: the app's own filings of one rule, never a Flag's no, newest
 * first. Times are compared as times, to the thousandth, as the guard reads them: as text, 08:00:00Z sorts after 08:00:00.500Z.
 */
const LAST_FILINGS = `SELECT body FROM (
         SELECT seq, body, date_trunc('milliseconds', (body ->> 'appliedAt')::timestamptz) AS at FROM lines_tickets
         WHERE body ->> 'rule' = $1 AND body ->> 'state' IN ('applied', 'undone') AND body ->> 'appliedBy' LIKE 'lines:%'
           AND NOT (COALESCE(body ->> 'form', '') = 'flag' AND body ->> 'pick' = 'no')
       ) AS filed
       WHERE $2::text IS NULL OR at > $2::text::timestamptz
       ORDER BY at DESC, seq DESC LIMIT $3::int`;

type Table = "lines_tickets" | "lines_calls" | "lines_briefs" | "lines_cases";

export class PostgresStore implements Store {
  readonly #sql: Sql;

  constructor(sql: Sql) {
    this.#sql = sql;
  }

  async #all<T>(table: Table): Promise<T[]> {
    const { rows } = await this.#sql.query(`SELECT body FROM ${table} ORDER BY seq`);
    return rows.map((row) => (row as { body: T }).body);
  }

  async #add(table: Exclude<Table, "lines_tickets">, entry: unknown): Promise<void> {
    await this.#sql.query(`INSERT INTO ${table} (body) VALUES ($1::text::jsonb)`, [JSON.stringify(entry)]);
  }

  async put(...tickets: Ticket[]): Promise<void> {
    // Checked before anything is sent. A ticket named twice in one call is written once, as it last reads.
    const checked = new Map(tickets.map((ticket) => parseTicket(ticket)).map((ticket) => [ticket.id, ticket]));
    if (checked.size === 0) return;
    await this.#sql.query(
      `INSERT INTO lines_tickets (id, body)
       SELECT t.body ->> 'id', t.body FROM jsonb_array_elements($1::text::jsonb) WITH ORDINALITY AS t (body, n) ORDER BY t.n
       ON CONFLICT (id) DO UPDATE SET body = EXCLUDED.body`,
      [JSON.stringify([...checked.values()])],
    );
  }

  async get(id: string): Promise<Ticket | undefined> {
    if (!isTicketId(id)) return undefined;
    const { rows } = await this.#sql.query(`SELECT body FROM lines_tickets WHERE id = $1`, [id]);
    return (rows[0] as { body: Ticket } | undefined)?.body;
  }

  list(): Promise<Ticket[]> {
    return this.#all<Ticket>("lines_tickets");
  }

  async lastFilings(rule: string, { since, last = UNDO_GUARD.last }: { readonly since?: string | undefined; readonly last?: number | undefined } = {}): Promise<Ticket[]> {
    const after = since === undefined ? Number.NaN : Date.parse(since);
    const { rows } = await this.#sql.query(LAST_FILINGS, [rule, Number.isNaN(after) ? null : new Date(after).toISOString(), last]);
    return rows.map((row) => (row as { body: Ticket }).body).reverse();
  }

  logCall(entry: CallLogEntry): Promise<void> {
    return this.#add("lines_calls", entry);
  }

  calls(): Promise<CallLogEntry[]> {
    return this.#all<CallLogEntry>("lines_calls");
  }

  async callsSince(at: string): Promise<CallLogEntry[]> {
    const { rows } = await this.#sql.query(CALLS_SINCE, [new Date(at).toISOString()]);
    return rows.map((row) => (row as { body: CallLogEntry }).body);
  }

  saveBrief(brief: BriefRecord): Promise<void> {
    return this.#add("lines_briefs", brief);
  }

  briefs(): Promise<BriefRecord[]> {
    return this.#all<BriefRecord>("lines_briefs");
  }

  async briefWith(decisionId: string): Promise<BriefRecord | undefined> {
    const { rows } = await this.#sql.query(
      `SELECT body FROM lines_briefs
       WHERE EXISTS (SELECT 1 FROM jsonb_array_elements(body -> 'cards') AS c (card) WHERE c.card ->> 'decisionId' = $1)
       ORDER BY seq DESC LIMIT 1`,
      [decisionId],
    );
    return (rows[0] as { body: BriefRecord } | undefined)?.body;
  }

  saveCase(entry: LabeledCase): Promise<void> {
    return this.#add("lines_cases", entry);
  }

  labeledCases(): Promise<LabeledCase[]> {
    return this.#all<LabeledCase>("lines_cases");
  }
}
