// A database that goes silent at one question. The answer is lost before what was asked is done, or after: whoever asked cannot tell which.
type Pool = { query(sql: string, values?: unknown[]): Promise<{ rows: Record<string, unknown>[] }> };
/** What pg says when an answer has not come in the time it has for one. */
const timedOut = () => new Error("Query read timeout");

/**
 * `at` is which questions are met by silence, `done` whether they were done all the same, and `times` how many are, before it answers again.
 * `back()` ends the silence. `lost` counts the answers that did not come.
 */
export function silentPool(pool: Pool, { at = /./, done, times = Infinity }: { at?: RegExp; done: boolean; times?: number }) {
  const s = {
    lost: 0,
    asked: [] as string[],
    back: () => void (times = 0),
    query: async (sql: string, values: unknown[] = []) => {
      s.asked.push(sql);
      if (s.lost >= times || !at.test(sql)) return pool.query(sql, values);
      s.lost += 1;
      if (done) await pool.query(sql, values);
      throw timedOut();
    },
  };
  return s;
}
