// Your coding agents, G2 redone by Nate's order of Dec 18, item 3: Your account lists each agent a person connected, with
// Disconnect. Lines' own routes over the sign-in server's own tables, the person's rows alone. Disconnect takes away the person's Allow
// for that agent and every token it was given, access and refresh, so the agent is out on its next call and cannot get another
// token without asking again. Taking a person off takes all of theirs with their account.
import { mayConnect, OAUTH } from "./agent-access.ts";
import { answer, bodyOf, no, type Route } from "./hosted.ts";
import { rowOf } from "./kept.ts";
import type { PeoplePool } from "./people.ts";
import { AT, member, type Outside } from "./sign-in.ts";

export const AGENTS = `${AT}/agents`;
export { OAUTH };

const NOT_YOURS = "Only this Lines' owner, its admins and its members connect a coding agent.";
const iso = (v: unknown): string | null => (v ? new Date(v as string).toISOString() : null);
/** A list the sign-in server may keep as a list or as its JSON. */
const listOf = (v: unknown): string[] => {
  if (Array.isArray(v)) return v.filter((x): x is string => typeof x === "string");
  if (typeof v === "string") {
    try {
      return listOf(JSON.parse(v));
    } catch {
      return [];
    }
  }
  return [];
};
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
 * One connected agent, as its own claims name it, and what Lines knows of it: the host its metadata came from, when its client id is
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

export function agentRoutes(pool: () => PeoplePool, outside: Outside): Route[] {
  const query = async (sql: string, values: unknown[] = []) => (await pool().query(sql, values)).rows;

  const read = member(async (request, who) => {
    if (!mayConnect(who.role)) return no(403, NOT_YOURS);
    try {
      const row = await rowOf(query, who);
      if (!row) return no(401, "Sign in again.");
      // The agent an Allow page asks about: as the sign-in server keeps it from its own metadata, once a person who may connect sent it.
      const asked = new URL(request.url).searchParams.get("client");
      if (asked !== null) {
        const [client] = await query(`select "clientId", "name", "redirectUris", null as "createdAt" from "${OAUTH.client}" where "clientId" = $1`, [asked]);
        return client ? answer(200, { agent: agentOf(client) }) : no(404, "Lines does not know that agent. Start again from your agent.");
      }
      const rows = await query(
        `select c."clientId", c."createdAt", k."name", k."redirectUris" from "${OAUTH.consent}" c left join "${OAUTH.client}" k on k."clientId" = c."clientId"
         where c."userId" = $1 order by c."createdAt" desc`,
        [row],
      );
      return answer(200, { agents: rows.map(agentOf) });
    } catch {
      return no(503, "This Lines could not reach its database, so your agents could not be read.");
    }
  }, outside);

  const write = member(async (request, who) => {
    if (!mayConnect(who.role)) return no(403, NOT_YOURS);
    const b = await bodyOf(request);
    const clientId = b?.["clientId"];
    if (b?.["do"] !== "disconnect" || typeof clientId !== "string" || !clientId || clientId.length > 2048) return no(400, "That is not a press Lines knows. Nothing changed.");
    try {
      const row = await rowOf(query, who);
      if (!row) return no(401, "Sign in again.");
      // Every token first, then the Allow: a refresh in between finds no token to refresh, and after it no Allow to ask under.
      await query(`delete from "${OAUTH.refresh}" where "userId" = $1 and "clientId" = $2`, [row, clientId]);
      await query(`delete from "${OAUTH.access}" where "userId" = $1 and "clientId" = $2`, [row, clientId]);
      const gone = await query(`delete from "${OAUTH.consent}" where "userId" = $1 and "clientId" = $2 returning "clientId"`, [row, clientId]);
      return gone.length ? answer(200, { disconnected: true }) : no(404, "That agent is not one you connected. Nothing changed.");
    } catch {
      return no(503, "This Lines could not reach its database. Nothing changed.");
    }
  }, outside);

  return [
    { method: "GET", path: AGENTS, handler: read },
    { method: "POST", path: AGENTS, handler: write },
  ];
}
