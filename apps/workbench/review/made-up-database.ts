// The walk's made-up database: its races and its labels, as lists, for the questions server/race.ts asks. Each question is known by all of
// its words and is answered by the conditions they hold. One that is not known throws, by its first words: an empty answer would hide it. The
// server's own tests ask Postgres and this one the same questions, test/beside-made-up.ts, so a question that changes there is told there.
type Row = Record<string, unknown>;
export type Tables = { races: Row[]; labels: Row[] };

const ms = (v: unknown): number => (v === null || v === undefined ? -Infinity : new Date(v as string).getTime());
const iso = (at: number): string => new Date(at).toISOString();
const only = (row: Row, ...names: string[]): Row => Object.fromEntries(names.map((n) => [n, row[n]]));
const count = (rows: Row[]): number => rows.length;
const newestFirst = (rows: Row[]): Row[] => [...rows].sort((a, b) => ms(b["started_at"]) - ms(a["started_at"]));
const json = (v: unknown): unknown => (v === null || v === undefined ? null : JSON.parse(String(v)));

/** Why a race with no end is over all the same, or null: its minutes and its words are the question's own. */
const overOf = (sql: string) => {
  const [began, heard] = [...sql.matchAll(/interval '(\d+) minutes?'/g)].map((m) => Number(m[1]) * 60_000);
  const [never, cutOff] = [...sql.matchAll(/ then '([^']+)'/g)].map((m) => m[1]!);
  return (r: Row): string | null => (r["progress"] === null && ms(r["started_at"]) < Date.now() - began! ? never! : ms(r["started_at"]) < Date.now() - heard! ? cutOff! : null);
};
/** When it ended, as far as is known: when its last progress was written. */
const lastHeard = (r: Row): string => iso(Math.max(ms(r["started_at"]), Number((r["progress"] as { at?: unknown } | null)?.at ?? -Infinity)));

