// One ask over MCP, from an application a person connected: the guard before it, and its row after it. Phase J, Nate's order of
// Dec 19, items 9 to 11. The workbench's server/asks.ts counts and keeps; this says when, and holds what must not go wrong:
//   - a key's ask is counted before anything else, so a loop that runs away reaches no model, whatever rule it names;
//   - an ask that ran leaves one row, however it ended;
//   - a row that cannot be written never takes back, or holds up for long, an answer a model was already paid for.
import { waitUntil } from "@vercel/functions";

import { type Asked, type Connection, type MayAsk, stoppedWhy } from "../../../../apps/workbench/server/asks.ts";
import type { CallEnded, RuleAnswer } from "./mcp";

/** The workbench's two functions, on the database this Lines has. */
export interface Asks {
  /** Counts this ask, and says whether it may go on. It throws when it cannot count. */
  may(who: Connection): Promise<MayAsk>;
  /** Writes the row, or throws. No title, no body and no ticket is ever handed over, so none can be kept. */
  keep(who: Connection, row: Asked): Promise<void>;
}

/** How long an answer waits for its row. A row still being written then goes on by itself. */
export const KEEP_MS = 2000;

/** What a key past the guard is told. It is no spending cap: Nate's word of Dec 11 stands. */
export const stopped = (name: string, again: number): RuleAnswer => ({ rule: name.slice(0, 64), status: "too many asks", why: stoppedWhy(again), costUsd: 0 });

/** Runs one ask for one who was let in: `name` as it was asked, `rule` when it is one that is on. */
export async function oneAsk(who: Connection, name: string, rule: string | null, asks: Asks, run: (ended: (how: CallEnded) => void) => Promise<RuleAnswer>, keepMs = KEEP_MS): Promise<RuleAnswer> {
  if (who.way === "key") {
    // Where the count cannot be made, this throws, and nothing is asked and nothing spent.
    const { may, firstStop, again } = await asks.may(who);
    if (!may) {
      // The first one stopped in a minute leaves a row, so its person sees it. The rest would only fill the table.
      if (firstStop) await keep(who, { rule, model: null, outcome: "stopped", costUsd: 0 }, asks, keepMs);
      return stopped(name, again);
    }
  }
  // Until something says otherwise, it failed before any model was asked.
  let how: CallEnded = { model: null, outcome: "failed", costUsd: 0 };
  try {
    return await run((ended) => void (how = ended));
  } finally {
    await keep(who, { rule, ...how }, asks, keepMs);
  }
}

/** It never throws. */
async function keep(who: Connection, row: Asked, asks: Asks, keepMs: number): Promise<void> {
  const kept = (async () => {
    try {
      await asks.keep(who, row);
    } catch (error) {
      // The name alone: a message could quote a query.
      console.error(`MCP: an ask was answered and its row could not be kept: ${error instanceof Error ? error.name : "unknown"}`);
    }
  })();
  let timer: NodeJS.Timeout | undefined;
  const late = new Promise<true>((ok) => (timer = setTimeout(ok, keepMs, true)));
  if ((await Promise.race([kept, late])) === true) waitUntil(kept);
  clearTimeout(timer);
}
