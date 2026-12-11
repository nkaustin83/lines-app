// The Brief's rules, as the owner accepted them. Each lives in its own folder at the repo's root, rules/<id>/rule.json,
// the file that travels. jobFromRule, in the lane, is the one place a rule becomes a job. No eve import here,
// so tests can load it.
import { jobFromRule, type Job } from "@eve-lines/lane";

import { briefRuleFiles, briefRuleTypes } from "./brief-rules.generated.ts";
import { madeUpRuleFiles, madeUpRuleTypes } from "./made-up-rules.ts";

/** True in a spike, a proof, and the tests. Each runs made-up rules, never the ones in rules/. */
const spike = process.env.LINES_SPIKE === "1";

/**
 * The rules the Brief runs, read from rules/: every accepted rule that is on, labeled with the Brief's project and
 * workflow. Each runs at its floor until its lines are signed. The list is written by `pnpm lines brief`,
 * and by each yes, and the rules run in its order. A draft never runs: jobFromRule refuses one, and a rule that became a draft after
 * the list was written is left out here too.
 */
export const jobs: readonly Job[] = (spike ? madeUpRuleFiles : briefRuleFiles)
  .filter((rule) => (rule as { acceptedBy: unknown }).acceptedBy !== null)
  .map((rule) => jobFromRule(rule));

/** What each rule does: label, route, flag, or one the owner added. */
export const ruleTypes: Readonly<Record<string, string>> = spike ? madeUpRuleTypes : briefRuleTypes;
