// A race on the web, and the signing of its lines, for an admin who is signed in. Nate's words, Dec 10: "They definitely need
// to be able race and sign lines." A race states its cost first, and calls nothing until an admin says go. It spends no more than
// the cap they give, and one over this Lines' own cap needs a typed yes. A line is signed by the owner alone, who types the
// rule's name: packages/rules holds that, and works the line out again from the race's own rows.
//
// Every press here is made with admin(), so neither a visitor nor a member starts anything. A member may read what was raced. A race is kept in the admin's own database: numbers, picks,
// and each case's name, and never a case's words.
import { answer, bodyOf, no, type Route, repoDoor, repoOf, type Rules, SLUG, type Texts, theirToken, timeOf } from "./hosted.ts";
import { NO_NAME } from "./names.ts";
import { clashOf } from "./pulls.ts";
import { type Admin, admin, AT, member, NOT_PROVED_YES, type Outside, owner, sameSigner } from "./sign-in.ts";
import { gaveNoAnswer, inItsTime, late, LEAST_MS, NO_ANSWER, PRESS_MS } from "./no-answer.ts";
import { inTries, type Waits } from "./tries.ts";
import { asking, logged, LOOK_AGAIN, READ_AGAIN, type Step, stepOf, thrown, trouble } from "./trouble.ts";

export const RACE = `${AT}/race`;
/** Which real yeses a Flag's sure no would have let past, by issue: the owner's alone. Everyone else has the count. Phase H, item 8. */
export const MISSED = `${RACE}/missed`;
/** wb-14: a person labels a rule's cases, one closed issue at a time. Kept in Lines' own database, never in the cases repo. */
export const LABELS = `${AT}/labels`;

type Model = { id: string; usdPerInputToken: number; usdPerCall: number; zeroDataRetention: "all" | "some" | "none" };
type CaseFile = { from: "public" | "private" | "made-up"; cases: unknown[] };
/** `dropped`: each model left out before any call, as it cannot promise not to train, with why in words: the engine's eedb6f8, dec17-laya-training. */
type Left = readonly { id: string; why: string }[];
/** The models a plan left out, each with its words: only an id and words a person reads, never anything else the engine gave. */
export const leftOf = (p: { dropped?: unknown }): Left =>
  Array.isArray(p.dropped) ? p.dropped.flatMap((d) => (d && typeof d.id === "string" && typeof d.why === "string" && d.why.trim() ? [{ id: d.id, why: d.why.trim() }] : [])) : [];
type Plan = { rule?: { form?: string; options: readonly { id: string }[] }; sameAs?: SameAs; cases: readonly { id: string }[]; byOption: Readonly<Record<string, number>>; models: readonly { id: string; calls: number; usd: number }[]; calls: number; estimateUsd: number; dropped?: Left };
type Raced = { models: readonly { id: string }[]; spentUsd: number; stopped: string | null; rows: unknown[] };
/** The lane's label for a call the Gateway said no to before any model was asked, as costNothing in src/refused.ts reads it. */
const REFUSED = /^(?!\w*Retry)\w+Error 4(?!08)\d\d$/;
/** One call back, as runRace's onRow tells it: which model, what it picked, the truth, what it cost, and any error. */
type Row = { model: string; pick: string | null; truth: string; usd?: number | undefined; error?: unknown };
/**
 * A race as it goes, counted from its rows, for the page to draw. Numbers only: never a case. A failed call is back and never right.
 * Each write is numbered from 0 (`seq`) and timed by the server's clock (`at`, ms), so the page measures each car's pace between two
 * reads, and the Work pane, shell Part 3, reads each write as one progress event of the race's run. `from` is when the first was
 * written, with nothing back: the grid, so a page that came in after it still starts its cars there.
 */
type Progress = { calls: number; back: number; spentUsd: number; capUsd: number; seq?: number; at?: number; from?: number; /** Each model the plan left out, and why: so the page says why a car is missing. */ left?: Left; /** Of a race on another rule's cases, how that rule's answers were read as this one's: bug is yes. Only those that were. */ read?: Readonly<Record<string, string>>; models: { id: string; calls: number; back: number; right: number; failed: number; spentUsd: number; /** Calls that failed as the Gateway said no to them: those cost nothing. */ refused?: number; /** Any other call back with no bill, failed or not: what it cost, if it cost, is not known. */ unbilled?: number; dropped: boolean }[] };
/**
 * How often, at most, a race writes its progress while it runs: as calls come back, the first at once. Nate's "now" order of Dec 17,
 * part 3: "the server writes progress as calls come back, at most every 250 ms".
 */
export const PROGRESS_MS = 250;
/**
 * Writes what comes in at most once every `ms`: the first at once, and each after it as soon as `ms` has passed since the last. Each write
 * is told its own time, read once. A timer may fire a moment before its time by this clock, and then two writes were 249 ms apart, as a
 * test caught under load, Dec 18. So a timer that fires early waits out the rest.
 */
export function atMostEvery(ms: number, write: (at: number) => void, { now, later = (f, wait) => { const t = setTimeout(f, wait); return () => clearTimeout(t); }, wrote: before = null }: { now: () => number; later?: (f: () => void, wait: number) => () => void; /** When the last one before these was. */ wrote?: number | null }) {
  let wrote = before;
  let waits: (() => void) | null = null;
  const soon = (): void => {
    if (waits) return;
    const at = now();
    const wait = wrote === null ? 0 : wrote + ms - at;
    if (wait <= 0) {
      wrote = at;
      return write(at);
    }
    waits = later(() => {
      waits = null;
      soon();
    }, wait);
  };
  return {
    soon,
    stop() {
      waits?.();
      waits = null;
    },
  };
}

/** How much of a repo's closed issues was read, as packages/race says it. */
type HowMuchRead = { readonly issues: number; readonly of: number | null; readonly more: boolean; readonly again?: number };
type State = { id: string; rule: unknown; state: "draft" | "accepted" | "signed"; lines?: readonly { evidence?: { measuredAt?: string } }[] };
type Said = { why: string };
/** Another rule's race, as these cases came from it: how many of its cases could not be read again. The rest is the engine's own. */
type SameAs = { left: number; fold?: Readonly<Record<string, string>>; race?: { rows?: readonly { truth: string; pick: string | null }[] } };
type Side = "yes" | "no";

