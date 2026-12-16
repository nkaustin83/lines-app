// People, for the owner alone: who has an account on this Lines, who waits for a yes, and the press that gives one. By planning's
// word, Dec 11: "The owner gets People, with Admin, Member, or No for each waiting person, and Remove, which ends their sessions.
// A no or a removal deletes the row." Someone whom LINES_ADMINS names is in by that, so no press here changes them.
import { answer, bodyOf, no, type Route } from "./hosted.ts";
import { AT, isNamed, type Outside, owner, roleOf } from "./sign-in.ts";

export const PEOPLE = `${AT}/people`;

export type PeoplePool = { query(sql: string, values?: unknown[]): Promise<{ rows: Record<string, unknown>[] }> };
/** Better Auth's own ids for a row. */
const ID = /^[A-Za-z0-9_-]{8,64}$/;
const NO_DATABASE = "This Lines could not reach its database. Look again before you press again.";

export function peopleRoutes(pool: () => PeoplePool, outside: Outside): Route[] {
  const query = async (sql: string, values: unknown[] = []) => (await pool().query(sql, values)).rows;
  const all = async () => ({
    people: (await query(`select "id", "login", "githubId", "name", "email", "emailVerified", "role", "createdAt" from "lines_user" order by "createdAt", "id"`)).map((r) => ({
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
    })),
  });

  const look = owner(async () => {
    try {
      return answer(200, await all());
    } catch {
      return no(503, NO_DATABASE);
    }
  }, outside);

  const press = owner(async (request) => {
    const b = await bodyOf(request);
    const { do: what, id } = b ?? {};
    if (typeof id !== "string" || !ID.test(id) || (what !== "admin" && what !== "member" && what !== "remove")) return no(400, "That is not a press Lines knows. Nothing changed.");
    try {
      const [row] = await query(`select "login", "githubId", "name", "email", "emailVerified" from "lines_user" where "id" = $1`, [id]);
      if (!row) return no(404, "They have no account here now. Nothing changed.");
      if (isNamed(outside, row)) return no(409, `${String(row["login"] || row["name"] || "They")} is in by LINES_ADMINS, which is changed on Vercel. Nothing changed.`);
      // Their sessions and their GitHub token go with their row: tables.sql.
      if (what === "remove") await query(`delete from "lines_user" where "id" = $1`, [id]);
      else await query(`update "lines_user" set "role" = $2, "updatedAt" = now() where "id" = $1`, [id, what]);
      return answer(200, await all());
    } catch {
      return no(503, NO_DATABASE);
    }
  }, outside);

  return [
    { method: "GET", path: PEOPLE, handler: look },
    { method: "POST", path: PEOPLE, handler: press },
  ];
}
