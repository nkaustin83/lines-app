// What is going on in this Lines, for the chat to answer from: its rules, how each has done, the last races' counts, and the
// last Brief's cards. An issue is named by its number, and none of its words are here: they are a stranger's.
import type { Store, Ticket } from "@eve-lines/lane";
import type { Ruleset } from "@eve-lines/rules";
import type { Rule, SignedLine } from "@eve-lines/shapes";

export interface From {
  /** The rules, by rulesNow or rulesAsBuilt. */
  rules(): Promise<unknown>;
  /** The last races, newest first, as lines_races keeps them. */
  races(): Promise<readonly Record<string, unknown>[]>;
  store(): Promise<Pick<Store, "list" | "briefs">>;
}

const MOST_RULES = 40;
const MOST_CARDS = 30;

const ruleOf = (rule: Rule, line: SignedLine | null) => ({
  id: rule.id,
  question: rule.question,
  options: Object.fromEntries(rule.options.map((o) => [o.id, o.sentence])),
  wayOut: rule.wayOut,
  onlyEverAsks: rule.askOnly,
  withNoSignedLine: rule.floor === "ask" ? "asks about every case" : "adds nothing",
  signedLine: line && { model: line.model, callLine: line.call, fileLine: line.file, signedAt: line.signedAt, measuredOnCases: line.evidence.cases, rightRate: line.evidence.rightRate, aboveCallLine: line.evidence.aboveCall, aboveFileLine: line.evidence.aboveFile },
});

/** Every rule as it is now in the repo the rules are in. */
export function rulesNow({ owner, rules }: Ruleset) {
  return { owner, rules: rules.slice(0, MOST_RULES).map(({ rule, line, state, off, changedSinceAccepted }) => ({ ...ruleOf(rule, line), state, off, changedSinceAccepted })) };
}

/** The rules the Brief runs, as this Lines was deployed with them, for one who may not read that repo. */
export function rulesAsBuilt(rules: readonly Rule[], lines: readonly SignedLine[], owner: string | null) {
  return { owner, note: "These are the rules that run, as of the last deploy. Drafts, and rules that are off, are not here.", rules: rules.slice(0, MOST_RULES).map((rule) => ruleOf(rule, lines.find((l) => l.rule === rule.id) ?? null)) };
}

function raceOf({ rule, started_at, ended_at, why, run }: Record<string, unknown>) {
  const { estimateUsd, spentUsd, stopped, models } = (run ?? {}) as { estimateUsd?: number; spentUsd?: number; stopped?: string | null; models?: { id: string; asked: number; failed: number; right: number; rightRate: number | null; line: { call: number; file: number | null } | null; why: string | null }[] };
  return {
    rule,
    startedAt: started_at,
    endedAt: ended_at,
    why: why ?? stopped ?? null,
    estimateUsd,
    spentUsd,
    models: models?.map(({ id, asked, failed, right, rightRate, line, why }) => ({ id, asked, failed, right, rightRate, proposedLines: line && { callLine: line.call, fileLine: line.file }, noLinesBecause: why })),
  };
}

/** Each decision's tickets, its top pick first. */
export function byDecision(tickets: readonly Ticket[]): ReadonlyMap<string, readonly Ticket[]> {
  const all = new Map<string, Ticket[]>();
  for (const t of tickets) all.set(t.decisionId, [...(all.get(t.decisionId) ?? []), t]);
  for (const of of all.values()) of.sort((a, b) => a.rank - b.rank);
  return all;
}

/** What became of a decision. Who tapped is not said: only whether a person did, or Lines did it by itself. */
function became(of: readonly Ticket[]): { is: "waiting for a person" | "filed by Lines" | "picked by a person" | "undone"; label: string | null } {
  const done = of.find((t) => t.state === "applied") ?? of.find((t) => t.state === "undone");
  if (done === undefined) return { is: "waiting for a person", label: null };
  if (done.state === "undone") return { is: "undone", label: done.pick };
  return { is: done.appliedBy?.startsWith("lines:") ? "filed by Lines" : "picked by a person", label: done.pick };
}

/** How each rule has done so far, and the last Brief. */
async function briefsOf(store: Pick<Store, "list" | "briefs">) {
  const [tickets, briefs] = await Promise.all([store.list(), store.briefs()]);
  const decisions = byDecision(tickets);
  const soFar: Record<string, { asked: number; sure: number; likely: number; unsure: number; onItsFloor: number; became: Record<string, number> }> = {};
  for (const of of decisions.values()) {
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
