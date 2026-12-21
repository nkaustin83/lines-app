// What an application that only reads may read: Nate's Pick 2 of Dec 20. "The terminal app may read my hosted Lines by an Allow in the
// browser, with a grant that only reads. It cannot ask a rule, give a yes, or change anything." Three addresses, GET alone, and the shape
// of each answer is packages/shapes' read.ts, which the terminal app tests against too.
//
// The token is good here and nowhere else, and on every read the person, their role and their Allow are read again: agent-caller.ts. So
// Disconnect, a person taken off, and one set back to waiting each end it at the next read.
//
// The rules are as this Lines was built, for every role, by the orchestrator's call of Dec 20. A person's own GitHub key is used only
// while they are signed in, and this is no such time. So a yes shows here once its deploy ends, which is when it takes effect.
import type { ReadAsks, ReadBrief, ReadRefused, ReadRules } from "../../../packages/shapes/src/index.ts";

import { READ_PATH, readSignIn } from "./agent-access.ts";
import { type AgentCaller, type CallerDeps, callerAt } from "./agent-caller.ts";
import { agentCallerDeps } from "./agent-sign-in.ts";
import { ASKS_TABLE } from "./asks.ts";
import type { BriefToday, Route } from "./hosted.ts";
import { draftedBy, shownName } from "./names.ts";
import type { PeoplePool } from "./people.ts";
import type { Outside } from "./sign-in.ts";

export const READ = { rules: `${READ_PATH}/rules`, brief: `${READ_PATH}/brief`, asks: `${READ_PATH}/asks` } as const;

/**
 * packages/shapes' own two numbers, held the same by a test. Written here, since this file is built into the Brief: a fresh copy installs
 * packages and agents and not the workbench, so no package is found by its name from here, and the types above are taken by their path.
 * The runs lane found it, and the engine, Dec 20.
 */
export const READ_VERSION = 1;
export const READ_ASKS_MOST = 500;

/** What the channel hands these routes: Better Auth's own token check, as the ask address has it, and what this build was made with. */
export type ReadKit = {
  readonly verify: CallerDeps["verify"];
  readonly build: () => { readonly ruleFiles: readonly unknown[]; readonly briefRules: readonly string[]; readonly briefLines: { readonly lines: readonly unknown[] } };
};

/** How long a row is held back. Two asks written at once can land out of order, and a reader past the later would never see the earlier. */
export const HELD_BACK_S = 2;

const SAYS: Record<ReadRefused["refused"], { status: number; why: string }> = {
  ended: { status: 401, why: "This application cannot read this Lines: its access ended, or was never given. To connect it again, start from the application." },
  waits: { status: 403, why: "Your account waits for the owner's yes, so there is nothing here it can read yet." },
  after: { status: 400, why: "Lines cannot go on from there. Read again from a time." },
  unread: { status: 503, why: "This Lines could not reach its database. Nothing has changed. Read again in a minute." },
};
const HEADERS = { "cache-control": "no-store", "x-content-type-options": "nosniff" };
const refused = (how: ReadRefused["refused"]): Response => {
  const { status, why } = SAYS[how];
  return Response.json({ refused: how, why } satisfies ReadRefused, { status, headers: { ...HEADERS, ...(how === "ended" ? { "www-authenticate": 'Bearer error="invalid_token"' } : {}) } });
};
const iso = (v: unknown): string | null => (v ? new Date(v as string).toISOString() : null);

