// How many tries a visitor has made this hour. It keeps a salted hash that changes each hour, an hour, and a count:
// never an address, and nothing typed. An hour that has passed is cleared as the next one is counted.
import { createHmac } from "node:crypto";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

import type { Sql } from "@eve-lines/lane";

export const TRIES_AN_HOUR = 20;

export interface Tries {
  /** Counts one try, and says how many this visitor has made this hour, this one among them. */
  count(visitor: string, hour: string): Promise<number>;
}

/** Made once, beside the store's own tables. */
export const TRIES_TABLE = `CREATE TABLE IF NOT EXISTS lines_tries (visitor text NOT NULL, hour text NOT NULL, n integer NOT NULL, PRIMARY KEY (visitor, hour))`;

/** One statement, so a hundred tries at once are counted as a hundred. */
export class PostgresTries implements Tries {
  readonly #sql: Sql;

  constructor(sql: Sql) {
    this.#sql = sql;
  }

  async count(visitor: string, hour: string): Promise<number> {
    const { rows } = await this.#sql.query(
      `WITH passed AS (DELETE FROM lines_tries WHERE hour < $2)
       INSERT INTO lines_tries (visitor, hour, n) VALUES ($1, $2, 1)
       ON CONFLICT (visitor, hour) DO UPDATE SET n = lines_tries.n + 1
       RETURNING n`,
      [visitor, hour],
    );
    return Number((rows[0] as { n: unknown }).n);
  }
}

/** On one machine, for a proof. */
export class FileTries implements Tries {
  readonly #path: string;

  constructor(dir: string) {
    mkdirSync(dir, { recursive: true });
    this.#path = join(dir, "tries.json");
  }

  async count(visitor: string, hour: string): Promise<number> {
    let kept: { hour: string; visitors: Record<string, number> } = { hour, visitors: {} };
    try {
      kept = JSON.parse(readFileSync(this.#path, "utf8"));
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
    }
    if (kept.hour !== hour) kept = { hour, visitors: {} };
    const n = (kept.visitors[visitor] ?? 0) + 1;
    kept.visitors[visitor] = n;
    writeFileSync(this.#path, JSON.stringify(kept));
    return n;
  }
}

/** The hour a moment is in, as 2026-12-10T19. */
export function hourOf(now: Date): string {
  return now.toISOString().slice(0, 13);
}

/** An address as it counts: a whole IPv6 network is one visitor, since one person can hold all of it. */
function asCounted(address: string): string {
  if (!address.includes(":") || /^::ffff:\d/i.test(address)) return address;
  const [head = "", tail = ""] = address.toLowerCase().split("::");
  const groups = head.split(":").filter(Boolean);
  const after = tail.split(":").filter(Boolean);
  while (groups.length + after.length < 8) groups.push("0");
  return [...groups, ...after].slice(0, 4).map((g) => g.padStart(4, "0")).join(":");
}

/** Who a request is from: a salted hash, new each hour, so it cannot be followed from one hour to the next. */
export function visitorOf(headers: Headers, salt: string, hour: string): string {
  // Vercel writes these itself. A request with none is counted with every other such request.
  const address = (headers.get("x-vercel-forwarded-for") ?? headers.get("x-real-ip") ?? "").split(",")[0]!.trim() || "none";
  return createHmac("sha256", salt).update(`${hour}\n${asCounted(address)}`).digest("hex").slice(0, 32);
}