/**
 * How another rule's answers were read as this one's, where they were: each answer that race recorded or picked which is not one of this
 * rule's own, and what it counts as. None where the two share their answers, as a Rate and the Sort beside it do.
 */
export function readAs(plan: Plan): Readonly<Record<string, string>> | null {
  const { fold = {}, race } = plan.sameAs ?? {};
  const own = new Set(plan.rule?.options.map((o) => o.id) ?? []);
  const said = new Set((race?.rows ?? []).flatMap((r) => (r.pick === null ? [r.truth] : [r.truth, r.pick])));
  const used = Object.entries(fold).filter(([from, to]) => said.has(from) && !own.has(from) && own.has(to));
  return used.length ? Object.fromEntries(used) : null;
}

/** What the channel hands it: packages/race, packages/rules' reader, the Gateway, and a pg Pool. */
export type RaceKit = {
  listModels(): Promise<readonly Model[]>;
  /** Newest first, at most `most`. GitHub lists pull requests among them, so fewer is fewer pages to read. */
  closedIssues(repo: string, reader: { token: string }, most?: number): Promise<CaseFile & { readonly read?: HowMuchRead }>;
  /** How much of the closed issues was read, in words: the same on the web and at the command line. With none handed in, a race goes on and says nothing of it: prove:owner holds that the Brief does. */
  readWords?(read: HowMuchRead): string;
  casesFor(file: CaseFile, rule: never, labels: never): { id: string }[];
  planRace(of: { rule: unknown; cases: never; from: CaseFile["from"]; models: never; exceptions: Record<string, string>; sameAs?: never }): { plan: Plan } | Said;
  runRace(plan: never, how: { capUsd: number; ask: never; report: string; signal: AbortSignal; onRow?: (row: Row) => void }): Promise<{ run: Raced } | Said>;
  lineToSign(run: never, model: string): { line: unknown } | Said;
  /** A rule's lines to sign, whole: one, or the sides of a Flag named. With none handed in, a Flag's lines cannot be signed here. */
  linesToSign?(run: never, model: string, sides: readonly Side[]): { lines: readonly unknown[] } | Said;
  /** Which real yeses a sure no would have let past, by each case's name. */
  missedYesesOf?(run: never, model: string): string[];
  /** The cases another rule was raced on, as this rule's: which it has an answer for, and those with their words read fresh. */
  raceCases?(race: never, rule: never, labels: never): readonly { id: string }[];
  casesOfRace?(of: { race: never; rule: never; labels: never; read: (ids: readonly string[]) => Promise<unknown> }): Promise<{ cases: unknown[]; from: CaseFile["from"]; sameAs: SameAs } | Said>;
  /** Many issues' words at once, by owner/repo#12, read only. */
  issuesByNumber?(ids: readonly string[], reader: { token: string }): Promise<unknown>;
  /** What this build was made with, where it knows: server/running.ts. */
  running?(): { ruleFiles: readonly unknown[] };
  parseRaceRun(value: unknown): unknown;
  readRuleset(files: Texts): Promise<{ owner: string | null; rules: readonly State[] }>;
  /** The owner's taps in the Brief, as cases. Left out where there are none to have. */
  taps?(token: string): Promise<CaseFile>;
  /** Asks a model through the Gateway, or null where no model may be called: anywhere but production. */
  ask: unknown;
  /** Throws when there is no database. */
  pool(): { query(sql: string, values?: unknown[]): Promise<{ rows: Record<string, unknown>[] }> };
};
/** How long a write is asked again while the database is silent, for a test that has less time. No part of the kit: whoever hands that over hands over all of it. */
export type Hurried = { waits?: { begin: Waits; save: Waits } };

/**
 * The repo whose closed issues a race measures on, and only reads: LINES_CASES_REPO, or LINES_REPO, the one the Brief labels,
 * when it is unset. The orchestrator's call, Dec 11, 3:45 p.m.: the Brief's own repo may have no labeled history, as a sandbox
 * has none, so the cases may come from a public repo such as vercel/eve. Nothing is ever written to it: a race only reads.
 */
export const casesRepo = (env: Outside["env"]): string | null => {
  const name = (env["LINES_CASES_REPO"] || env["LINES_REPO"] || "").trim();
  return /^[\w.-]+\/[\w.-]+$/.test(name) && !name.includes("..") ? name : null;
};

/** Nate's own rule for a live call: under 5 cents it states its cost and goes. LINES_RACE_CAP is an admin's own, in dollars. */
export function capOf(env: Outside["env"]): number {
  const said = env["LINES_RACE_CAP"];
  if (said === undefined) return 0.05;
  const n = /^\d{1,3}(\.\d{1,4})?$/.test(said.trim()) ? Number(said) : Number.NaN;
  // Set and unreadable is no cap to spend under: every race then needs a typed yes.
  return Number.isFinite(n) ? n : 0;
}
/** No typed yes allows more than this, in dollars: a slip of a key is not a hundred dollars. */
const MOST_CAP = 25;
/** Vercel ends a request at five minutes. A race stops itself before, with time left to keep what it paid for. */
const REQUEST_MS = 5 * 60_000;
const KEEP_MS = 30_000;
const MOST_MS = 4 * 60_000;
/** More cases than this say little more, and cost. The newest are raced. */
const MOST_CASES = 500;
/**
 * A plan, kept in this server's memory alone so the run races exactly the cases its cost was stated on, with no second read.
 * The orchestrator's call, Dec 12, A: words included, never in the database, a log, an error, or an answer; ten minutes; at most
 * twenty; tied to the admin, the rule, the models, where the cases came from, and how many. Any miss reads again, as before.
 * Live, Dec 12: on vercel/eve the second read took 65 seconds before a race's row was written or a model called.
 */
