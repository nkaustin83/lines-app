// Comments, shell Part 6, by planning's shell order in Nate's "now" order of Dec 17: "post, talk, seen, heard and landed are built on
// a comments table in Lines' database. The mount gets people from People. Who may read a rule's channel: anyone signed in who can open
// the rule (members, admins, owner), the base's own rule S7e, by my pick of Dec 16, 7:40 p.m. (comments A). A line that names a person
// shows in their Needs you. New lines land live, by polling or a stream, the lane's call. A removed person's lines stay, named as they
// were."
//
// Each rule has one channel. Its lines are kept in lines_comments, each naming who said it as they were written then, so a removed
// person's lines stay, named as they were. When a person last read each channel is kept in lines_comments_seen under their own row,
// and goes with their account. A line removed by its author keeps only that it was removed, by whom and when: its words, and its
// words before a change, are deleted. A rule deleted by the owner's Delete takes its lines with it: goneRules, read with the rules.
// Never read by a model, eve included, and sent nowhere else. Lines landing live are read by polling: the page asks what changed since.
import { answer, bodyOf, no, type Route } from "./hosted.ts";
import { rowOf } from "./kept.ts";
import { hasAt, linesIdOf, shownName, unnamed } from "./names.ts";
import type { PeoplePool } from "./people.ts";
import { everyone } from "./person.ts";
import { AT, member, type Outside, roleOf, sameSigner, signerOf } from "./sign-in.ts";
import { asking, LOOK_AGAIN, stepOf, trouble } from "./trouble.ts";

export const COMMENTS = `${AT}/comments`;

const SLUG = /^[a-z0-9]+(-[a-z0-9]+)*$/;
/** A line's id, made where it is typed, so a retry never says it twice. */
const LINE_ID = /^[A-Za-z0-9_-]{1,80}$/;
const MOST_WORDS = 4000;
const MOST_NAMED = 20;
/** The newest this many lines of a channel are sent. */
const MOST_LINES = 500;
const NOT_A_LINE = "That is not a comment Lines keeps. Nothing was said.";

/** `of`: GitHub's number for who wrote a line, or their Lines account's id, kept with it and never sent. A handle can change hands. */
type Person = { kind: "person"; id: string; name: string; of?: string };
type Row = Record<string, unknown>;
const iso = (v: unknown): string => new Date(v as string).toISOString();
const textOf = (words: unknown): string | null => (typeof words === "string" ? words : words && typeof words === "object" && typeof (words as { text?: unknown }).text === "string" ? (words as { text: string }).text : null);
const ruleRef = (rule: string) => ({ app: "lines", type: "rule", id: rule, label: rule });

/** Words as a line keeps them: plain words, or words with mentions, as the base's Sentence has them, and not too many. */
function wordsOf(v: unknown): string | { text: string; mentions: unknown[] } | null {
  const text = textOf(v);
  if (text === null || !text.trim() || text.length > MOST_WORDS) return null;
  if (typeof v === "string") return v;
  const mentions = (v as { mentions?: unknown }).mentions;
  return Array.isArray(mentions) && mentions.length <= MOST_NAMED ? { text, mentions } : null;
}

/** Someone as a line kept them, before a name with an "@" in it was shown to no one: their handle, or their Lines account by its id. */
function keptPerson(p: Person): Person {
  if (!hasAt(p.name)) return p;
  const lines = linesIdOf(p.id);
  return lines ? { ...p, id: unnamed(p.id), name: shownName({ id: lines }) } : { ...p, name: p.id };
}
/** What a line kept of its words, with each such person named in them as they are shown now. */
function keptWords(words: unknown, named: readonly Person[]): unknown {
  // Its older words may name someone its newest do not, so each mention is read too: it holds who, by the same id and name.
  const mentioned = (Array.isArray(words) ? words.map((w) => (w as { words?: unknown } | null)?.words) : [words]).flatMap((w) => {
    const all = (w as { mentions?: unknown } | null)?.mentions;
    return (Array.isArray(all) ? all : []).flatMap((m) => {
      const to = (m as { to?: { id?: unknown; label?: unknown } } | null)?.to;
      return typeof to?.id === "string" && typeof to.label === "string" ? [{ kind: "person" as const, id: to.id, name: to.label }] : [];
    });
  });
  const swaps = [...named, ...mentioned].flatMap((p) => (hasAt(p.name) ? [[p, keptPerson(p)] as const] : []));
  if (!swaps.length) return words;
  const mend = (v: unknown): unknown => {
    if (typeof v === "string") return swaps.reduce((t, [was, is]) => t.replaceAll(was.id, is.id).replaceAll(was.name, is.name), v);
    if (Array.isArray(v)) return v.map(mend);
    return v && typeof v === "object" ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, mend(x)])) : v;
  };
  return mend(words);
}

