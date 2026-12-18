// What a call costs at each signed model, for the ask tool's description, by Nate's G2 redo order of Dec 18. The Gateway's
// list of models is public: reading it needs no key, and sends nothing of anyone's. It is read in production
// alone, and only when a signed-in person's agent asks for the tool list, who may wait a second at most. So Lines starts with no
// call of its own, and nothing in Slack ever waits. With no list, the price is left out, never made up, and each answer still
// says its cost.
import type { Job } from "@eve-lines/lane";
import { listModels, type RaceModel } from "@eve-lines/race";

import type { Env } from "./where";

export type Prices = ReadonlyMap<string, Pick<RaceModel, "usdPerInputToken" | "usdPerCall">>;

/** The most the read takes before it is given up. */
export const MOST_WAIT_MS = 1000;
/** How long a list is used before it is read again, behind the next caller's back. */
export const GOOD_FOR_MS = 3600_000;

/** The list, read once. Empty off production, and when it is slow, down, or not what it should be. It never throws. */
export async function readPrices(env: Env = process.env, send: typeof fetch = fetch, wait = MOST_WAIT_MS): Promise<Prices> {
  if (env.VERCEL_ENV !== "production") return new Map();
  try {
    const models = await listModels((input, init) => send(input, { ...init, signal: AbortSignal.timeout(wait) }));
    return new Map(models.map((m) => [m.id, m]));
  } catch {
    return new Map();
  }
}

export interface PriceBook {
  /** The prices as they are now: at once when the list is here, else when the read ends, a second at most. */
  now(): Promise<Prices>;
}

export function priceBook(read: () => Promise<Prices> = readPrices, clock: () => number = Date.now): PriceBook {
  let held: { readonly prices: Prices; readonly at: number } | null = null;
  let reading: Promise<void> | null = null;
  // In a function of its own, so a read that throws at once is a failed read too.
  const once = async () => {
    const prices = await read();
    // An empty list is a read that failed: what was held stays, and the next caller tries again.
    if (prices.size > 0) held = { prices, at: clock() };
  };
  const begin = (): Promise<void> =>
    (reading ??= once()
      .catch(() => {})
      .finally(() => {
        reading = null;
      }));
  return {
    async now() {
      if (held === null) await begin();
      else if (clock() - held.at > GOOD_FOR_MS) void begin();
      return held?.prices ?? new Map();
    },
  };
}

/** The one this Lines uses. */
export const prices = priceBook();

/**
 * The issue a price is said for, its title and body together, since the price is said before the issue is known. The middle one of
 * vercel/eve's public issues is about 2,400 characters, and this counts a few more tokens than a model bills, so what it says is
 * near what that one costs. A long issue costs more, and the words say so: Dec 18, one of 5,039 characters cost $0.000074.
 */
const ISSUE_CHARACTERS = 2000;

/**
 * About what one call of this rule costs, in words. Tokens are counted as a race counts them: a third of the characters sent,
 * and 200 besides. It says the length it stands for, unless the model charges the same for any. Null where the model's price is
 * not known, or is nothing the list says.
 */
export function aboutACall(job: Pick<Job, "instructions" | "options">, model: string, prices: Prices): string | null {
  const price = prices.get(model);
  if (price === undefined || !(price.usdPerInputToken > 0 || price.usdPerCall > 0)) return null;
  const tokens = Math.ceil((JSON.stringify([job.instructions, job.options]).length + ISSUE_CHARACTERS) / 3) + 200;
  const usd = tokens * price.usdPerInputToken + price.usdPerCall;
  // Two figures, in plain digits: never 4.3e-5.
  const places = Math.max(2, 1 - Math.floor(Math.log10(usd)));
  const about = `About $${usd.toFixed(Math.min(places, 12))} a call`;
  if (!(price.usdPerInputToken > 0)) return `${about}, whatever the issue's length.`;
  return `${about} for an issue of ${ISSUE_CHARACTERS.toLocaleString("en-US")} characters, title and body together. A longer issue costs more.`;
}