export function madeUpDatabase({ races, labels }: Tables, keep: () => void = () => {}) {
  const byId = (id: unknown): Row | undefined => races.find((r) => r["id"] === id);
  /** One race at a time, as the table's own index holds it. */
  const alone = (id: unknown): void => {
    if (races.some((r) => r["ended_at"] === null && r["id"] !== id)) throw Object.assign(new Error("Another race is going."), { code: "23505" });
  };
  /** Changes the row a question names, where it has one that meets the question's own conditions. */
  const change = (row: Row | undefined, meets: (r: Row) => boolean, to: (r: Row) => Row): Row[] => (row && meets(row) ? [Object.assign(row, to(row))] : []);
  const going = (r: Row): boolean => r["ended_at"] === null;
  const ran = (rule: unknown): Row[] => newestFirst(races.filter((r) => r["run"] !== null && r["rule"] === rule)).slice(0, 1).map((r) => only(r, "run"));

  type Answer = (v: unknown[], sql: string) => Row[];
  const known: readonly (readonly [question: string | RegExp, answer: Answer])[] = [
    [
      "insert into lines_races as r (id, rule, by, cap_usd) values ($1, $2, $3, $4) on conflict (id) do update set started_at = now(), ended_at = null, why = null, cap_usd = excluded.cap_usd where r.progress is null and r.run is null",
      ([id, rule, by, cap]) => {
        const there = byId(id);
        if (there && (there["progress"] !== null || there["run"] !== null)) return [];
        alone(id);
        const fresh = { started_at: iso(Date.now()), ended_at: null, why: null, cap_usd: cap };
        if (there) Object.assign(there, fresh);
        else races.unshift({ id, rule, by, ...fresh, run: null, progress: null });
        return [];
      },
    ],
    [
      "update lines_races set progress = $2 where id = $1 and ended_at is null and progress is null returning id",
      ([id, progress]) => change(byId(id), (r) => going(r) && r["progress"] === null, () => ({ progress: json(progress) })).map((r) => only(r, "id")),
    ],
    ["update lines_races set progress = $2 where id = $1 and ended_at is null", ([id, progress]) => (change(byId(id), going, () => ({ progress: json(progress) })), [])],
    [
      "update lines_races set ended_at = greatest(started_at, to_timestamp($5::double precision / 1000)), why = $2, run = $3, progress = $4 where id = $1 returning id, rule, by, started_at, ended_at, why, run, progress",
      ([id, why, run, progress, at]) =>
        change(byId(id), () => true, (r) => ({ ended_at: iso(Math.max(ms(r["started_at"]), Number(at))), why, run: json(run), progress: json(progress) })).map((r) => only(r, "id", "rule", "by", "started_at", "ended_at", "why", "run", "progress")),
    ],
    [
      "update lines_races set ended_at = now(), why = $2, progress = null where id = $1 and ended_at is null and (progress is null or progress->>'from' = $3)",
      ([id, why, from]) => (change(byId(id), (r) => going(r) && (r["progress"] === null || String((r["progress"] as { from?: unknown }).from) === from), () => ({ ended_at: iso(Date.now()), why, progress: null })), []),
    ],
    [
      /^update lines_races set ended_at = greatest\("started_at", to_timestamp\(\("progress"->>'at'\)::double precision \/ 1000\)\), why = (case .* end) where ended_at is null and \(\1\) is not null$/,
      (_, sql) => {
        const over = overOf(sql);
        for (const r of races) change(r, (x) => going(x) && over(x) !== null, (x) => ({ ended_at: lastHeard(x), why: over(x) }));
        return [];
      },
    ],
    [
      /^select "id", "rule", "by", "started_at", "run", "progress", case when "ended_at" is null and \((case .* end)\) is not null then greatest\("started_at", .*\) else "ended_at" end as "ended_at", case when "ended_at" is null then \1 else "why" end as "why" from lines_races (where id = \$1|order by started_at desc limit 20)$/,
      ([id], sql) => {
        const over = overOf(sql);
        const rows = sql.endsWith("where id = $1") ? races.filter((r) => r["id"] === id) : newestFirst(races).slice(0, 20);
        return rows.map((r) => ({ ...only(r, "id", "rule", "by", "started_at", "run", "progress"), ended_at: going(r) && over(r) !== null ? lastHeard(r) : r["ended_at"], why: going(r) ? over(r) : r["why"] }));
      },
    ],
    ["select * from lines_races where id = $1", ([id]) => races.filter((r) => r["id"] === id)],
    ["select run from lines_races where id = $1", ([id]) => races.filter((r) => r["id"] === id).map((r) => only(r, "run"))],
    ["select run from lines_races where rule = $1 and run is not null order by started_at desc limit 1", ([rule]) => ran(rule)],
    [
      "select run from lines_races where rule = $1 and run is not null and run->>'ranAt' = any($2::text[]) order by started_at desc limit 1",
      ([rule, at]) => newestFirst(races.filter((r) => r["rule"] === rule && (at as string[]).includes(String((r["run"] as { ranAt?: unknown } | null)?.ranAt)))).slice(0, 1).map((r) => only(r, "run")),
    ],
    ["select distinct rule from lines_races where run is not null and rule <> $1 order by rule", ([rule]) => [...new Set(races.filter((r) => r["run"] !== null && r["rule"] !== rule).map((r) => String(r["rule"])))].sort().map((r) => ({ rule: r }))],
    [`select "subject", "label" from "lines_labels" where "rule" = $1`, ([rule]) => labels.filter((l) => l["rule"] === rule).map((l) => only(l, "subject", "label"))],
    [`select count(*)::int as n from "lines_labels" where "rule" = $1`, ([rule]) => [{ n: count(labels.filter((l) => l["rule"] === rule)) }]],
    [`select "rule", count(*)::int as n from "lines_labels" group by "rule"`, () => [...new Set(labels.map((l) => l["rule"]))].map((rule) => ({ rule, n: count(labels.filter((l) => l["rule"] === rule)) }))],
    [
      `delete from "lines_labels" where "rule" = $1 and "subject" = $2`,
      ([rule, subject]) => {
        const i = labels.findIndex((l) => l["rule"] === rule && l["subject"] === subject);
        if (i >= 0) labels.splice(i, 1);
        return [];
      },
    ],
    [
      `insert into "lines_labels" ("rule", "subject", "label", "by") values ($1, $2, $3, $4) on conflict ("rule", "subject") do update set "label" = excluded."label", "by" = excluded."by", "at" = now()`,
      ([rule, subject, label, by]) => {
        const there = labels.find((l) => l["rule"] === rule && l["subject"] === subject);
        const now = { label, by, at: iso(Date.now()) };
        if (there) Object.assign(there, now);
        else labels.push({ rule, subject, ...now });
        return [];
      },
    ],
    // What other routes of the same server ask on the walk, where no one else has ever been: no draft was sent, and no rule has a comment.
    [/^select d\."id", .* from "lines_drafts" d left join "lines_user" u on .* order by d\."sent_at" desc limit 200$/, () => []],
    [`delete from "lines_comments" where "rule" = any($1)`, () => []],
  ];

  return {
    async query(sql: string, values: unknown[] = []): Promise<{ rows: Row[] }> {
      const words = sql.replace(/\s+/g, " ").trim();
      const answer = known.find(([q]) => (typeof q === "string" ? q === words : q.test(words)))?.[1];
      if (!answer) throw new Error(`The made-up database does not know this question: ${words.slice(0, 120)}`);
      // Copies, as a database gives them: what is done to an answer does nothing to what is kept.
      const rows = structuredClone(answer(values, words));
      if (!words.startsWith("select")) keep();
      return { rows };
    },
  };
}
