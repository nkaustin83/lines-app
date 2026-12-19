// The owner's rules, as they accepted them. Each lives in its own folder at the repo's root, rules/<id>/rule.json,
// the file that travels. jobFromRule, in the lane, is the one place a rule becomes a job. No eve import here,
// so tests can load it.
import { jobFromRule, type Job } from "@eve-lines/lane";

import { briefRules, briefRuleTypes, ruleFiles } from "./brief-rules.generated.ts";
import { madeUpBriefRules, madeUpRuleFiles, madeUpRuleTypes } from "./made-up-rules.ts";

/** True in a spike, a proof, and the tests. Each runs made-up rules, never the ones in rules/. */
const spike = process.env.LINES_SPIKE === "1";

/**
 * Every rule that is accepted and on, read from rules/, in the Brief or only when asked. The list is written by
 * `pnpm lines brief`, and by each yes. A draft never runs: jobFromRule refuses one, and a rule that became a draft after the
 * list was written is left out here too. The ask tool reads these, and so does a card of a rule that has left the Brief since.
 */
export const allJobs: readonly Job[] = (spike ? madeUpRuleFiles : ruleFiles)
  .filter((rule) => (rule as { acceptedBy: unknown }).acceptedBy !== null)
  .map((rule) => jobFromRule(rule));

/**
 * The rules the Brief runs on each new issue, in the order its cards open in. Each runs at its floor until its lines are
 * signed. One kept for when asked is never here, so the Brief, decide_issue, and a visitor's try never ask it.
 */
export const jobs: readonly Job[] = (spike ? madeUpBriefRules : briefRules).flatMap((id) => allJobs.filter((job) => job.id === id));

/** What each rule does: label, route, mark, or one the owner added. Its type, a Sort, a Flag, or a Rate, is its job's form. */
export const ruleDoes: Readonly<Record<string, string>> = spike ? madeUpRuleTypes : briefRuleTypes;
