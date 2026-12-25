// Applications, Phase J, by Nate's order of Dec 19, items 7 to 9: one list of what may ask this Lines' signed rules, for both ways in, a
// key and a sign-in; making a key; and Disconnect. Lines' own routes over the sign-in server's and the key plugin's tables. It grew from
// G2 redone, Nate's order of Dec 18, item 3, which listed each agent a person signed in.
//
// The server decides who sees and ends what, by the orchestrator's calls of Dec 19: the owner sees every one and may end any, since each
// ask spends the owner's AI Gateway; everyone else, an admin too, only their own. Anyone who sends another's id hears just what they
// would for one that is not there. A key the owner ended stays 30 days in its person's list, to say so; one its person ended goes.
//
// Disconnect of one that signed in takes away the person's Allow for it and every token it was given, access and refresh, so it is out
// on its next call and cannot get another token without asking again. Disconnect of a key turns it off. Taking a person off takes all
// of theirs with their account.
import { kindOf, listOf, mayConnect, OAUTH } from "./agent-access.ts";
import { keyApi } from "./agent-key.ts";
import { KEY_NAME_MOST, KEY_TABLE } from "./agent-plugins.ts";
import { ASKS_TABLE } from "./asks.ts";
import { answer, bodyOf, elsewhereOf, no, type Route } from "./hosted.ts";
import { rowOf } from "./kept.ts";
import type { PeoplePool } from "./people.ts";
import { gaveNoAnswer } from "./no-answer.ts";
import { AT, member, type Outside } from "./sign-in.ts";
import { asking, LOOK_AGAIN, type Step, stepOf, thrown, trouble } from "./trouble.ts";

export const AGENTS = `${AT}/agents`;
export { OAUTH };

/** What the channel hands these routes beside the rest: the rules the ask tool answers now, by name, in its order. */
export type RulesOn = () => readonly string[];

