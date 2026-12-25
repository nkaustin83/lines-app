// The real Better Auth over a real Postgres in memory, whose answers stop at a question. What the library does with a silence is its own
// affair, and it hides some of them. So a test of what a person is told then goes through it, and never through a stand-in that throws.
import { readFileSync } from "node:fs";

import { PGlite } from "@electric-sql/pglite";
import { betterAuth } from "better-auth";
import { getMigrations } from "better-auth/db/migration";

import { CLIENT_SECRET, madeUpAuth, madeUpGitHub } from "../server/made-up-auth.mjs";
import { type Auth, callback, type Env, type Outside, ROUTES, signIn, signInOptions } from "../server/sign-in.ts";

export const GITHUB: Env = { BETTER_AUTH_SECRET: "a made-up Secret 4 the tests, long enough", LINES_GITHUB_CLIENT_ID: "Iv23made", LINES_GITHUB_CLIENT_SECRET: CLIENT_SECRET };
type Rows = { rows: Record<string, unknown>[] };
export type Pool = { query(sql: string, values?: unknown[]): Promise<Rows> };

/**
 * Which questions are met by silence: from which, of those that ask of this value, how many, whether they were done all the same, and what is
 * thrown. Or no connection is had for them, `line`.
 */
type Silence = { from: number; of?: string; times?: number; done?: boolean; as?: Error; line?: boolean };

export async function realLibrary(env: Env, kit: Record<string, unknown> = {}) {
  const made = await madeUpAuth({ betterAuth, getMigrations, PGlite, signInOptions }, env, kit);
  await (made.db as unknown as PGlite).exec(readFileSync(new URL("../server/tables.sql", import.meta.url), "utf8"));
  const real = made.pool as Pool;
  let silence: Silence | null = null;
  const s = { asked: 0, lost: 0, gitHub: madeUpGitHub() };
  const query = async (sql: string, values?: unknown[]) => {
    if (silence?.of && !values?.includes(silence.of)) return real.query(sql, values);
    s.asked += 1;
    if (!silence || s.asked < silence.from || s.lost >= (silence.times ?? Infinity)) return real.query(sql, values);
    s.lost += 1;
    if (silence.done) await real.query(sql, values);
    // What pg says when an answer has not come in the time it has for one.
    throw silence.as ?? new Error("Query read timeout");
  };
  const connect = async () => {
    // The library takes a connection for each question, so the one it is not given is that question's.
    if (silence?.line && s.asked + 1 >= silence.from && s.lost < (silence.times ?? Infinity)) {
      Object.assign(s, { asked: s.asked + 1, lost: s.lost + 1 });
      throw new Error("timeout exceeded when trying to connect");
    }
    return { query, release() {} };
  };
  const pool = { query, connect, end: async () => {} };
  const auth = betterAuth({ ...signInOptions(env, pool as never, kit as never), logger: { disabled: true } } as never) as unknown as Auth;

  let places = 0;
  /** A browser, with its own cookies and its own network, on this Lines' own page. */
  const browser = () => {
    const jar = new Map<string, string>();
    places += 1;
    const from = `198.51.${Math.floor(places / 250)}.${places % 250}`;
    const take = (r: Response) => {
      for (const c of r.headers.getSetCookie()) {
        const [pair = ""] = c.split(";");
        const name = pair.slice(0, pair.indexOf("="));
        if (/Max-Age=0(;|$)/.test(c)) jar.delete(name);
        else jar.set(name, pair.slice(pair.indexOf("=") + 1));
      }
      return r;
    };
    const ask = (path: string, body?: object, form = false) =>
      new Request(`${env["BETTER_AUTH_URL"]}${path}`, {
        headers: { origin: env["BETTER_AUTH_URL"]!, "x-forwarded-for": from, "sec-fetch-site": "same-origin", cookie: [...jar].map(([k, v]) => `${k}=${v}`).join("; "), ...(body ? { "content-type": form ? "application/x-www-form-urlencoded" : "application/json" } : {}) },
        ...(body ? { method: "POST", body: form ? new URLSearchParams(body as Record<string, string>).toString() : JSON.stringify(body) } : {}),
      });
    /** To GitHub, and the address it would send them back to. */
    const toGitHub = async (outside: Outside, path: string = ROUTES.in) => {
      const to = new URL(take(await signIn(ask(path), outside)).headers.get("location") ?? "https://nowhere.example");
      s.gitHub.challenge = to.searchParams.get("code_challenge") ?? "";
      return `${ROUTES.back}?code=good&state=${to.searchParams.get("state")}`;
    };
    /** In, by the made-up GitHub. */
    const comes = async (outside: Outside) => {
      const real = globalThis.fetch;
      globalThis.fetch = (...a) => s.gitHub.fetch(...a);
      try {
        take(await callback(ask(await toGitHub(outside)), outside));
      } finally {
        globalThis.fetch = real;
      }
    };
    return { jar, take, ask, toGitHub, comes };
  };
  return {
    s, auth, pool, browser,
    rows: made.rows as (table: string) => Promise<Record<string, unknown>[]>,
    db: made.db as { query(sql: string, values?: unknown[]): Promise<Rows> },
    /** From here on, questions are counted from one, and these are met by silence. None, with nothing given. */
    silent: (now: Silence | null = null) => {
      silence = now;
      Object.assign(s, { asked: 0, lost: 0 });
    },
    end: () => made.db.close(),
  };
}
export type Browser = ReturnType<Awaited<ReturnType<typeof realLibrary>>["browser"]>;
