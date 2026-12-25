// What a person should know about a rule before they convert it, from what code can tell for sure, in Lines' own words.
// Nate, Dec 10, of what this lane told Nate about stale-issues after it was converted: "Your insight into the rule is the exact
// insight Eve needs to give a user when they are creating rules in the dock." It advises. It never blocks Convert.
//
// Code can tell what the rule will do, from its labels and its floor, and what it lacks. It can also see words that often
// mean a date or a field decides, so no model is needed: planning's word, Dec 9, "A rule a date or a field decides, like
// stale, needs no model and no race: code decides it." Whether the rule is a good idea takes judgment: wb-eve-insight asks.
import { convertedElsewhere } from "./elsewhere.ts";
import type { Rule } from "@eve-lines/shapes";

import { type BriefAt, type Labels, whereOf } from "./ruleset.ts";

export type Insight = {
  id: "date" | "field" | "not-new" | "runs" | "quiet" | "asked" | "elsewhere" | "cases";
  /** True when it says to think again about the rule. The rest say what it will do. */
  rethink: boolean;
  says: string;
};

const DATE = /\b(stale|outdated|overdue|expired|inactive|inactivity|aging|older|oldest|(?:last|past) (?:day|week|month|year)s?|(?:no|last) (?:recent )?(?:activity|update|reply|comment)s?|\d+ (?:day|week|month|year)s?|(?:a|an|one|two|three|six) (?:day|week|month|year)s?)\b/i;
const FIELD = /\b(unassigned|assignee|assigned to|milestone|how many|number of)\b/i;
const NOT_NEW = /\b(stale|outdated|overdue|inactive|no longer|still (?:needs?|active|relevant|open)|current status|reopened|already (?:fixed|resolved|closed))\b/i;

const wordIn = (text: string, at: RegExp) => at.exec(text)?.[0] ?? null;

/**
 * `brief` is the project and workflow the Brief runs: rules/brief.json. `mine`: the owner reads it, who alone converts and signs. `elsewhere`: the
 * rules are in a repo this Lines does not run.
 */
export function insightsOf(rule: Rule, labels: Labels, brief: BriefAt, mine: boolean, elsewhere = false): Insight[] {
  const out: Insight[] = [];
  // A rule's id and its options' ids are words too, joined by dashes.
  const text = [rule.id, rule.question, ...rule.options.flatMap((o) => [o.id, o.sentence])].map((s) => s.replaceAll("-", " ")).join(". ");
  const date = wordIn(text, DATE);
  const field = wordIn(text, FIELD);
  if (date) out.push({ id: "date", rethink: true, says: `It says "${date}", so a date may decide it. Code can read a date, with no model to race and no line to sign.` });
  else if (field) out.push({ id: "field", rethink: true, says: `It says "${field}", so a field on the case may decide it. Code can read a field, with no model to race and no line to sign.` });
  const where = whereOf(labels, brief);
  const old = where === "brief" ? wordIn(text, NOT_NEW) : null;
  if (old) out.push({ id: "not-new", rethink: true, says: `It says "${old}", but it will be asked about new issues. Most of those would get the same answer.` });
  if (elsewhere && where) out.push({ id: "elsewhere", rethink: true, says: convertedElsewhere(mine) });
  else if (where === "brief" && rule.floor === "ask") out.push({ id: "runs", rethink: false, says: mine ? "Once you convert it, the Brief asks you about it on every new GitHub issue, until you sign its lines." : "Once the owner converts it, the Brief asks them about it on every new GitHub issue, until they sign its lines." });
  else if (where === "brief") out.push({ id: "quiet", rethink: false, says: mine ? "Once you convert it, it adds nothing to the Brief until you sign its lines." : "Once the owner converts it, it adds nothing to the Brief until they sign its lines." });
  else if (where === "asked") out.push({ id: "asked", rethink: false, says: mine ? "Once you convert it and sign its lines, your coding agent can ask it. Until then nothing runs it, and it asks you nothing." : "Once the owner converts it and signs its lines, your coding agent can ask it. Until then nothing runs it, and it asks the owner nothing." });
  out.push({ id: "cases", rethink: false, says: "Its lines are signed after a race, which measures models on cases a person labeled." });
  return out;
}