/**
 * Whether a line is this person's: by GitHub's number or their account's id, and never by a handle alone, which someone else may have
 * taken since. A line from before Dec 20 with a handle and no number is no one's to change: settings.ts gave each one it could a number.
 */
const isTheirs = (line: Row, who: { handle: string; id: string }): boolean => {
  const by = line["by"] as Person;
  return by.of !== undefined ? by.of === who.id : linesIdOf(by.id) !== null && sameSigner(by.id, who.handle);
};
/** A line as one person reads it. `mine` tells the page which are theirs, whatever form their name has there. */
export function lineAs(r: Row, who: { handle: string; id: string }) {
  const { of: _of, ...by } = keptPerson(r["by"] as Person);
  const names = (r["names"] as Person[]) ?? [];
  const removed = r["removed"] ? iso(r["removed"]) : null;
  return {
    id: String(r["id"]),
    to: { record: ruleRef(String(r["rule"])) },
    by,
    at: iso(r["at"]),
    ...(removed ? {} : { words: keptWords(r["words"], names) }),
    names: removed ? [] : names.map(keptPerson),
    ...(r["replyTo"] ? { replyTo: String(r["replyTo"]) } : {}),
    was: removed ? [] : (keptWords(r["was"] ?? [], names) as unknown[]),
    ...(removed ? { removed } : {}),
    mine: isTheirs(r, who),
  };
}

/** The rules whose latest yes is a Delete and whose folder is gone: their comments go with them. */
export function goneRules(files: Readonly<Record<string, string>>): string[] {
  let yeses: { kind?: unknown; rule?: unknown; at?: unknown }[] = [];
  try {
    const parsed = JSON.parse(files["rules/yeses.json"] ?? "{}") as { yeses?: unknown };
    yeses = Array.isArray(parsed.yeses) ? parsed.yeses : [];
  } catch {
    return [];
  }
  const latest = new Map<string, unknown>();
  yeses.map((y, i) => ({ y, i })).sort((a, b) => Date.parse(String(a.y.at)) - Date.parse(String(b.y.at)) || a.i - b.i).forEach(({ y }) => typeof y.rule === "string" && latest.set(y.rule, y.kind));
  return [...latest].filter(([rule, kind]) => kind === "delete" && files[`rules/${rule}/rule.json`] === undefined).map(([rule]) => rule);
}

