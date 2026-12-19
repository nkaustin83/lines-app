// Another rule's race, as cases for this one: Nate's order of Dec 18, Phase H, item 17, "Each report sets the new type beside
// the Sort on the same cases", and the orchestrator's calls on it. The right answers are the ones that race recorded. An
// issue's words are read fresh, so some may have been edited since. So the cases are exactly that race's: none it held back.
import type { CaseLabels, Rule } from "@eve-lines/shapes";

import type { Case, CaseFile } from "./cases.ts";
import type { RaceRun } from "./shape.ts";

/** Another rule's race, kept so this race says how the two did on the same cases. */
export interface SameAs {
  readonly race: RaceRun;
  /** That rule's options as this one's, from this rule's cases.json: bug is yes. */
  readonly fold: Readonly<Record<string, string>>;
  /** Its cases that are not in this race: the issue is gone, moved, or could not be read. */
  readonly left: number;
}

const foldTo = (rule: Pick<Rule, "options">, labels: CaseLabels | null): ((option: string) => string | null) => {
  const options = rule.options.map((o) => o.id);
  return (option) => (options.includes(option) ? option : labels !== null && Object.hasOwn(labels.fold, option) && options.includes(labels.fold[option] as string) ? (labels.fold[option] as string) : null);
};

/** The cases a race was asked, each with what a person said is right, as this rule says it. One this rule has no answer for is left out. */
export function raceCases(race: RaceRun, rule: Pick<Rule, "options">, labels: CaseLabels | null = null): { readonly id: string; readonly truth: string }[] {
  const to = foldTo(rule, labels);
  const truths = new Map(race.rows.map((r) => [r.case, r.truth]));
  return [...truths].flatMap(([id, said]) => {
    const truth = to(said);
    return truth === null ? [] : [{ id, truth }];
  });
}

/** Reads many issues' words at once, by owner/repo#12. One that is gone or cannot be read is not in what comes back. */
export type ReadIssues = (subjects: readonly string[]) => Promise<{ readonly from: CaseFile["from"]; readonly words: ReadonlyMap<string, Case["state"]> }>;

/**
 * Another rule's race, as cases to race this rule on, with the words read fresh: what planRace takes, and `sameAs` for it.
 * Or why not, in plain words.
 */
export async function casesOfRace({ race, rule, labels = null, read }: { readonly race: RaceRun; readonly rule: Pick<Rule, "id" | "options">; readonly labels?: CaseLabels | null; readonly read: ReadIssues }): Promise<{ readonly cases: Case[]; readonly from: CaseFile["from"]; readonly sameAs: SameAs } | { readonly why: string }> {
  const asked = raceCases(race, rule, labels);
  if (asked.length === 0) return { why: `None of ${race.rule}'s answers is one of ${rule.id}'s. Say which is which in rules/${rule.id}/cases.json.` };
  const { from, words } = await read(asked.map((c) => c.id));
  const cases = asked.flatMap((c): Case[] => {
    const state = words.get(c.id);
    return state === undefined ? [] : [{ id: c.id, state, truth: c.truth }];
  });
  if (cases.length === 0) return { why: `None of the ${asked.length} issues of that race of ${race.rule} could be read.` };
  // A race that was private stays private, whatever the repo is now.
  return { cases, from: race.from === "public" ? from : race.from, sameAs: { race, fold: labels?.fold ?? {}, left: asked.length - cases.length } };
}

/** How this race and that one did on the cases both answered, for each model in both. Right is by this rule's own answers for both. */
export function besideOf(rows: RaceRun["rows"], models: readonly string[], rule: Pick<Rule, "options">, { race, fold, left }: SameAs): NonNullable<RaceRun["sameAs"]> {
  const to = foldTo(rule, { kind: "lines-case-labels", version: 1, fold: { ...fold } });
  const answered = (r: RaceRun["rows"][number]) => r.error === null && r.pick !== null;
  return {
    rule: race.rule,
    ranAt: race.ranAt,
    left,
    models: models.flatMap((id) => {
      const was = new Map(race.rows.filter((r) => r.model === id && answered(r)).map((r) => [r.case, to(r.pick as string)]));
      const both = rows.filter((r) => r.model === id && answered(r) && was.has(r.case));
      return both.length === 0 ? [] : [{ id, cases: both.length, right: both.filter((r) => r.pick === r.truth).length, wasRight: both.filter((r) => was.get(r.case) === r.truth).length }];
    }),
  };
}
