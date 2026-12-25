// What is going on in this Lines, for the chat to answer from: its rules, how each has done, the last races' counts, and the
// last Brief's cards. An issue is named by its number, and none of its words are here: they are a stranger's.
import { isSureNo, labelFor, type Store, type Ticket } from "@eve-lines/lane";
import type { Ruleset } from "@eve-lines/rules";
import { formOf, type Rule, type SignedLine } from "@eve-lines/shapes";

export interface From {
  /** The rules, by rulesNow or rulesAsBuilt. */
  rules(): Promise<unknown>;
  /** The last races, newest first, as lines_races keeps them. */
  races(): Promise<readonly Record<string, unknown>[]>;
  store(): Promise<Pick<Store, "list" | "briefs">>;
}

const MOST_RULES = 40;
const MOST_CARDS = 30;

/** A rule's type, as a person reads it. */
const TYPE = { sort: "Sort", flag: "Flag", rate: "Rate" } as const;

const lineOf = (line: SignedLine | null) =>
  line && { model: line.model, callLine: line.call, fileLine: line.file, signedAt: line.signedAt, measuredOnCases: line.evidence.cases, rightRate: line.evidence.rightRate, aboveCallLine: line.evidence.aboveCall, aboveFileLine: line.evidence.aboveFile };

const NOT_SIGNED = "not signed, so it always asks about this answer";

/** A Flag is signed one side at a time, and a Sort or a Rate by one line. */
function signedOf(rule: Rule, lines: readonly SignedLine[]) {
  const side = (answer: "yes" | "no") => lineOf(lines.find((l) => l.answer === answer) ?? null);
  if (rule.form !== "flag") return { signedLine: lineOf(lines[0] ?? null) };
  return { signedLines: lines.length === 0 ? null : { yes: side("yes") ?? NOT_SIGNED, no: side("no") ?? NOT_SIGNED } };
}

const ruleOf = (rule: Rule, lines: readonly SignedLine[], inBrief: boolean) => ({
  id: rule.id,
  type: TYPE[formOf(rule)],
  runs: inBrief ? "in the Brief, on new GitHub issues" : "only when asked",
  question: rule.question,
  // In the rule's own order, which is a Rate's scale, lowest first.
  options: rule.options.map((o) => ({ id: o.id, sentence: o.sentence })),
  wayOut: rule.wayOut,
  onlyEverAsks: rule.askOnly,
  withNoSignedLine: rule.floor === "ask" ? "asks about every case" : "adds nothing",
  ...signedOf(rule, lines),
});

/** Every rule as it is now in the repo the rules are in. */
export function rulesNow({ owner, rules }: Ruleset) {
  return { owner, rules: rules.slice(0, MOST_RULES).map(({ rule, lines, inBrief, state, off, changedSinceAccepted }) => ({ ...ruleOf(rule, lines, inBrief), state, off, changedSinceAccepted })) };
}

/** The rules that run, in the Brief or only when asked, as this Lines was deployed with them, for one who may not read that repo. */
export function rulesAsBuilt(rules: readonly Rule[], lines: readonly SignedLine[], owner: string | null, inBrief: readonly string[]) {
  return { owner, note: "These are the rules that run, as of the last deploy. Drafts, and rules that are off, are not here.", rules: rules.slice(0, MOST_RULES).map((rule) => ruleOf(rule, lines.filter((l) => l.rule === rule.id), inBrief.includes(rule.id))) };
}

interface RacedLines {
  readonly line: { readonly call: number; readonly file: number | null } | null;
  readonly why: string | null;
}
interface RacedModel extends RacedLines {
  readonly id: string;
  readonly asked: number;
  readonly failed: number;
  readonly right: number;
  readonly rightRate: number | null;
  readonly sides?: Readonly<Record<"yes" | "no", RacedLines & { readonly cases: number; readonly right: number; readonly rightRate: number | null }>>;
  readonly letPast?: number | null;
  readonly misses?: unknown;
}

const proposed = ({ line, why }: RacedLines) => ({ proposedLines: line && { callLine: line.call, fileLine: line.file }, noLinesBecause: why });

