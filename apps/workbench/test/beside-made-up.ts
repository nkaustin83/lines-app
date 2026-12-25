// Every question the server asks Postgres in a test is asked of the walk's made-up database too, over the same rows: review/made-up-database.ts.
// Both must give the same answer, refuse by the same code, and leave the same rows. So the walk never shows a race the real one would not.
import assert from "node:assert/strict";

import { madeUpDatabase, type Tables } from "../review/made-up-database.ts";

type Row = Record<string, unknown>;
type Pool = { query(sql: string, values?: unknown[]): Promise<{ rows: Row[] }> };
type Got = { rows: Row[] } | { code: unknown; error: unknown };

/** Each reads the clock for itself, one after the other, on a machine that may be busy. */
const APART_MS = 10_000;
const TIMES = new Set(["started_at", "ended_at", "at"]);
const plain = (v: unknown): any => JSON.parse(JSON.stringify(v ?? null));

/** The same rows, but for how far apart two readings of the clock are. */
function same(real: Row[], made: Row[], what: string): void {
  const [a, b] = [plain(real) as Row[], plain(made) as Row[]];
  for (const [i, row] of a.entries())
    for (const name of TIMES) {
      const other = b[i];
      if (!other || typeof row[name] !== "string" || typeof other[name] !== "string") continue;
      const apart = Math.abs(Date.parse(row[name]) - Date.parse(other[name]));
      assert.ok(apart < APART_MS, `${what}: ${name} is ${apart} ms apart`);
      other[name] = row[name];
    }
  assert.deepEqual(b, a, what);
}

/** Where the two were not the same. A server may take a fault for its database's and go on, so each file looks here after every test. */
const apart: string[] = [];
export const sameAsPostgres = (): void => assert.deepEqual(apart.splice(0), []);

/** One question at a time, whichever server asks it, so the rows that both are asked over are the same. */
let last: Promise<unknown> = Promise.resolve();

export function besideMadeUp(pool: Pool): Pool {
  // The newest race first, as the walk keeps them.
  const tables = async (): Promise<Tables> => ({
    races: plain((await pool.query(`select * from lines_races order by started_at desc`)).rows),
    labels: plain((await pool.query(`select * from "lines_labels" order by "rule", "subject"`)).rows),
  });
  const sorted = ({ races, labels }: Tables): Row[] => [...races].sort((a, b) => (String(a["id"]) < String(b["id"]) ? -1 : 1)).concat([...labels].sort((a, b) => (`${a["rule"]} ${a["subject"]}` < `${b["rule"]} ${b["subject"]}` ? -1 : 1)));
  const got = (work: Promise<{ rows: Row[] }>): Promise<Got> => work.catch((error: unknown) => ({ code: (error as { code?: unknown }).code, error }));
  const ask = async (sql: string, values?: unknown[]): Promise<{ rows: Row[] }> => {
    const over = await tables();
    const real = await got(pool.query(sql, values));
    const made = await got(madeUpDatabase(over).query(sql, values));
    const what = sql.replace(/\s+/g, " ").slice(0, 90);
    if ("error" in real) {
      assert.equal("error" in made ? made.code : "an answer", real.code, `refused: ${what}`);
      throw real.error;
    }
    if ("error" in made) throw made.error;
    same(real.rows, made.rows, what);
    same(sorted(await tables()), sorted(over), `the rows after: ${what}`);
    return real;
  };
  return {
    query: (sql, values) => {
      // The walk holds races and labels. What the other routes ask of the other tables is Postgres' alone here.
      if (!/lines_races|"lines_labels"/.test(sql)) return pool.query(sql, values);
      const next = last.then(() => ask(sql, values)).catch((e: unknown) => {
        if (e instanceof assert.AssertionError || /made-up database does not know/.test(String(e))) apart.push(String(e));
        throw e;
      });
      last = next.catch(() => undefined);
      return next;
    },
  };
}