const KEPT_MS = 10 * 60_000;
const MOST_KEPT = 20;
/** A race never heard of again was cut off: it stops itself, and has kept its end or not, within five minutes. */
const CUT_OFF = "'It was cut off.'";
/** One whose row was made and never marked as begun. No model is called before the mark, and one that comes at all comes within a few seconds. */
const NEVER = "It did not begin, since this Lines could not reach its database. Nothing was called.";
const NEVER_BEGAN = `'${NEVER}'`;
/** Why a race with no end has ended all the same, as Postgres says it, or null for one that goes on. */
const OVER = `case when "progress" is null and "started_at" < now() - interval '1 minute' then ${NEVER_BEGAN} when "started_at" < now() - interval '6 minutes' then ${CUT_OFF} end`;
/** When it ended, as far as is known: when its last progress was written. */
const LAST_HEARD = `greatest("started_at", to_timestamp(("progress"->>'at')::double precision / 1000))`;
/** A race's row as it stands, for a read, which writes nothing: one that is over has an end, whether or not a later race has written it. */
const AS_IT_STANDS = `"id", "rule", "by", "started_at", "run", "progress", case when "ended_at" is null and (${OVER}) is not null then ${LAST_HEARD} else "ended_at" end as "ended_at", case when "ended_at" is null then ${OVER} else "why" end as "why"`;
/** With Runs' own limit on each question before it, a person is told within 20 seconds. */
const WAITS = { begin: { ms: 6_000, every: 3_000, pause: 1_000 }, save: { ms: 18_000, every: 5_000, pause: 1_000 } };
type Write = readonly [sql: string, values: unknown[]];
/**
 * What this copy of the server still owes each database: the writes that no answer came to. Each is made as soon as the database answers, at
 * the next look or press here. None stands in for another, though both are of one race: two presses can each owe its own end, and one may owe
 * what the race found. The routes are made again when a setting changes, and what is owed is not lost with them.
 */
const OWED = new WeakMap<RaceKit, Set<Write>>();

const cents = (usd: number): string => `${Number((usd * 100).toFixed(2))} cents`;
const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;

/** `of` is the rule whose race the cases come from, when they come from one. Then it is every case of that race, and `most` is not read. */
type Wanted = { rule: string; models: string[]; from: "issues" | "taps" | "labels" | "race"; most: number; of: string | null };
function wantedOf(b: Record<string, unknown>): Wanted | null {
  const { rule, models, from, most = 150, of } = b;
  if (typeof rule !== "string" || !SLUG.test(rule) || (from !== "issues" && from !== "taps" && from !== "labels" && from !== "race")) return null;
  if (from === "race" && (typeof of !== "string" || !SLUG.test(of) || of === rule)) return null;
  if (!Array.isArray(models) || !models.length || models.length > 10 || !models.every((m): m is string => typeof m === "string" && /^[a-z0-9-]+\/[a-z0-9.-]+$/.test(m))) return null;
  return typeof most === "number" && Number.isInteger(most) && most > 0 && most <= MOST_CASES ? { rule, models, from, most, of: from === "race" ? (of as string) : null } : null;
}

/** The models the rule's lines carry an exception for, signed by the owner: they keep what they are sent. */
function exceptionsOf(files: Texts, rule: string, owner: string | null): Record<string, string> {
  try {
    const { lines } = JSON.parse(files[`rules/${rule}/lines.json`] ?? "null") as { lines: { rule: string; model: string; exemptionSignedBy?: string }[] };
    return Object.fromEntries(lines.flatMap((l) => (l.rule === rule && owner && l.exemptionSignedBy?.toLowerCase() === owner.toLowerCase() ? [[l.model, owner]] : [])));
  } catch {
    return {};
  }
}
const labelsOf = (files: Texts, rule: string): unknown => {
  try {
    return JSON.parse(files[`rules/${rule}/cases.json`] ?? "null");
  } catch {
    return null;
  }
};

const NOT_A_PRESS = "That is not a press Lines knows. Nothing was called.";
const NO_MODELS = "This Lines may not call a model here. A race runs where Lines is deployed. Nothing was called.";
const ONE_AT_A_TIME = "A race is running already. Wait for it to end. Nothing was called.";
/** What to do next where a cost or a race failed: before the race began, and after. Then models may have been called, whatever was kept of it. */
const NOT_BEGUN = "Nothing was called. Try again in a minute.";
const NOT_TOLD = "It cannot tell whether this race was run. Press Race again in a minute: one that was run is not run again.";
const MAY_HAVE_RUN = `The race may have been run. ${LOOK_AGAIN}`;
/** Beside what a race found, where its end was not kept, or no answer said that it was. Each sentence is short enough for one line of the race's box on a phone. */
const HERE_ONLY = "What it found is here until you close it. Its lines cannot be signed.";
const MAY_NOT_BE_KEPT = `This Lines could not reach its database. This race may not be kept. ${HERE_ONLY} Open it again in a minute to see.`;
const NOT_KEPT = `Lines could not keep this race. ${HERE_ONLY}`;

