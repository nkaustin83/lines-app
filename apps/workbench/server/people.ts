// People, for the owner alone: who has an account on this Lines, who waits for a yes, and the press that gives one. By planning's
// word, Dec 11: "The owner gets People, with Admin, Member, or No for each waiting person, and Remove, which ends their sessions.
// A no or a removal deletes the row." Someone whom LINES_ADMINS names is in by that, so no press here changes their role. The owner may
// remove their account, by the orchestrator's call of Dec 19, Phase K: it may be the owner's own second one, whose way in they want here.
import { answer, bodyOf, no, type Route } from "./hosted.ts";
import { everyone, type Person, personOf } from "./person.ts";
import { AT, isNamed, idOf, type Outside, owner, roleOf, signerOf } from "./sign-in.ts";
import { asking, LOOK_AGAIN, stepOf, trouble } from "./trouble.ts";
import { waysIn } from "./ways.ts";

export const PEOPLE = `${AT}/people`;

export type PeoplePool = { query(sql: string, values?: unknown[]): Promise<{ rows: Record<string, unknown>[] }> };
/** Better Auth's own ids for a row. */
const ID = /^[A-Za-z0-9_-]{8,64}$/;

export function peopleRoutes(pool: () => PeoplePool, outside: Outside): Route[] {
  const query = (sql: string, values: unknown[] = []) => asking("the database", async () => (await pool().query(sql, values)).rows);
  const db: PeoplePool = { query: async (sql, values) => ({ rows: await query(sql, values) }) };
  const all = async () => ({
    people: (await everyone(db)).map((r) => ({
      id: r["id"],
      login: r["login"],
      name: r["name"],
      // The address a person with no GitHub came by, for the owner to know who asks. Only the owner sees it, and it never goes
      // in git. A GitHub account's is GitHub's own, which reaches no one, so it is not shown.
      email: r["login"] ? null : r["email"],
      role: roleOf(outside, r),
      since: r["createdAt"],
      // In by LINES_ADMINS, which is changed on Vercel.
      named: isNamed(outside, r),
      // How they may come in, and since when. The addresses are not told here: the one they came by is, above.
      ways: waysIn(r).filter((w) => !w.also).map(({ way, at }) => ({ way, at })),
    })),
  });

  const look = owner(async (request) => {
    const step = stepOf(request, LOOK_AGAIN);
    step.doing = "people";
    try {
      return answer(200, await all());
    } catch (e) {
      return trouble(e, step);
    }
  }, outside);

  /** Whether this is the owner's own account, or the one the press is made from: no press here removes it, however it is named. */
  const stays = (row: Person, by: string) => roleOf(outside, row) === "owner" || idOf(row) === by;

  const press = owner(async (request, who) => {
    const b = await bodyOf(request);
    const { do: what, id } = b ?? {};
    if (typeof id !== "string" || !ID.test(id) || (what !== "admin" && what !== "member" && what !== "remove")) return no(400, "That is not a press Lines knows. Nothing changed.");
    const step = stepOf(request, LOOK_AGAIN);
    step.doing = what;
    try {
      const row = await personOf(db, id);
      if (!row) return no(404, "They have no account here now. Nothing changed.");
      if (stays(row, who.id)) return no(409, "That is the owner's own account. It is not removed or changed here. Nothing changed.");
      if (what !== "remove" && isNamed(outside, row)) return no(409, `${String(row["login"] || row["name"] || "They")} is in by LINES_ADMINS, which is changed on Vercel. Nothing changed.`);
      // Their sessions, their ways in with each token, their pins, notes and keys go with their row: tables.sql.
      if (what === "remove") await query(`delete from "lines_user" where "id" = $1`, [id]);
      else await query(`update "lines_user" set "role" = $2, "updatedAt" = now() where "id" = $1`, [id, what]);
      return answer(200, await all());
    } catch (e) {
      return trouble(e, step);
    }
  }, outside);

  return [
    { method: "GET", path: PEOPLE, handler: look },
    { method: "POST", path: PEOPLE, handler: press },
  ];
}
