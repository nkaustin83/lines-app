// What a person keeps for themselves follows them, shell Part 5, by planning's shell order in Nate's "now" order of Dec 17: their pins,
// their notes, and the opens and pins Suggested is ranked from. One row for each person and each kind, in lines_kept, under their own
// account's own row, which never changes whatever they link or unlink: the orchestrator's decision dec17-notes-who, "notes and pins are seen by the person alone". So every route here reads
// and writes the signed-in person's own rows, and none takes another's id. Their rows go with their account: lines_kept's rows are
// deleted with their lines_user row, and Forget deletes them all at once.
//
// What is kept is what their browser kept before, as it was: never read by a model, and sent nowhere else.
import { answer, bodyOf, no, type Route } from "./hosted.ts";
import type { PeoplePool } from "./people.ts";
import { AT, member, type Outside } from "./sign-in.ts";
import { asking, stepOf, trouble } from "./trouble.ts";

export const KEPT = `${AT}/kept`;

/** The three kinds a person's page keeps here. Anything else their page keeps stays in their browser. */
export const KINDS = ["pins", "notes", "usage"] as const;
export type Kind = (typeof KINDS)[number];
/** Of usage, only what Suggested is ranked from: what they opened, pinned and unpinned. Their presses on cards stay in their browser. */
export const FOLLOWS: readonly string[] = ["open", "pin", "unpin"];
/** As the base keeps them: at most 500 of their uses, the newest. */
export const MOST_USES = 500;
/** No kind may be larger than this, as JSON. */
export const MOST_CHARS = 256_000;
const MAY_BE_HERE_ONLY = "What you keep may be in your browser only.";
const NOT_YET_FORGOTTEN = "What it keeps for you may still be there. Forget it again in a minute.";

/** A person with no row is no one Lines keeps anything for. */
const NO_ROW = "Sign in again, so Lines can keep this for you.";

const isKind = (v: unknown): v is Kind => typeof v === "string" && (KINDS as readonly string[]).includes(v);
const isThing = (v: unknown): v is Record<string, unknown> => !!v && typeof v === "object" && !Array.isArray(v);

/** What is kept of one kind: a list of things, and of usage, only the uses that follow the person, the newest 500. Null: not a list. */
export function keptOf(kind: Kind, value: unknown): Record<string, unknown>[] | null {
  if (!Array.isArray(value) || !value.every(isThing)) return null;
  if (kind !== "usage") return value;
  return value.filter((u) => typeof u["did"] === "string" && FOLLOWS.includes(u["did"])).slice(-MOST_USES);
}

type Query = (sql: string, values?: unknown[]) => Promise<Record<string, unknown>[]>;

/**
 * The person's own row in lines_user, which never changes whatever they link or unlink. A session names one who came by GitHub by
 * GitHub's number, and anyone else by their row: sign-in.ts, signedIn. Their row first, then their number.
 */
export async function rowOf(query: Query, who: { id: string }): Promise<string | null> {
  const [own] = await query(`select "id" from "lines_user" where "id" = $1`, [who.id]);
  if (own) return String(own["id"]);
  const byNumber = await query(`select "id" from "lines_user" where "githubId" = $1 limit 2`, [who.id]);
  return byNumber.length === 1 ? String(byNumber[0]?.["id"]) : null;
}

export function keptRoutes(pool: () => PeoplePool, outside: Outside): Route[] {
  const query = (sql: string, values: unknown[] = []) => asking("the database", async () => (await pool().query(sql, values)).rows);

  /** The signed-in person's own rows: each kind, and when it was last kept. */
  const read = member(async (_request, who) => {
    try {
      const mine = await rowOf(query, who);
      if (!mine) return no(401, NO_ROW);
      const rows = await query(`select "what", "value", "at" from "lines_kept" where "userId" = $1`, [mine]);
      const kept: Partial<Record<Kind, unknown>> = {};
      for (const r of rows) if (isKind(r["what"])) kept[r["what"]] = r["value"];
      return answer(200, { kept });
    } catch {
      return no(503, "This Lines could not reach its database, so what you kept here is only what this browser holds.");
    }
  }, outside);

  /** Keep one kind, in place of what was kept; null takes it away. Or forget every kind. Their own, always. */
  const write = member(async (request, who) => {
    const b = await bodyOf(request);
    const step = stepOf(request, b?.["do"] === "forget" ? NOT_YET_FORGOTTEN : MAY_BE_HERE_ONLY);
    step.doing = b?.["do"] === "forget" ? "forget" : "keep";
    try {
      return await done(b, who);
    } catch (e) {
      return trouble(e, step);
    }
  }, outside);
  const done = async (b: Record<string, unknown> | null, who: { id: string }): Promise<Response> => {
    const mine = await rowOf(query, who);
    if (!mine) return no(401, NO_ROW);
    if (b?.["do"] === "forget") {
      await query(`delete from "lines_kept" where "userId" = $1`, [mine]);
      return answer(200, { forgot: true });
    }
    const { do: what, kind, value } = b ?? {};
    if (what !== "keep" || !isKind(kind)) return no(400, "That is not something Lines keeps. Nothing changed.");
    const kept = value === null ? null : keptOf(kind, value);
    if (value !== null && kept === null) return no(400, "That is not something Lines keeps. Nothing changed.");
    if (kept && JSON.stringify(kept).length > MOST_CHARS) return no(400, "That is too much to keep here. It stays in your browser.");
    if (kept === null || kept.length === 0) await query(`delete from "lines_kept" where "userId" = $1 and "what" = $2`, [mine, kind]);
    else
      await query(
        `insert into "lines_kept" ("userId", "what", "value") values ($1, $2, $3)
         on conflict ("userId", "what") do update set "value" = excluded."value", "at" = now()`,
        [mine, kind, JSON.stringify(kept)],
      );
    return answer(200, { kept: true });
  };

  return [
    { method: "GET", path: KEPT, handler: read },
    { method: "POST", path: KEPT, handler: write },
  ];
}
