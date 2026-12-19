// Every ask an application makes, Phase J, by Nate's order of Dec 19, items 9 to 11: which application asked which rule, how it ended
// and what it cost, and never a word of what was asked; and the one guard, against a loop that runs away. The ask tool in agents/brief
// calls both, in the order they are here. Both work for one that signed in and for one with a key, though only a key is counted by the
// minute: the orchestrator's call, Dec 19. It is apart from the Brief's own call log, so an ask never counts toward the Brief's day.
import type { PeoplePool } from "./people.ts";
import { OAUTH } from "./agent-access.ts";

export const ASKS_TABLE = "lines_asks";
export const MINUTES_TABLE = "lines_ask_minutes";

/** How many asks one key may make in one minute of the clock. The number is the orchestrator's call, Dec 19, by the order's item 11. */
export const ASKS_A_MINUTE = 60;

/** Which application is asking: `id` is its key's id, or its client id where it signed in. `name` is its key's name. */
export type Connection = { readonly way: "key" | "signed-in"; readonly id: string; readonly userId: string; readonly name?: string | null };

/**
 * How an ask ended. "not on" is a name that is no rule that is signed and on. "failed" is a model call that did not answer. "stopped" is
 * the first ask the guard stopped in a minute, the only one of that minute that is kept.
 */
export const OUTCOMES = ["sure", "likely", "approval required", "not on", "failed", "stopped"] as const;
export type Outcome = (typeof OUTCOMES)[number];

/** `n` is which ask of this minute it is, from 1. `may` is whether it goes on. `firstStop` is the one to keep. `again` is in seconds. */
export type MayAsk = { readonly n: number; readonly may: boolean; readonly firstStop: boolean; readonly again: number };

/**
 * Counts this ask, and says whether it may go on. One statement, so it is one step for every copy of the server at once, and the minute
 * is the database's own, so every copy means the same one. It throws where the database does not answer: then nothing may be asked.
 */
export async function mayAsk(pool: PeoplePool, { way, id }: Connection, at: Date | null = null): Promise<MayAsk> {
  if (way !== "key") return { n: 1, may: true, firstStop: false, again: 0 };
  const [row] = (
    await pool.query(
      `insert into "${MINUTES_TABLE}" ("key", "minute", "n") values ($1, date_trunc('minute', coalesce($2::timestamptz, now())), 1)
       on conflict ("key") do update set "n" = case when "${MINUTES_TABLE}"."minute" = excluded."minute" then "${MINUTES_TABLE}"."n" + 1 else 1 end, "minute" = excluded."minute"
       returning "n", ceil(60 - extract(second from coalesce($2::timestamptz, now())))::int as "again"`,
      [id, at?.toISOString() ?? null],
    )
  ).rows;
  const n = Number(row?.["n"]);
  if (!Number.isInteger(n) || n < 1) throw new Error("The asks of this minute could not be counted.");
  return { n, may: n <= ASKS_A_MINUTE, firstStop: n === ASKS_A_MINUTE + 1, again: Math.max(1, Number(row?.["again"]) || 1) };
}

/** What an application is told when the guard stops it, in one plain sentence: the number, that it cost nothing, and when to ask again. */
export const stoppedWhy = (again: number): string => `This key has asked ${ASKS_A_MINUTE} times this minute, the most Lines allows, so no model was called and it cost nothing: ask again in ${again} ${again === 1 ? "second" : "seconds"}.`;

/** `rule` is null where the name asked is no rule that is on: it would be the caller's own words. `costUsd` is null where no cost was said. */
export type Asked = { readonly rule: string | null; readonly model: string | null; readonly outcome: Outcome; readonly costUsd: number | null };

/**
 * Keeps one row of an ask. It throws where it cannot, and the answer must go out all the same. The application's name is kept as it was
 * then, so the row still says who asked after it is disconnected, or its person is gone.
 */
export async function keepAsk(pool: PeoplePool, { way, id, userId, name = null }: Connection, { rule, model, outcome, costUsd }: Asked): Promise<void> {
  if (!OUTCOMES.includes(outcome)) throw new Error("That is not a way an ask ends.");
  const cost = typeof costUsd === "number" && Number.isFinite(costUsd) && costUsd >= 0 ? costUsd : null;
  await pool.query(
    `insert into "${ASKS_TABLE}" ("id", "way", "connection", "userId", "name", "rule", "model", "outcome", "costUsd")
     values ($1, $2::text, $3::text, $4, case when $2::text = 'signed-in' then coalesce($5, (select "name" from "${OAUTH.client}" where "clientId" = $3::text)) else $5 end, $6, $7, $8, $9)`,
    [crypto.randomUUID(), way, id, userId, name, outcome === "not on" ? null : rule, model, outcome, cost],
  );
}