export function raceRoutes(kit: RaceKit & Hurried, rules: Rules, outside: Outside & { now: () => number; send?: typeof fetch }): Route[] {
  /**
   * A cases repo's closed issues, with the person's token: their own, or Lines' App's for one with no GitHub. The App's is made for the
   * rules repo, and GitHub's docs say nothing of it reading another owner's public repo. So when GitHub refuses the App's read (401,
   * 403, or 404), of a cases repo that is not the rules repo, it is read once more with no token, GET only, by the same door; and its
   * cases are taken only when that read finds it public. The token stays first: Vercel's shared addresses can spend GitHub's 60 an
   * hour. By the orchestrator's call, Dec 16, for the runs lane's D8 walk.
   */
  const casesOf = async (a: Admin, repo: string, token: string, most?: number): Promise<Awaited<ReturnType<RaceKit["closedIssues"]>>> => {
    try {
      return await kit.closedIssues(repo, { token }, most);
    } catch (e) {
      const { name, message } = (e ?? {}) as { name?: unknown; message?: unknown };
      const refused = name === "IssuesError" && typeof message === "string" && /no such repo|did not take the sign-in|may not read it/.test(message);
      const rulesAt = repoOf(outside.env);
      const isRules = rulesAt !== null && `${rulesAt.owner}/${rulesAt.repo}`.toLowerCase() === repo.toLowerCase();
      if (a.github !== null || !refused || isRules) throw e;
      const again = await kit.closedIssues(repo, { token: "" }, most).catch((second: unknown) => {
        // With no token GitHub lets only so much be read at a time. That it is spent, and when to try again, is something a person can use:
        // the first refusal, which they can do nothing about, is not. Any other second refusal says less than the first.
        const { name, message } = (second ?? {}) as { name?: unknown; message?: unknown };
        if (name === "IssuesError" && typeof message === "string" && /read only so much at a time/.test(message)) throw second;
        return null;
      });
      if (!again || again.from !== "public") throw e;
      return again;
    }
  };
  const { env, now } = outside;
  const { at } = repoDoor(rules, env, outside.send);
  const query = (sql: string, values: unknown[] = []) => asking("the database", async () => (await kit.pool().query(sql, values)).rows);
  const waits = kit.waits ?? WAITS;
  const owed = OWED.get(kit) ?? new Set<Write>();
  OWED.set(kit, owed);
  /** Makes each write that is owed. It throws where the database is still silent, so whoever asks next is told at once. */
  const settle = async () => {
    for (const write of [...owed]) {
      await query(...write).catch((e: unknown) => {
        if (gaveNoAnswer(thrown(e))) throw e;
      });
      owed.delete(write);
    }
  };
  /** Ends a race that never began, now or as soon as the database answers, so the next one does not wait for it. */
  const letGo = async (id: string, from: number) => {
    // Its row may be there or not. One that was ended already, or was begun by a later press, is left as it is.
    const end: Write = [`update lines_races set ended_at = now(), why = $2, progress = null where id = $1 and ended_at is null and (progress is null or progress->>'from' = $3)`, [id, NEVER, String(from)]];
    await inTries(() => query(...end), waits.begin).catch((e: unknown) => {
      if (gaveNoAnswer(thrown(e))) owed.add(end);
    });
  };
  /**
   * The presses of one plan that go on here at this moment, by its name: how many, and when the one at the race's row is done there. A person
   * can press twice, and the second can make the same plan again and run it while the first hears nothing.
   */
  type Here = { presses: number; turn: Promise<void> };
  const here = new Map<string, Here>();
  /**
   * One press of a plan at a time from the race's row to its mark, or to its end where it never began: so the next finds what is so, and is not
   * shown a race that the first has yet to let go. It waits for questions to the database alone, and as long as any press may. After that Lines
   * cannot tell.
   */
  const inTurn = async <T>(request: Request, of: Here | undefined, work: () => Promise<T>): Promise<T> => {
    if (!of) return work();
    const before = of.turn;
    let done = () => {};
    const mine = new Promise<void>((r) => (done = r));
    of.turn = before.then(() => mine);
    try {
      if ((await inItsTime(request, () => before, { most: PRESS_MS, least: LEAST_MS })) === NO_ANSWER) return await asking("the database", () => Promise.reject<never>(late()));
      return await work();
    } finally {
      done();
    }
  };
  /** Plans by their id, oldest first. */
  const kept = new Map<string, { at: number; by: string; want: string; plan: Plan }>();
  const wantOf = (w: Wanted) => JSON.stringify([w.rule, [...w.models].sort(), w.from, w.most, w.of]);
  const keep = (a: Admin, w: Wanted, plan: Plan): string => {
    for (const [id, k] of kept) if (now() - k.at > KEPT_MS) kept.delete(id);
    while (kept.size >= MOST_KEPT) kept.delete(kept.keys().next().value as string);
    const id = crypto.randomUUID();
    kept.set(id, { at: now(), by: a.id, want: wantOf(w), plan });
    return id;
  };
  /** The plan a run names, once, if it is this admin's, for this race, and fresh. */
  const take = (a: Admin, w: Wanted, id: unknown): { plan: Plan } | null => {
    if (typeof id !== "string") return null;
    const k = kept.get(id);
    kept.delete(id);
    return k && k.by === a.id && k.want === wantOf(w) && now() - k.at <= KEPT_MS ? { plan: k.plan } : null;
  };

  /**
   * Another rule's race, whole, with its rows: the one its signed lines were measured on, or its newest. By rule, so an old one is found
   * however many have run since.
   */
  const raceOf = async (rule: string, signed: State["lines"]): Promise<{ rows?: { case: string; model: string }[]; ranAt?: string } | null> => {
    const at = (signed ?? []).flatMap((l) => (typeof l.evidence?.measuredAt === "string" ? [l.evidence.measuredAt] : []));
    const [on] = at.length ? await query(`select run from lines_races where rule = $1 and run is not null and run->>'ranAt' = any($2::text[]) order by started_at desc limit 1`, [rule, at]) : [];
    const row = on ?? (await query("select run from lines_races where rule = $1 and run is not null order by started_at desc limit 1", [rule]))[0];
    return row?.["run"] ? (kit.parseRaceRun(row["run"]) as { rows?: { case: string; model: string }[]; ranAt?: string }) : null;
  };
  /** Whether a race's cases are issues of the repo this Lines reads cases from: its one way out to them. */
  const ofOurRepo = (ids: readonly string[]) => {
    const repo = casesRepo(env);
    return repo !== null && ids.length > 0 && ids.every((id) => id.toLowerCase().startsWith(`${repo.toLowerCase()}#`));
  };
  /**
   * The other rules whose race's cases this rule could be raced on, each with how many, for the cases box; and the models that race was run
   * on, since only those can be set side by side with it.
   */
  const othersFor = async (a: Admin, id: string): Promise<{ rule: string; cases: number; ranAt: string; models: string[] }[]> => {
    if (!kit.casesOfRace || !kit.raceCases || !kit.issuesByNumber) return [];
    const raced = (await query("select distinct rule from lines_races where run is not null and rule <> $1 order by rule", [id])).map((r) => String(r["rule"]));
    if (!raced.length) return [];
    const repo = await at(a);
    if (repo instanceof Response) return [];
    const { files } = await repo.door.read();
    const set = await kit.readRuleset(files);
    const mine = set.rules.find((r) => r.id === id);
    if (!mine) return [];
    const out: { rule: string; cases: number; ranAt: string; models: string[] }[] = [];
    for (const rule of raced) {
      const race = await raceOf(rule, set.rules.find((r) => r.id === rule)?.lines).catch(() => null);
      const cases = race ? kit.raceCases(race as never, mine.rule as never, labelsOf(files, id) as never) : [];
      if (race && ofOurRepo(cases.map((c) => c.id))) out.push({ rule, cases: cases.length, ranAt: String(race.ranAt), models: [...new Set((race.rows ?? []).map((r) => r.model))] });
    }
    return out;
  };

  /** What a race would ask, and about what it costs. It calls no model. */
  const plan = async (a: Admin, w: Wanted, step: Step): Promise<{ plan: Plan; read?: string } | Response> => {
    const repo = await at(a, step);
    if (repo instanceof Response) return repo;
    const token = await theirToken(a, step);
    if (!token) return no(401, "Your GitHub sign-in has ended. Sign in again.", { again: true });
    const { files } = await repo.door.read();
    const set = await kit.readRuleset(files);
    const state = set.rules.find((r) => r.id === w.rule);
    if (!state) return no(404, `There is no rule ${w.rule}.`);
    if (state.state === "draft") return no(409, `${w.rule} is a draft. Accept it before you race it.`);
    const of = casesRepo(env);
    const listed = async () => {
      step.doing = "models";
      const all = await kit.listModels();
      const missing = w.models.find((id) => !all.some((m) => m.id === id));
      return missing ? no(409, `The gateway does not list ${missing}.`) : w.models.map((id) => all.find((m) => m.id === id));
    };
    const planned = (got: { plan: Plan } | Said) => ("why" in got ? no(409, got.why) : got);
    if (w.from === "race") {
      const name = w.of as string;
      if (!kit.casesOfRace || !kit.issuesByNumber) return no(409, "This Lines cannot read another rule's race yet. Nothing was called.");
      step.doing = "race";
      const race = await raceOf(name, set.rules.find((r) => r.id === name)?.lines);
      if (!race) return no(409, `There is no race of ${name} here. Nothing was called.`);
      const ids = [...new Set((race.rows ?? []).map((r) => r.case))];
      if (!ofOurRepo(ids)) return no(409, `${name}'s race was on issues this Lines does not read: it reads ${of ?? "no repo"}. Nothing was called.`);
      const { issuesByNumber } = kit;
      step.doing = "issues";
      const got = await kit.casesOfRace({ race: race as never, rule: state.rule as never, labels: labelsOf(files, w.rule) as never, read: (all) => asking("GitHub", () => issuesByNumber(all, { token })) });
      if ("why" in got) return no(409, got.why);
      const models = await listed();
      if (models instanceof Response) return models;
      return planned(kit.planRace({ rule: state.rule, cases: got.cases as never, from: got.from, models: models as never, exceptions: exceptionsOf(files, w.rule, set.owner), sameAs: got.sameAs as never }));
    }
    if (w.from !== "taps" && !of) return no(409, "This Lines does not know which repo's issues to race on. Its owner sets LINES_CASES_REPO, or LINES_REPO, on Vercel.");
    if (w.from === "taps" && !kit.taps) return no(409, "There are no taps here to race on.");
    // How much was read is no part of a cases file, whose shape is strict: it is told, and the file goes on without it.
    step.doing = w.from === "taps" ? "taps" : "issues";
    const { read, ...file }: Awaited<ReturnType<RaceKit["closedIssues"]>> = w.from === "taps" ? await kit.taps!(token) : await asking("GitHub", () => casesOf(a, of ?? "", token));
    // A person's own labels, from Lines' own store, on that repo's closed issues: each one's answer for this rule is theirs.
    if (w.from === "labels") {
      step.doing = "labels";
      const given = new Map((await query(`select "subject", "label" from "lines_labels" where "rule" = $1`, [w.rule])).map((r) => [String(r["subject"]), String(r["label"])]));
      file.cases = file.cases.filter((c) => given.has(String((c as { id: unknown }).id))).map((c) => ({ ...(c as object), picks: { [w.rule]: given.get(String((c as { id: unknown }).id)) } }));
      if (!file.cases.length) return no(409, `No case of ${w.rule} is labeled yet. Label cases first. Nothing was called.`);
    }
    const models = await listed();
    if (models instanceof Response) return models;
    const cases = kit.casesFor(file, state.rule as never, labelsOf(files, w.rule) as never).slice(0, w.most);
    const got = planned(kit.planRace({ rule: state.rule, cases: cases as never, from: file.from, models: models as never, exceptions: exceptionsOf(files, w.rule, set.owner) }));
    return got instanceof Response || !read || !kit.readWords ? got : { ...got, read: kit.readWords(read) };
  };
  // Its type and its options in order, since a record puts levels named 3, 2, 1 in number order. And, from another rule's race, how many
  // of its cases could not be read again, so they are left out.
  const told = ({ plan: p, read }: { plan: Plan; read?: string }) => ({ cases: p.cases.length, ...(read ? { read } : {}), ...(p.rule?.form ? { form: p.rule.form } : {}), ...(p.rule ? { options: p.rule.options.map((o) => o.id) } : {}), ...(p.sameAs ? { leftOut: p.sameAs.left } : {}), byOption: p.byOption, models: p.models.map(({ id, calls, usd }) => ({ id, calls, usd })), calls: p.calls, estimateUsd: p.estimateUsd, dropped: leftOf(p) });

  /** A race as a page may read it: its numbers, and none of its rows, which name each case. */
  const asRead = ({ id, rule, by, started_at, ended_at, why, run, progress }: Record<string, unknown>) => {
    const { rows: _rows, ...numbers } = (run ?? {}) as Record<string, unknown>;
    // A Lines account by its id alone: one kept before Dec 20 may have an address in its name, with the "@" made a space.
    return { id, rule, by: String(by).replace(/^(lines:\S+) .*$/su, `$1 ${NO_NAME}`), startedAt: started_at, endedAt: ended_at, why, run: run ? numbers : null, progress: progress ?? null };
  };

  /** One race's row, as it stands. */
  const rowOf = async (id: string) => (await query(`select ${AS_IT_STANDS} from lines_races where id = $1`, [id]))[0];
  /** Whether it began: from then on models may have been called. */
  const began = (row: Record<string, unknown> | undefined) => row !== undefined && (row["progress"] !== null || row["run"] !== null);

  /** A press of Race. Its words are said while it still counts as one that goes on, so each knows of the other. */
  const go = async (request: Request, a: Admin, w: Wanted, b: Record<string, unknown>, step: Step): Promise<Response> => {
    const { plan: named } = b;
    if (typeof named !== "string") return goes(request, a, w, b, step);
    const of = here.get(named) ?? { presses: 0, turn: Promise.resolve() };
    here.set(named, of);
    of.presses += 1;
    try {
      return await goes(request, a, w, b, step, of);
    } catch (e) {
      return trouble(e, step);
    } finally {
      of.presses -= 1;
      if (!of.presses) here.delete(named);
    }
  };
  const goes = async (request: Request, a: Admin, w: Wanted, b: Record<string, unknown>, step: Step, of?: Here): Promise<Response> => {
    const pressed = now();
    const { capUsd, estimateUsd, typed, plan: named } = b;
    if (typeof capUsd !== "number" || !(capUsd > 0) || typeof estimateUsd !== "number") return no(400, NOT_A_PRESS);
    if (!kit.ask) return no(409, NO_MODELS);
    // Whether Lines knows that nothing was called is asked as the words are said, and never before a wait: a press of the same plan at the
    // same moment may have begun the race by the end of it. It knows so of a plan that is here still, unused, of one that this press took, and
    // where no plan was named. But not while another press of that plan goes on: it can make the plan again, and run it.
    let mine = named === undefined;
    step.next = () => ((mine || kept.has(named as string)) && (!of || of.presses === 1) ? NOT_BEGUN : NOT_TOLD);
    /** The race's row, once no other press here is at it, and what was owed is made. */
    const looked = () => inTurn(request, of, async () => (await settle(), rowOf(named as string)));
    // The plan's own name is the race's. A press whose answer was lost is pressed again, and the race it began is given as it stands, never
    // run twice. The plan may have been made by another copy of the server, so the database is asked, and not this one's memory alone. One
    // that is another person's, or another rule's, is told as one that was never made.
    if (named !== undefined) {
      if (typeof named !== "string" || !UUID.test(named) || (kept.has(named) && kept.get(named)?.by !== a.id)) return no(400, NOT_A_PRESS);
      step.doing = "race";
      await settle();
      let there = await rowOf(named);
      // It may be marked by a press here that hears nothing, and lets it go.
      if (there && began(there) && of && of.presses > 1) there = await looked();
      if (there && (!sameSigner(String(there["by"]), a.handle) || there["rule"] !== w.rule)) return no(400, NOT_A_PRESS);
      if (there && began(there)) return answer(200, asRead(there));
    }
    const ours = capOf(env);
    if (capUsd > MOST_CAP) return no(409, `A race here may spend at most ${cents(MOST_CAP)}. Nothing was called.`);
    if (capUsd > ours && typed !== "yes") return no(409, `That may spend more than this Lines' own cap of ${cents(ours)}. Type yes to let it. Nothing was called.`, { needsYes: true });
    mine ||= kept.has(named as string);
    const planned = take(a, w, named) ?? (await plan(a, w, step));
    /** Says that nothing was called, once that is looked at: the other press of this plan may have begun while it was made again here. */
    const refuse = async (said: Response): Promise<Response> => {
      const there = mine ? undefined : await looked();
      return there && began(there) ? answer(200, asRead(there)) : said;
    };
    if (planned instanceof Response) return refuse(planned);
    // What was agreed to is the cost that was stated. A cent's worth of rounding aside, more than that is asked again.
    if (planned.plan.estimateUsd > estimateUsd * 1.001) return refuse(no(409, `It would cost about ${cents(planned.plan.estimateUsd)} now, which is more than you were told. Nothing was called.`, { stale: true }));
    const id = named ?? crypto.randomUUID();
    // Its progress, written as calls come back, at most once a second, so a page can draw the race and one that left can come back.
    const progress: Progress = { calls: planned.plan.calls, back: 0, spentUsd: 0, capUsd, ...(leftOf(planned.plan).length ? { left: leftOf(planned.plan) } : {}), ...(readAs(planned.plan) ? { read: readAs(planned.plan)! } : {}), models: planned.plan.models.map((m) => ({ id: m.id, calls: m.calls, back: 0, right: 0, failed: 0, spentUsd: 0, dropped: false })) };
    let seq = 0;
    let from = now();
    /** The progress as it is now, numbered and timed: what one write keeps. `from` is when the first was, at the grid. */
    const stamped = (at: number) => JSON.stringify({ ...progress, seq: seq++, at, from });
    step.doing = "race";
    /** Its row, and its mark as begun, or the answer to give instead: another race goes, or this one does already. */
    const begins = async (): Promise<Response | null> => {
      from = now();
      let made = false;
      try {
        await settle();
        await query(`update lines_races set ended_at = ${LAST_HEARD}, why = ${OVER} where ended_at is null and (${OVER}) is not null`);
        made = true;
        // One race at a time, held by an index in the database, so two presses at once never both spend.
        // One of this name that never began is begun now.
        await query(
          `insert into lines_races as r (id, rule, by, cap_usd) values ($1, $2, $3, $4)
         on conflict (id) do update set started_at = now(), ended_at = null, why = null, cap_usd = excluded.cap_usd where r.progress is null and r.run is null`,
          [id, w.rule, a.handle, capUsd],
        );
        // Its first progress marks it as begun, and no model is called until the database has said that it is. So a row with none never began,
        // and of two presses for one plan at the same moment, one marks it.
        const [begun] = await query("update lines_races set progress = $2 where id = $1 and ended_at is null and progress is null returning id", [id, stamped(from)]);
        if (!begun) {
          const there = await rowOf(id);
          if (there && began(there)) return answer(200, asRead(there));
          throw new Error("The race's row was ended before it began.");
        }
        return null;
      } catch (e) {
        if ((thrown(e) as { code?: unknown } | null)?.code === "23505") {
          // Another race is going, or this one, begun by the other of two presses.
          const there = await rowOf(id);
          return there && began(there) ? answer(200, asRead(there)) : no(409, ONE_AT_A_TIME);
        }
        if (made) await letGo(id, from);
        throw e;
      }
    };
    const instead = await inTurn(request, of, begins);
    if (instead) return instead;
    // From here on models may be called, so nothing that fails may say that none was.
    step.next = MAY_HAVE_RUN;
    // A call came back: write now, or as soon as PROGRESS_MS has passed since the last write. One write at a time: while the database is slow
    // to answer, or silent, none is waited for and none is saved up, and the next one says where the race is by then.
    let writing = false;
    const { soon, stop } = atMostEvery(PROGRESS_MS, (at) => {
      if (writing) return;
      writing = true;
      void query("update lines_races set progress = $2 where id = $1 and ended_at is null", [id, stamped(at)]).catch(() => undefined).finally(() => (writing = false));
    }, { now, wrote: from });
    const onRow = (row: Row) => {
      const m = progress.models.find((x) => x.id === row.model);
      if (!m) return;
      const failed = Boolean(row.error) || row.pick === null;
      // A model whose first call failed is out of the race: runRace asks it nothing more.
      if (failed && m.back === 0) m.dropped = true;
      m.back += 1;
      progress.back += 1;
      if (failed) m.failed += 1;
      else if (row.pick === row.truth) m.right += 1;
      const billed = typeof row.usd === "number" && Number.isFinite(row.usd);
      if (failed && REFUSED.test(String(row.error))) m.refused = (m.refused ?? 0) + 1;
      else if (!billed) m.unbilled = (m.unbilled ?? 0) + 1;
      const usd = billed ? row.usd! : 0;
      m.spentUsd += usd;
      progress.spentUsd += usd;
      soon();
    };
    let run: Raced | null = null;
    let why: string | null = null;
    try {
      const got = await kit.runRace(planned.plan as never, { capUsd, ask: kit.ask as never, report: `lines_races ${id}`, signal: AbortSignal.timeout(Math.max(KEEP_MS, Math.min(MOST_MS, pressed + REQUEST_MS - KEEP_MS - now()))), onRow });
      if ("why" in got) why = got.why;
      else run = got.run;
    } catch {
      why = "It stopped, and Lines does not know why.";
    }
    stop();
    step.doing = "result";
    const ended = now();
    const last = stamped(ended);
    // By its id, with every value written out, so it is safe to make twice, and to make later. A progress write that comes after it finds the race ended.
    const save: Write = [
      "update lines_races set ended_at = greatest(started_at, to_timestamp($5::double precision / 1000)), why = $2, run = $3, progress = $4 where id = $1 returning id, rule, by, started_at, ended_at, why, run, progress",
      [id, why, run ? JSON.stringify(run) : null, last, ended],
    ];
    try {
      const [row] = await inTries(() => query(...save), waits.save);
      if (!row) throw new Error("The race's row is gone.");
      return answer(200, asRead(row));
    } catch (e) {
      const { silent } = logged(e, step);
      if (silent) owed.add(save);
      // It is paid for, so what it found is given all the same. Nothing is signed from it: a line is signed from the race as it was kept.
      const found = asRead({ id, rule: w.rule, by: a.handle, started_at: new Date(from), ended_at: new Date(Math.max(from, ended)), why, run, progress: JSON.parse(last) as unknown });
      return answer(200, { ...found, notKept: silent ? MAY_NOT_BE_KEPT : NOT_KEPT });
    }
  };

  const sign = async (a: Admin, b: Record<string, unknown>, step: Step): Promise<Response> => {
    const { race, model, typed, sides = [] } = b;
    if (!a.proved) return no(403, NOT_PROVED_YES);
    // The sides of a Flag the owner signs: yes, no, or both. A Sort and a Rate name none.
    const isSides = (v: unknown): v is Side[] => Array.isArray(v) && v.every((s) => s === "yes" || s === "no") && new Set(v).size === v.length;
    if (typeof race !== "string" || !UUID.test(race) || typeof model !== "string" || typeof typed !== "string" || !isSides(sides)) return no(400, "That is not a press Lines knows. Nothing changed.");
    step.doing = "race";
    const [row] = await query("select * from lines_races where id = $1", [race]);
    if (!row?.["run"]) return no(404, "That race is not here. Nothing changed.");
    const rule = String(row["rule"]);
    const run = kit.parseRaceRun(row["run"]) as never;
    const one = kit.linesToSign ? null : kit.lineToSign(run, model);
    const got = kit.linesToSign ? kit.linesToSign(run, model, sides) : "why" in one! ? one : { lines: [one!.line] };
    if ("why" in got) return no(409, got.why);
    const repo = await at(a, step);
    if (repo instanceof Response) return repo;
    const clash = clashOf(await repo.open(), rule);
    if (clash) return clash;
    const before = await repo.door.read();
    step.doing = "accept";
    const result = await rules.giveYes(before.files, { kind: "sign", rule, ...(sides.length ? { lines: got.lines } : { line: got.lines[0] }) }, { by: a.handle, at: timeOf(now), typed, via: "hosted", proved: true });
    if (!result.ok) return no(409, result.why, result.stale ? { stale: true } : {});
    const saved = await repo.door.write(result, before.at);
    return answer(200, { at: saved.at, url: saved.url ?? null, via: repo.via });
  };

  const look = member(async (request, a) => {
    // With a rule named, as its race panel opens: the races whose cases it could use too. A page watching a race asks with none.
    const rule = new URL(request.url).searchParams.get("rule") ?? "";
    const others = SLUG.test(rule) && a.role !== "member" ? await othersFor(a, rule).catch(() => []) : [];
    const models = await kit.listModels().catch(() => []);
    const step = stepOf(request, READ_AGAIN);
    step.doing = "races";
    try {
      await settle();
      const races = await query(`select ${AS_IT_STANDS} from lines_races order by started_at desc limit 20`);
      const labeled = Object.fromEntries((await query(`select "rule", count(*)::int as n from "lines_labels" group by "rule"`).catch(() => [])).map((r) => [String(r["rule"]), Number(r["n"])]));
      return answer(200, { labeled, models, capUsd: capOf(env), mostUsd: MOST_CAP, repo: casesRepo(env), taps: kit.taps !== undefined, can: kit.ask !== null, may: a.role !== "member", owner: a.role === "owner", others, races: races.map(asRead) });
    } catch (e) {
      return trouble(e, step);
    }
  }, outside);

  /** The issues behind a Flag's count of yeses a sure no would let past. The owner alone: not an admin, a member, or a visitor. */
  const missed = owner(async (request) => {
    const asked = new URL(request.url).searchParams;
    const [race, model] = [asked.get("race") ?? "", asked.get("model") ?? ""];
    if (!UUID.test(race) || !model || model.length > 200) return no(400, "Say which race, and which model.");
    if (!kit.missedYesesOf) return no(409, "This Lines cannot list them yet.");
    const step = stepOf(request, READ_AGAIN);
    step.doing = "race";
    try {
      const [row] = await query("select run from lines_races where id = $1", [race]);
      if (!row?.["run"]) return no(404, "That race is not here.");
      return answer(200, { issues: kit.missedYesesOf(kit.parseRaceRun(row["run"]) as never, model) });
    } catch (e) {
      return trouble(e, step);
    }
  }, outside);

  const press = admin(async (request, a) => {
    const b = await bodyOf(request);
    if (!b) return no(400, NOT_A_PRESS);
    const step = stepOf(request, b["do"] === "sign" ? LOOK_AGAIN : NOT_BEGUN);
    try {
      if (b["do"] === "sign") return await sign(a, b, step);
      const w = wantedOf(b);
      if (!w) return no(400, NOT_A_PRESS);
      if (b["do"] === "run") return await go(request, a, w, b, step);
      if (b["do"] !== "plan") return no(400, NOT_A_PRESS);
      const got = await plan(a, w, step);
      return got instanceof Response ? got : answer(200, { ...told(got), capUsd: capOf(env), plan: keep(a, w, got.plan) });
    } catch (e) {
      return trouble(e, step);
    }
  }, outside);

  /** A rule's options, as its rule.json in the repo has them, or the answer to give instead. */
  const optionsOf = async (a: Admin, rule: string, step: Step): Promise<{ question: string; form?: string; options: { id: string; sentence: string }[]; wayOut: string | null } | Response> => {
    const repo = await at(a, step);
    if (repo instanceof Response) return repo;
    try {
      const parsed = JSON.parse((await repo.door.read()).files[`rules/${rule}/rule.json`] ?? "null") as { form?: unknown; question?: unknown; options?: unknown; wayOut?: unknown } | null;
      const options = Array.isArray(parsed?.options) ? parsed.options.flatMap((o) => (o && typeof o.id === "string" ? [{ id: o.id as string, sentence: String(o.sentence ?? "") }] : [])) : [];
      if (!parsed || !options.length) return no(404, `There is no rule ${rule}.`);
      return { question: String(parsed.question ?? ""), ...(parsed.form === "flag" || parsed.form === "rate" ? { form: parsed.form } : {}), options, wayOut: typeof parsed.wayOut === "string" ? parsed.wayOut : null };
    } catch (e) {
      return trouble(e, step);
    }
  };

  /** wb-14: the next closed issues of the cases repo with no label of this rule yet, and the counts so far. It only reads. */
  const toLabel = admin(async (request, a) => {
    const rule = new URL(request.url).searchParams.get("rule") ?? "";
    if (!SLUG.test(rule)) return no(400, "Say which rule to label.");
    const of = casesRepo(env);
    if (!of) return no(409, "This Lines does not know which repo's issues to label. Its owner sets LINES_CASES_REPO, or LINES_REPO, on Vercel.");
    const step = stepOf(request, READ_AGAIN);
    const shape = await optionsOf(a, rule, step);
    if (shape instanceof Response) return shape;
    try {
      const token = await theirToken(a, step);
      if (!token) return no(401, "Your GitHub sign-in has ended. Sign in again.", { again: true });
      step.doing = "labels";
      const rows = await query(`select "subject", "label" from "lines_labels" where "rule" = $1`, [rule]);
      const done = new Set(rows.map((r) => String(r["subject"])));
      const byOption: Record<string, number> = {};
      for (const r of rows) byOption[String(r["label"])] = (byOption[String(r["label"])] ?? 0) + 1;
      // Newest first: the newest labeled-plus-forty hold at least forty with no label. vercel/eve lists five pull requests for each
      // issue, so all its 1,000 newest took 60 seconds a look, live, Dec 11. This is a few pages.
      step.doing = "issues";
      const file = await asking("GitHub", () => casesOf(a, of, token, done.size + 40));
      const next = (file.cases as { id: string; title: string; body: string }[]).filter((c) => !done.has(c.id)).slice(0, 10).map((c) => ({ id: c.id, title: c.title, body: c.body.slice(0, 8000) }));
      return answer(200, { rule, ...shape, repo: of, labeled: rows.length, byOption, next });
    } catch (e) {
      return trouble(e, step);
    }
  }, outside);

  /** A label, or one taken back. Only an option of the rule, on a closed issue of the cases repo, by a person who may race. */
  const label = admin(async (request, a) => {
    const b = await bodyOf(request);
    const { rule, case: subject, option } = b ?? {};
    const of = casesRepo(env);
    if (b?.["do"] !== "label" || typeof rule !== "string" || !SLUG.test(rule) || typeof subject !== "string" || !of || !new RegExp(`^${of.replace(/[.]/g, "\\.")}#[1-9]\\d{0,9}$`).test(subject) || (option !== null && typeof option !== "string")) return no(400, "That is not a label Lines knows. Nothing changed.");
    const step = stepOf(request, LOOK_AGAIN);
    const shape = await optionsOf(a, rule, step);
    if (shape instanceof Response) return shape;
    if (option !== null && !shape.options.some((o) => o.id === option)) return no(400, `${String(option)} is not an option of ${rule}. Nothing changed.`);
    step.doing = "label";
    try {
      if (option === null) await query(`delete from "lines_labels" where "rule" = $1 and "subject" = $2`, [rule, subject]);
      else await query(`insert into "lines_labels" ("rule", "subject", "label", "by") values ($1, $2, $3, $4) on conflict ("rule", "subject") do update set "label" = excluded."label", "by" = excluded."by", "at" = now()`, [rule, subject, option, a.handle]);
      const [n] = await query(`select count(*)::int as n from "lines_labels" where "rule" = $1`, [rule]);
      return answer(200, { labeled: Number(n?.["n"] ?? 0) });
    } catch (e) {
      return trouble(e, step);
    }
  }, outside);

  return [
    { method: "GET", path: RACE, handler: look },
    { method: "POST", path: RACE, handler: press },
    { method: "GET", path: MISSED, handler: missed },
    { method: "GET", path: LABELS, handler: toLabel },
    { method: "POST", path: LABELS, handler: label },
  ];
}
