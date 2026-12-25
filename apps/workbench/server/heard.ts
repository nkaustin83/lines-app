// What the sign-in library does not tell. Better Auth 1.7.30 gives no session where the database gave no answer (getSessionFromCtx), and one
// error alike for a GitHub that refused to renew a token and one that could not be reached (getValidAccessToken). Both read as a sign-in that
// has ended. So what goes wrong is noted where Lines can see it, at the question itself, for the work that asked it, and whoever waits for
// that work can say what is so. It holds for every place where the library hides an error, a later version's too.
import { AsyncLocalStorage } from "node:async_hooks";

import { gaveNoAnswer } from "./no-answer.ts";
import { asking, thrown, type Who } from "./trouble.ts";

/** What went wrong in one piece of work, known by who was asked, or null: a silence before any other fault. And who is asked just now. */
export type Heard = { was: unknown; of: Who };
export const hears = (): Heard => ({ was: null, of: "the database" });
export const silentIn = (heard: Heard): boolean => gaveNoAnswer(thrown(heard.was));

let all: AsyncLocalStorage<Heard> | null = null;
/** Does the work, with whatever goes wrong at a question of its noted in `heard`. Made at the first use: server/agent-plugins.ts says why. */
export const hearing = <T>(heard: Heard, work: () => Promise<T>): Promise<T> => (all ??= new AsyncLocalStorage()).run(heard, work);

/** Asks one of the two. What goes wrong is noted for the work that asks, and thrown as it was, so the library does with it as it always did. */
export async function noted<T>(who: Who, work: () => Promise<T>): Promise<T> {
  const heard = all?.getStore();
  if (!heard) return work();
  const before = heard.of;
  heard.of = who;
  try {
    return await asking(who, work);
  } catch (e) {
    if (heard.was === null || (!silentIn(heard) && gaveNoAnswer(thrown(e)))) heard.was = e;
    throw thrown(e);
  } finally {
    heard.of = before;
  }
}

/** What the library answers to a request. One that it did not do, with a question that got no answer, is thrown as the silence it was. */
export async function answered(work: () => Promise<Response>): Promise<Response> {
  const heard = hears();
  const got = await hearing(heard, work);
  if (got.status >= 400 && silentIn(heard)) throw heard.was;
  return got;
}

/** The same thing, with some of what it does done by these. All else goes to it as before, whatever it is. */
const dressed = <T extends object>(it: T, by: Record<string, (...given: never[]) => unknown>): T =>
  new Proxy(it, {
    get: (_, name) => {
      if (typeof name === "string" && Object.hasOwn(by, name)) return by[name];
      const own: unknown = Reflect.get(it, name, it);
      return typeof own === "function" ? own.bind(it) : own;
    },
  });
type Asked = { query(...given: unknown[]): Promise<unknown> };
/** A Postgres pool as the library is handed it, with what goes wrong at each of its questions noted. Anything else is given back as it is. */
export function notedPool<D>(database: D): D {
  if (!database || typeof database !== "object" || !("connect" in database) || !("query" in database)) return database;
  const pool = database as unknown as Asked & { connect(): Promise<Asked> };
  const asks = (it: Asked) => (...given: unknown[]) => noted("the database", () => it.query(...given));
  // The library knows a connection again by what it was given for it, so each has one of these and no more.
  const known = new WeakMap<Asked, Asked>();
  const connect = async () => {
    const line = await noted("the database", () => pool.connect());
    const mine = known.get(line) ?? dressed(line, { query: asks(line) });
    known.set(line, mine);
    return mine;
  };
  return dressed(pool, { query: asks(pool), connect }) as unknown as D;
}