function raceOf({ rule, started_at, ended_at, why, run }: Record<string, unknown>) {
  const { estimateUsd, spentUsd, stopped, models } = (run ?? {}) as { estimateUsd?: number; spentUsd?: number; stopped?: string | null; models?: RacedModel[] };
  return {
    rule,
    startedAt: started_at,
    endedAt: ended_at,
    why: why ?? stopped ?? null,
    estimateUsd,
    spentUsd,
    models: models?.map(({ id, asked, failed, right, rightRate, sides, letPast, misses, ...lines }) => ({
      id, asked, failed, right, rightRate,
      // A Flag's lines are by side, and a Rate's wrong answers are counted by how far and which way.
      ...(sides === undefined ? proposed(lines) : { sides: Object.fromEntries((["yes", "no"] as const).map((side) => [side, { cases: sides[side].cases, right: sides[side].right, rightRate: sides[side].rightRate, ...proposed(sides[side]) }])), realYesesASureNoWouldLetPast: letPast ?? null }),
      ...(misses === undefined ? {} : { misses }),
    })),
  };
}

/** Each decision's tickets, its top pick first. */
export function byDecision(tickets: readonly Ticket[]): ReadonlyMap<string, readonly Ticket[]> {
  const all = new Map<string, Ticket[]>();
  for (const t of tickets) all.set(t.decisionId, [...(all.get(t.decisionId) ?? []), t]);
  for (const of of all.values()) of.sort((a, b) => a.rank - b.rank);
  return all;
}

/**
 * What became of a decision. Who tapped is not said: only whether a person did, or Lines did it by itself. A Flag's sure no waits
 * for no one. `label` is the one it put on, which a person's no does not have, so `picked` says the answer.
 */
function became(of: readonly Ticket[]): { is: "waiting for a person" | "a sure no, so no one was asked" | "filed by Lines" | "picked by a person" | "undone"; picked: string | null; label: string | null } {
  const done = of.find((t) => t.state === "applied") ?? of.find((t) => t.state === "undone");
  if (done === undefined) return { is: of.some(isSureNo) ? "a sure no, so no one was asked" : "waiting for a person", picked: null, label: null };
  const what = { picked: done.pick, label: labelFor(done) };
  if (done.state === "undone") return { is: "undone", ...what };
  return { is: done.appliedBy?.startsWith("lines:") ? "filed by Lines" : "picked by a person", ...what };
}

/**
 * How each rule has done so far, and the last Brief. A rule counts once for an issue, by its newest decision there: a Brief that did not post
 * leaves its cards behind, and the next asks the same again. The store lists tickets in the order they were first written.
 */
async function briefsOf(store: Pick<Store, "list" | "briefs">) {
  const [tickets, briefs] = await Promise.all([store.list(), store.briefs()]);
  const decisions = byDecision(tickets);
  const soFar: Record<string, { asked: number; sure: number; likely: number; unsure: number; onItsFloor: number; became: Record<string, number> }> = {};
  const newest = new Map([...decisions.values()].map((of) => [`${of[0]!.rule} ${of[0]!.subject}`, of]));
  for (const of of newest.values()) {
    const top = of[0]!;
    const rule = (soFar[top.rule] ??= { asked: 0, sure: 0, likely: 0, unsure: 0, onItsFloor: 0, became: {} });
    rule.asked += 1;
    rule[top.band] += 1;
    if (top.floor) rule.onItsFloor += 1;
    const { is } = became(of);
    rule.became[is] = (rule.became[is] ?? 0) + 1;
  }
  const last = briefs.at(-1);
  return {
    soFar,
    posted: briefs.length,
    last: last === undefined ? null : {
      at: last.at,
      repo: last.repo,
      issuesLeftForTheNext: last.waiting,
      cards: last.cards.slice(0, MOST_CARDS).map(({ rule, subject, decisionId, labeled }) => {
        const of = decisionId === null ? undefined : decisions.get(decisionId);
        const top = of?.[0];
        const issue = `#${subject.split("#")[1]}`;
        if (of === undefined || top === undefined) return { rule, issue, is: labeled ? "already labeled" : "nothing to ask" };
        return { rule, issue, topPick: top.floor ? null : top.pick, score: top.probability, band: top.band, onItsFloor: top.floor, ...became(of) };
      }),
    },
  };
}

const UNREAD = "Lines could not read this now.";

export async function linesState(from: From): Promise<unknown> {
  const read = async (what: string, get: () => Promise<unknown>) => {
    try {
      return await get();
    } catch (error) {
      console.error(`The chat could not read ${what}: ${error instanceof Error ? error.name : "unknown"}`);
      return UNREAD;
    }
  };
  const [rules, races, briefs] = await Promise.all([
    read("the rules", () => from.rules()),
    read("the races", async () => (await from.races()).map(raceOf)),
    read("the Briefs", async () => briefsOf(await from.store())),
  ]);
  return { now: new Date().toISOString(), rules, lastRaces: races, theBrief: briefs };
}
