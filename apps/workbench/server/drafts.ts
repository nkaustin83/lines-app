// A member's draft, sent to the owner. The orchestrator's call, Dec 11, 3:15 p.m., B, "Send to owner": a person the owner said
// yes to presses Send to owner on a draft, and it is kept here. The owner sees it in Rules, with who sent it, takes it as a draft
// of their own, and converts it by the usual one press. The member's own copy stays in their browser. Nothing here accepts.
import { answer, bodyOf, no, type Route } from "./hosted.ts";
import { draftedBy, hasAt, linesIdOf, unnamed } from "./names.ts";
import type { PeoplePool } from "./people.ts";
import { AT, member, type Outside, owner } from "./sign-in.ts";

export const DRAFTS = `${AT}/drafts`;

/** What one person may have sent at once. Each draft they send again takes its own place. */
const MOST = 50;
const MOST_CHARS = 20_000;
/** The key a person's own browser gives its draft. */
const KEY = /^[A-Za-z0-9_-]{1,80}$/;
const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;
const NO_DATABASE = "This Lines could not reach its database, so nothing was sent.";

/** What a person sent, whatever name their Lines account had then, as Postgres' like reads it. A handle here is letters, digits and dashes alone: sign-in.ts. */
const sentBy = (handle: string): string => ((id) => (id ? `lines:${id} %` : handle))(linesIdOf(handle));
/** A draft with who drafted it as others may read it: names.ts. */
const asShown = (rule: Record<string, unknown>): Record<string, unknown> => (typeof rule["draftedBy"] === "string" ? { ...rule, draftedBy: draftedBy(rule["draftedBy"]) } : rule);

const plain = (v: unknown): v is Record<string, unknown> => !!v && typeof v === "object" && !Array.isArray(v);

export function draftRoutes(pool: () => PeoplePool, outside: Outside): Route[] {
  const query = async (sql: string, values: unknown[] = []) => (await pool().query(sql, values)).rows;

  const send = member(async (request, who) => {
    const b = await bodyOf(request);
    const { do: what, key, rule, labels } = b ?? {};
    if (what !== "send" || typeof key !== "string" || !KEY.test(key) || !plain(rule) || !plain(labels)) return no(400, "That is not a draft Lines knows. Nothing was sent.");
    if (JSON.stringify({ rule, labels }).length > MOST_CHARS) return no(400, "That draft is too long to send. Nothing was sent.");
    // Who sent it, and what was accepted, are the server's to say: nothing a page sends can say it was accepted.
    const kept = { ...asShown(rule), acceptedBy: null, acceptedAt: null };
    try {
      const [n] = await query(`select count(*)::int as n from "lines_drafts" where "by" like $1 and "key" <> $2`, [sentBy(who.handle), key]);
      if (Number(n?.["n"] ?? 0) >= MOST) return no(409, `You have ${MOST} drafts with the owner already. Ask them to take some. Nothing was sent.`);
      const [row] = await query(
        `with was as (delete from "lines_drafts" where "by" like $6 and "by" <> $2 and "key" = $3)
         insert into "lines_drafts" ("id", "by", "key", "rule", "labels") values ($1, $2, $3, $4, $5)
         on conflict ("by", "key") do update set "rule" = excluded."rule", "labels" = excluded."labels", "sent_at" = now() returning "id", "sent_at"`,
        [crypto.randomUUID(), who.handle, key, JSON.stringify(kept), JSON.stringify(labels), sentBy(who.handle)],
      );
      return answer(200, { id: row?.["id"], sentAt: row?.["sent_at"] });
    } catch {
      return no(503, NO_DATABASE);
    }
  }, outside);

  /** Every draft sent, for the owner, who alone converts. Its sender has no name where theirs may be an address, or where their account is gone and cannot say. */
  const look = owner(async () => {
    try {
      const rows = await query(`select d."id", d."by", d."rule", d."labels", d."sent_at", u."name" from "lines_drafts" d left join "lines_user" u on starts_with(d."by", 'lines:' || u."id" || ' ') order by d."sent_at" desc limit 200`);
      return answer(200, { drafts: rows.map((r) => ({ id: r["id"], by: typeof r["name"] === "string" && !hasAt(r["name"]) ? r["by"] : unnamed(String(r["by"])), rule: plain(r["rule"]) ? asShown(r["rule"]) : r["rule"], labels: r["labels"], sentAt: r["sent_at"] })) });
    } catch {
      return no(503, "This Lines could not reach its database.");
    }
  }, outside);

  /** Taken, as the owner's own draft, or sent away. Either way it goes from here; the member keeps their copy. */
  const take = owner(async (request) => {
    const b = await bodyOf(request);
    const { do: what, id } = b ?? {};
    if (what !== "take" || typeof id !== "string" || !UUID.test(id)) return no(400, "That is not a press Lines knows. Nothing changed.");
    try {
      // Whether this press is the one that took it: another tab may have, and then the page makes no second copy. And its words as they
      // were let go: one sent again keeps its id, so they may be newer than the ones the page read.
      const [gone] = await query(`delete from "lines_drafts" where "id" = $1 returning "rule", "labels"`, [id]);
      return answer(200, { id, taken: gone !== undefined, ...(gone ? { rule: plain(gone["rule"]) ? asShown(gone["rule"]) : gone["rule"], labels: gone["labels"] } : {}) });
    } catch {
      return no(503, NO_DATABASE);
    }
  }, outside);

  return [
    { method: "GET", path: DRAFTS, handler: look },
    { method: "POST", path: DRAFTS, handler: async (r) => ((await r.clone().json().catch(() => null))?.do === "take" ? take(r) : send(r)) },
  ];
}