export function commentRoutes(pool: () => PeoplePool, outside: Outside): Route[] {
  const db: PeoplePool = { query: async (sql, values) => ({ rows: await query(sql, values) }) };
  const query = (sql: string, values: unknown[] = []) => asking("the database", async () => (await pool().query(sql, values)).rows);
  /** Everyone in this Lines a line may name: each person the owner said yes to, written as Lines writes who did something. */
  const people = async (): Promise<Person[]> =>
    (await everyone(db)).flatMap((r) => {
      // As the server reads their role: the owner, an admin by the list, or one the owner said yes to. One who waits is no one yet.
      const role = roleOf(outside, r);
      const id = signerOf(r);
      if (!id || role === "waiting") return [];
      return [{ kind: "person" as const, id, name: shownName({ id: r["id"], login: r["login"], name: r["name"] }) }];
    });
  const seenBy = async (row: string): Promise<Map<string, number>> => new Map((await query(`select "rule", "at" from "lines_comments_seen" where "userId" = $1`, [row])).map((r) => [String(r["rule"]), Date.parse(iso(r["at"]))]));

  const read = member(async (request, who) => {
    const url = new URL(request.url);
    try {
      if (url.searchParams.has("people")) return answer(200, { people: await people() });
      // What changed since, for the page's polling: which rule, which line, and the time to ask from next.
      const since = url.searchParams.get("landed");
      if (since !== null) {
        const from = Number.isNaN(Date.parse(since)) ? new Date(0).toISOString() : new Date(Date.parse(since)).toISOString();
        const [now] = await query(`select now() as "now"`);
        const rows = await query(`select "id", "rule" from "lines_comments" where "touched" > $1 and "touched" <= $2 order by "touched" limit 200`, [from, now?.["now"]]);
        return answer(200, { now: iso(now?.["now"]), landed: rows.map((r) => ({ on: ruleRef(String(r["rule"])), line: String(r["id"]) })) });
      }
      const row = await rowOf(query, who);
      if (!row) return no(401, "Sign in again, so Lines can say what you have read.");
      if (url.searchParams.has("heard")) {
        const seen = await seenBy(row);
        const all = await query(`select * from "lines_comments" order by "at"`);
        const talk = new Map<string, { unread: boolean; last: string }>();
        const named = [];
        for (const r of all) {
          const rule = String(r["rule"]);
          const at = iso(r["at"]);
          const theirs = !isTheirs(r, who);
          const unread = theirs && !r["removed"] && Date.parse(at) > (seen.get(rule) ?? 0);
          const was = talk.get(rule);
          talk.set(rule, { unread: (was?.unread ?? false) || unread, last: at });
          if (unread && ((r["names"] as Person[]) ?? []).some((p) => sameSigner(p.id, who.handle))) named.push(lineAs(r, who));
        }
        return answer(200, { talk: [...talk].map(([rule, t]) => ({ on: ruleRef(rule), unread: t.unread, gone: false, last: t.last })), named, threads: [] });
      }
      const rule = url.searchParams.get("rule") ?? "";
      if (!SLUG.test(rule)) return no(400, "That is not a rule Lines knows.");
      const rows = await query(`select * from (select * from "lines_comments" where "rule" = $1 order by "at" desc limit ${MOST_LINES}) newest order by "at"`, [rule]);
      const seen = (await seenBy(row)).get(rule);
      return answer(200, { on: ruleRef(rule), gone: false, lines: rows.map((r) => lineAs(r, who)), seen: seen === undefined ? null : new Date(seen).toISOString() });
    } catch {
      return no(503, "This Lines could not reach its database, so the comments could not be read.");
    }
  }, outside);

  const write = member(async (request, who) => {
    const b = await bodyOf(request);
    const what = b?.["do"];
    const step = stepOf(request, LOOK_AGAIN);
    step.doing = ["seen", "remove", "change", "say"].find((d) => d === what) ?? "write";
    try {
      if (what === "seen") {
        const rule = b?.["rule"];
        const at = Date.parse(String(b?.["at"]));
        if (typeof rule !== "string" || !SLUG.test(rule) || Number.isNaN(at)) return no(400, NOT_A_LINE);
        const row = await rowOf(query, who);
        if (!row) return no(401, "Sign in again, so Lines can say what you have read.");
        // Never later than now, and never earlier than what was read before.
        await query(
          `insert into "lines_comments_seen" ("userId", "rule", "at") values ($1, $2, least($3::timestamptz, now()))
           on conflict ("userId", "rule") do update set "at" = greatest("lines_comments_seen"."at", excluded."at")`,
          [row, rule, new Date(at).toISOString()],
        );
        return answer(200, { seen: true });
      }
      const id = b?.["id"];
      if (typeof id !== "string" || !LINE_ID.test(id)) return no(400, NOT_A_LINE);
      if (what === "remove") {
        const [r] = await query(`select * from "lines_comments" where "id" = $1`, [id]);
        if (!r) return no(404, "That comment is not here. Nothing changed.");
        if (!isTheirs(r, who)) return no(403, "Only its author removes a comment. Nothing changed.");
        // Its words go, and its words before a change: only that it was removed stays, by whom and when.
        const [gone] = await query(`update "lines_comments" set "words" = null, "names" = '[]', "was" = '[]', "removed" = coalesce("removed", now()), "touched" = now() where "id" = $1 returning *`, [id]);
        return answer(200, { posted: true, line: lineAs(gone ?? r, who) });
      }
      const words = wordsOf(b?.["words"]);
      const named = b?.["names"];
      if (!words || !Array.isArray(named) || named.length > MOST_NAMED) return no(400, NOT_A_LINE);
      // Each person named is one in this Lines, by their own name, and is named in the words, as @ and their name.
      const everyone = await people();
      const names: Person[] = [];
      for (const n of named as unknown[]) {
        const p = everyone.find((e) => sameSigner(e.id, String((n as { id?: unknown })?.id ?? "")));
        if (!p || !textOf(words)!.includes(`@${p.name}`)) return no(400, "That names someone who is not in this Lines. Nothing was said.");
        if (!names.some((x) => x.id === p.id)) names.push(p);
      }
      if (what === "change") {
        const [r] = await query(`select * from "lines_comments" where "id" = $1`, [id]);
        if (!r || r["removed"]) return no(404, "That comment is not here. Nothing changed.");
        if (!isTheirs(r, who)) return no(403, "Only its author changes a comment. Nothing changed.");
        const was = [...((r["was"] as unknown[]) ?? []), { words: r["words"], at: iso(r["touched"]) }];
        // Changed to the words it has, as by a second press whose first was done, it keeps no older words of the same.
        const [changed] = await query(`update "lines_comments" set "words" = $2, "names" = $3, "was" = $4, "touched" = now() where "id" = $1 and ("words" is distinct from $2::jsonb or "names" is distinct from $3::jsonb) returning *`, [id, JSON.stringify(words), JSON.stringify(names), JSON.stringify(was)]);
        return answer(200, { posted: true, line: lineAs(changed ?? r, who) });
      }
      if (what !== "say") return no(400, NOT_A_LINE);
      const rule = b?.["rule"];
      const replyTo = b?.["replyTo"];
      if (typeof rule !== "string" || !SLUG.test(rule)) return no(400, NOT_A_LINE);
      if (b?.["asks"] === true) return no(409, "eve does not answer in a rule's comments. Ask eve in the dock. Nothing was said.");
      if (replyTo !== undefined) {
        const [parent] = await query(`select "rule", "replyTo" from "lines_comments" where "id" = $1`, [replyTo]);
        if (typeof replyTo !== "string" || !parent || parent["rule"] !== rule || parent["replyTo"]) return no(400, "A reply answers a comment on the same rule, one level deep. Nothing was said.");
      }
      // Who said it is the server's to say, as they are written now, and stays so after they are removed.
      const by: Person = { kind: "person", id: who.handle, name: shownName({ id: who.id, login: who.github, name: who.name }), of: who.id };
      const [said] = await query(
        `insert into "lines_comments" ("id", "rule", "by", "words", "names", "replyTo", "was") values ($1, $2, $3, $4, $5, $6, '[]')
         on conflict ("id") do nothing returning *`,
        [id, rule, JSON.stringify(by), JSON.stringify(words), JSON.stringify(names), replyTo ?? null],
      );
      // Said again by a retry: the line as it was kept, if it is theirs.
      const line = said ?? (await query(`select * from "lines_comments" where "id" = $1`, [id]))[0];
      if (!line || !isTheirs(line, who)) return no(409, NOT_A_LINE);
      return answer(200, { posted: true, line: lineAs(line, who) });
    } catch (e) {
      return trouble(e, step);
    }
  }, outside);

  return [
    { method: "GET", path: COMMENTS, handler: read },
    { method: "POST", path: COMMENTS, handler: write },
  ];
}

/** Takes away the lines of each rule the owner deleted. Run as the rules are read: whatever reads them, the deleted rule's talk goes. */
export async function forgetGone(pool: () => PeoplePool, files: Readonly<Record<string, string>>): Promise<void> {
  const gone = goneRules(files);
  if (!gone.length) return;
  await pool().query(`delete from "lines_comments" where "rule" = any($1)`, [gone]);
}