const NOT_YOURS = "Only this Lines' owner, its admins and its members connect an application.";
/** After a press to make a key: it may be there though its answer was lost, and a key is said once. */
const KEY_MAY_BE = "A key may have been made that no one has seen. If it is in your list, disconnect it. Then make another.";
const NOT_THERE = "That application is not one you connected. Nothing changed.";
const NO_NAME = `It needs a name, up to ${KEY_NAME_MOST} characters.`;
const NO_KEYS = "This Lines cannot make keys yet. An application that signs in can connect.";
const NO_TABLES = "This Lines has not made its tables for applications yet, so no key can be made and no ask is counted. It tries again by itself. If this stays, its owner runs agents/brief/tables.sql in its database.";
/** How long a key the owner ended stays in its person's list. */
export const ENDED_DAYS = 30;
/** A key's id, as Better Auth makes one. */
const KEY_ID = /^[A-Za-z0-9_-]{8,64}$/;
/** Postgres' own code for a table that is not there. */
const notMade = (e: unknown): boolean => (e as { code?: unknown } | null)?.code === "42P01";
const iso = (v: unknown): string | null => (v ? new Date(v as string).toISOString() : null);
const hostOf = (address: string): string | null => {
  try {
    return new URL(address).host || null;
  } catch {
    return null;
  }
};
/** Where an agent's sign-in is sent back to, as a person reads it: this computer, or a host that is not it. */
export const thisComputer = (host: string | null): boolean => !!host && /^(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/i.test(host);

/**
 * One that signed in, as its own claims name it, and what Lines knows of it: the host its metadata came from, when its client id is
 * an address, and where its sign-in is sent back to.
 */
export function agentOf(r: Record<string, unknown>) {
  const clientId = String(r["clientId"]);
  const sentTo = [...new Set(listOf(r["redirectUris"]).map(hostOf).filter((h): h is string => !!h))];
  return {
    clientId,
    name: typeof r["name"] === "string" && r["name"].trim() ? r["name"].trim() : clientId,
    from: /^https:\/\//.test(clientId) ? hostOf(clientId) : null,
    sentTo,
    elsewhere: sentTo.some((h) => !thisComputer(h)),
    since: iso(r["createdAt"]),
  };
}

/** Every ask of one connection, added up. A stopped one is no ask: it is neither counted nor the last. */
const tally = (where: string) => `cross join lateral (select count(*) filter (where s."outcome" <> 'stopped')::int as "asks", sum(s."costUsd") filter (where s."outcome" <> 'stopped') as "spent",
    count(*) filter (where s."outcome" <> 'stopped' and s."costUsd" is null)::int as "unsaid", max(s."at") filter (where s."outcome" <> 'stopped') as "lastAt",
    (array_agg(s."rule" order by s."at" desc) filter (where s."outcome" <> 'stopped'))[1] as "lastRule", max(s."at") filter (where s."outcome" = 'stopped') as "stoppedAt"
  from "${ASKS_TABLE}" s where ${where}) t`;
const WHOSE = `u."name" as "whoName", u."login" as "whoLogin"`;

/** One application in the list. `by` and `person` are there only in the owner's list, on another person's. */
export type Application = {
  way: "key" | "signed-in";
  id: string;
  name: string;
  /** A key's first characters. */
  first?: string | null;
  /** Where one that signed in came from, and where its sign-in goes. */
  from?: string | null;
  sentTo?: readonly string[];
  elsewhere?: boolean;
  /** It only reads: it can ask no rule. */
  reads?: true;
  since: string | null;
  /** Connected before this Lines counted asks, so it may have asked already. */
  early: boolean;
  by?: string;
  person?: string;
  asks: number;
  spent: number;
  /** How many asks did not say what they cost. They are not in `spent`. */
  unsaid: number;
  last: { at: string | null; rule: string | null } | null;
  /** When the guard last stopped it. */
  stopped: string | null;
  /** When the owner ended it, on its person's own list. */
  ended?: string;
};

export function agentRoutes(pool: () => PeoplePool, outside: Outside, rulesOn?: RulesOn): Route[] {
  const query = (sql: string, values: unknown[] = []) => asking("the database", async () => (await pool().query(sql, values)).rows);

  const counted = (r: Record<string, unknown>, since: unknown, began: string | null) => ({
    since: iso(since),
    early: !!began && !!since && new Date(since as string) < new Date(began),
    asks: Number(r["asks"] ?? 0),
    spent: Number(r["spent"] ?? 0),
    unsaid: Number(r["unsaid"] ?? 0),
    last: r["lastAt"] ? { at: iso(r["lastAt"]), rule: typeof r["lastRule"] === "string" ? r["lastRule"] : null } : null,
    stopped: iso(r["stoppedAt"]),
  });
  /** Whose it is, said only to the owner, of another person's. */
  const whose = (r: Record<string, unknown>, mine: string) => (r["userId"] === mine ? {} : { by: String(r["whoName"] || r["whoLogin"] || "Someone here"), person: String(r["userId"]) });

  async function signedIn(mine: string, all: boolean, began: string | null | undefined): Promise<Application[]> {
    // Asks from before this Allow are another connection's: one that was ended, and signed in again.
    const asks = began === undefined ? `cross join (select 0 as "asks") t` : tally(`s."way" = 'signed-in' and s."connection" = c."clientId" and s."userId" = c."userId" and s."at" >= c."createdAt"`);
    const rows = await query(
      `select c."clientId", c."createdAt", c."userId", c."scopes", k."name", k."redirectUris", ${WHOSE}, t.* from "${OAUTH.consent}" c
       left join "${OAUTH.client}" k on k."clientId" = c."clientId" left join "lines_user" u on u."id" = c."userId" ${asks}
       where c."userId" = $1 or $2::boolean order by c."createdAt" desc`,
      [mine, all],
    );
    return rows.map((r) => {
      const { clientId, name, from, sentTo, elsewhere } = agentOf(r);
      return { way: "signed-in", id: clientId, name, from, sentTo, elsewhere, ...(kindOf(r["scopes"]) === "read" ? { reads: true as const } : {}), ...whose(r, mine), ...counted(r, r["createdAt"], began ?? null) };
    });
  }
  async function keys(mine: string, all: boolean, began: string | null): Promise<Application[]> {
    const rows = await query(
      `select k."id", k."name", k."start", k."referenceId" as "userId", k."createdAt", case when k."enabled" then null else e."at" end as "endedAt", ${WHOSE}, t.* from "${KEY_TABLE}" k
       join "lines_user" u on u."id" = k."referenceId" left join "lines_keys_ended" e on e."key" = k."id" ${tally(`s."way" = 'key' and s."connection" = k."id" and s."userId" = k."referenceId"`)}
       where (k."enabled" and (k."referenceId" = $1 or $2::boolean))
          or (not k."enabled" and k."referenceId" = $1 and e."by" = 'owner' and e."at" > now() - make_interval(days => ${ENDED_DAYS}))
       order by k."createdAt" desc`,
      [mine, all],
    );
    return rows.map((r) => ({
      way: "key",
      id: String(r["id"]),
      name: String(r["name"] ?? ""),
      first: typeof r["start"] === "string" ? r["start"] : null,
      ...whose(r, mine),
      ...counted(r, r["createdAt"], began),
      ...(r["endedAt"] ? { ended: iso(r["endedAt"])! } : {}),
    }));
  }

  /**
   * What a page that waits for a first ask asks again and again, so it reads one row and adds nothing up: the first ask of one key, or
   * the first that came since a moment from any that this person signed in. A stopped one does not count.
   */
  async function firstAsk(mine: string, waits: URLSearchParams): Promise<Response> {
    const [key, since] = [waits.get("key"), waits.get("since")];
    const at = since === null ? null : new Date(since);
    if (key !== null ? !KEY_ID.test(key) : !at || Number.isNaN(at.getTime())) return no(400, "That is not a thing Lines can wait for.");
    const [row] = await query(
      `select "connection", "name", "rule", "at" from "${ASKS_TABLE}" where "userId" = $1 and "outcome" <> 'stopped' and ${key !== null ? `"way" = 'key' and "connection" = $2` : `"way" = 'signed-in' and "at" >= $2::timestamptz`} order by "at" limit 1`,
      [mine, key ?? at!.toISOString()],
    );
    return answer(200, { asked: row ? { id: String(row["connection"]), name: row["name"] ?? null, rule: row["rule"] ?? null, at: iso(row["at"]) } : null });
  }

  const read = member(async (request, who) => {
    if (!mayConnect(who.role)) return no(403, NOT_YOURS);
    try {
      const mine = await rowOf(query, who);
      if (!mine) return no(401, "Sign in again.");
      const said = new URL(request.url).searchParams;
      // The agent an Allow page asks about: as the sign-in server keeps it from its own metadata, once a person who may connect sent it.
      const asked = said.get("client");
      if (asked !== null) {
        const [client] = await query(`select "clientId", "name", "redirectUris", null as "createdAt" from "${OAUTH.client}" where "clientId" = $1`, [asked]);
        return client ? answer(200, { agent: agentOf(client) }) : no(404, "Lines does not know that agent. Start again from your agent.");
      }
      if (said.has("waits")) return await firstAsk(mine, said);
      const all = who.role === "owner";
      const page = { now: new Date().toISOString(), rule: rulesOn ? (rulesOn()[0] ?? null) : undefined, ...(elsewhereOf(outside.env) ? { elsewhere: true } : {}) };
      try {
        const [first] = await query(`select "at" from "lines_asks_since" where "id" = 1`);
        const began = iso(first?.["at"]);
        const applications = [...(await keys(mine, all, began)), ...(await signedIn(mine, all, began))].sort((a, b) => String(b.since).localeCompare(String(a.since)));
        return answer(200, { ...page, began, keys: keyApi(outside) !== null, applications });
      } catch (e) {
        if (!notMade(thrown(e))) throw e;
        // This build's tables are not there yet. What signed in is listed and can be ended as before, and the page says what is missing.
        return answer(200, { ...page, began: null, keys: false, missing: NO_TABLES, applications: await signedIn(mine, all, undefined) });
      }
    } catch (e) {
      return no(503, notMade(thrown(e)) ? NO_TABLES : "This Lines could not reach its database, so your applications could not be read. What is connected has not changed.");
    }
  }, outside);

  /** Makes a key for the person who pressed. It is in this one answer, and nowhere else: what is kept is its hash. */
  async function makeKey(mine: string, said: unknown, step: Step): Promise<Response> {
    const name = typeof said === "string" ? said.replace(/[\p{Cc}\p{Cf}]/gu, " ").replace(/\s+/gu, " ").trim() : "";
    if (!name || name.length > KEY_NAME_MOST) return no(400, NO_NAME);
    const api = keyApi(outside);
    if (!api) return no(409, NO_KEYS);
    try {
      const made = await asking("the database", () => api.createApiKey({ body: { userId: mine, name } }));
      return answer(200, { id: made.id, name, first: made.start, at: iso(made.createdAt), key: made.key });
    } catch (e) {
      step.next = KEY_MAY_BE;
      // Where the database answered, it may be that the table is not there, which Better Auth does not say.
      const [there] = gaveNoAnswer(thrown(e)) ? [] : await query(`select to_regclass('"${KEY_TABLE}"') is not null as "there"`);
      return there?.["there"] === false ? no(503, NO_TABLES) : trouble(e, step);
    }
  }

  const write = member(async (request, who) => {
    if (!mayConnect(who.role)) return no(403, NOT_YOURS);
    const b = await bodyOf(request);
    const what = b?.["do"];
    const [id, person] = [what === "disconnect" ? b?.["clientId"] : b?.["id"], b?.["person"]];
    const ends = (what === "end-key" && typeof id === "string" && KEY_ID.test(id)) || (what === "disconnect" && typeof id === "string" && id.length > 0 && id.length <= 2048);
    if (!(what === "make-key" || ends) || (person !== undefined && typeof person !== "string")) return no(400, "That is not a press Lines knows. Nothing changed.");
    const step = stepOf(request, LOOK_AGAIN);
    step.doing = String(what);
    try {
      const mine = await rowOf(query, who);
      if (!mine) return no(401, "Sign in again.");
      if (what === "make-key") return await makeKey(mine, b?.["name"], step);
      const all = who.role === "owner";
      if (what === "end-key") {
        // One statement: it is turned off, and who did it is kept, or neither.
        const gone = await query(
          `with off as (update "${KEY_TABLE}" set "enabled" = false, "updatedAt" = now() where "id" = $1 and "enabled" and ("referenceId" = $2 or $3::boolean) returning "id", "referenceId")
           insert into "lines_keys_ended" ("key", "by") select "id", case when "referenceId" = $2 then 'person' else 'owner' end from off returning "key"`,
          [id, mine, all],
        );
        return gone.length ? answer(200, { disconnected: true }) : no(404, NOT_THERE);
      }
      const whom = person ?? mine;
      if (whom !== mine && !all) return no(404, NOT_THERE);
      // Every token first, then the Allow: a refresh in between finds no token to refresh, and after it no Allow to ask under.
      await query(`delete from "${OAUTH.refresh}" where "userId" = $1 and "clientId" = $2`, [whom, id]);
      await query(`delete from "${OAUTH.access}" where "userId" = $1 and "clientId" = $2`, [whom, id]);
      const gone = await query(`delete from "${OAUTH.consent}" where "userId" = $1 and "clientId" = $2 returning "clientId"`, [whom, id]);
      return gone.length ? answer(200, { disconnected: true }) : no(404, NOT_THERE);
    } catch (e) {
      return notMade(thrown(e)) ? no(503, NO_TABLES) : trouble(e, step);
    }
  }, outside);

  return [
    { method: "GET", path: AGENTS, handler: read },
    { method: "POST", path: AGENTS, handler: write },
  ];
}