export function readRoutes({ verify, build }: ReadKit, pool: () => PeoplePool, outside: Outside, briefToday?: () => Promise<BriefToday>): Route[] {
  const built = () => outside.env["VERCEL_GIT_COMMIT_SHA"] ?? null;
  const query = async (sql: string, values: unknown[] = []) => (await pool().query(sql, values)).rows;

  /** Who reads is found first, every time. Whatever is thrown after is a database that did not answer, and says nothing of the error. */
  const read = (answer: (who: AgentCaller, q: URLSearchParams) => Promise<object | ReadRefused["refused"]>) => async (request: Request): Promise<Response> => {
    const deps = readSignIn(outside.env) ? agentCallerDeps({ ...outside, pool }, verify) : null;
    if (!deps) return new Response(null, { status: 404 });
    const who = await callerAt("read", request, outside, deps);
    if (typeof who === "string") return refused(who);
    try {
      const got = await answer(who, new URL(request.url).searchParams);
      return typeof got === "string" ? refused(got) : Response.json(got, { headers: HEADERS });
    } catch {
      return refused("unread");
    }
  };

  const rules = read(async (): Promise<ReadRules> => {
    const { ruleFiles, briefRules, briefLines } = build();
    const of = ruleFiles as ReadRules["rules"][number]["rule"][];
    const lines = briefLines.lines as ReadRules["rules"][number]["lines"];
    // As git has each, but for a drafter's name that may be an address: names.ts.
    return { version: READ_VERSION, built: built(), rules: of.map((rule) => ({ rule: { ...rule, draftedBy: draftedBy(rule.draftedBy) }, runs: briefRules.includes(rule.id) ? "brief" : "asked", lines: lines.filter((l) => l.rule === rule.id) })) };
  });

  const brief = read(async (): Promise<ReadBrief | "unread"> => {
    if (!briefToday) return "unread";
    const b = await briefToday();
    return { version: READ_VERSION, built: built(), at: iso(b.at), filed: b.filed, asked: b.asked, sureNo: b.sureNo ?? 0, items: b.items.slice(0, 30).map(({ subject, rule, pick, filed }) => ({ subject, rule, pick, filed })) };
  });

  const asks = read(async (who, q): Promise<ReadAsks | "after"> => {
    const [after, from] = [q.get("after"), q.get("from")];
    const all = who.role === "owner";
    let since: { sql: string; value: string };
    if (after !== null) {
      // Only a row this person may see is a place to go on from.
      const [row] = after.length <= 64 ? await query(`select 1 from "${ASKS_TABLE}" where "id" = $1 and ($2::boolean or "userId" = $3)`, [after, all, who.userId]) : [];
      if (!row) return "after";
      since = { sql: `(s."at", s."id") > (select a."at", a."id" from "${ASKS_TABLE}" a where a."id" = $1)`, value: after };
    } else {
      const at = from !== null && from.length <= 40 ? new Date(from) : null;
      if (!at || Number.isNaN(at.getTime())) return "after";
      since = { sql: `s."at" >= $1::timestamptz`, value: at.toISOString() };
    }
    const [first] = await query(`select "at" from "lines_asks_since" where "id" = 1`);
    // One more than is given, so `more` is known with no count of the rest.
    const rows = await query(
      `select s."id", s."at", s."way", s."name", s."userId", s."rule", s."model", s."outcome", s."costUsd", u."name" as "whoName", u."login" as "whoLogin"
       from "${ASKS_TABLE}" s left join "lines_user" u on u."id" = s."userId"
       where ${since.sql} and s."at" <= now() - interval '${HELD_BACK_S} seconds' ${all ? "" : `and s."userId" = $2`}
       order by s."at", s."id" limit ${READ_ASKS_MOST + 1}`,
      all ? [since.value] : [since.value, who.userId],
    );
    return {
      version: READ_VERSION,
      built: built(),
      more: rows.length > READ_ASKS_MOST,
      began: iso(first?.["at"]),
      asks: rows.slice(0, READ_ASKS_MOST).map((r) => ({
        id: String(r["id"]),
        at: iso(r["at"])!,
        application: typeof r["name"] === "string" && r["name"] ? r["name"] : null,
        way: r["way"] === "key" ? "key" : "signed-in",
        ...(r["userId"] === who.userId ? {} : { by: typeof r["whoName"] === "string" ? shownName({ id: r["userId"], login: r["whoLogin"], name: r["whoName"] }) : "Someone who was here" }),
        rule: typeof r["rule"] === "string" ? r["rule"] : null,
        model: typeof r["model"] === "string" ? r["model"] : null,
        outcome: r["outcome"] as ReadAsks["asks"][number]["outcome"],
        costUsd: typeof r["costUsd"] === "number" ? r["costUsd"] : null,
      })),
    };
  });

  return [
    { method: "GET", path: READ.rules, handler: rules },
    { method: "GET", path: READ.brief, handler: brief },
    { method: "GET", path: READ.asks, handler: asks },
  ];
}
