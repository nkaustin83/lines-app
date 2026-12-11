// What a person should know about a rule before they convert it, from what code can tell for sure, in Lines' own words.
// Nate, Dec 10, of what this lane told Nate about stale-issues after it was converted: "Your insight into the rule is the exact
// insight Eve needs to give a user when they are creating rules in the dock." It advises. It never blocks Convert.
//
// Code can tell what the rule will do, from its labels and its floor, and what it lacks. It can also see words that often
// mean a date or a field decides, so no model is needed: planning's word, Dec 9, "A rule a date or a field decides, like
// stale, needs no model and no race: code decides it." Whether the rule is a good idea takes judgment: wb-eve-insight asks.
import type { Rule } from "@eve-lines/shapes";

import { type Labels, slugWords } from "./ruleset.ts";

export type Insight = {
  id: "date" | "field" | "not-new" | "runs" | "quiet" | "unread" | "cases";
  /** True when it says to think again about the rule. The rest say what it will do. */
  rethink: boolean;
  says: string;
};

/** The one place that reads rules today: the Brief, on vercel/eve's new issues, by Nate's answer on what-runs. */
const READ = { project: "eve", workflow: "new-issues" };

const DATE = /\b(stale|outdated|overdue|expired|inactive|inactivity|aging|older|oldest|(?:last|past) (?:day|week|month|year)s?|(?:no|last) (?:recent )?(?:activity|update|reply|comment)s?|\d+ (?:day|week|month|year)s?|(?:a|an|one|two|three|six) (?:day|week|month|year)s?)\b/i;
const FIELD = /\b(unassigned|assignee|assigned to|milestone|how many|number of)\b/i;
const NOT_NEW = /\b(stale|outdated|overdue|inactive|no longer|still (?:needs?|active|relevant|open)|current status|reopened|already (?:fixed|resolved|closed))\b/i;

const wordIn = (text: string, at: RegExp) => at.exec(text)?.[0] ?? null;

export function insightsOf(rule: Rule, labels: Labels): Insight[] {
  const out: Insight[] = [];
  // A rule's id and its options' ids are words too, joined by dashes.
  const text = [rule.id, rule.question, ...rule.options.flatMap((o) => [o.id, o.sentence])].map((s) => s.replaceAll("-", " ")).join(". ");
  const date = wordIn(text, DATE);
  const field = wordIn(text, FIELD);
  if (date) out.push({ id: "date", rethink: true, says: `It says "${date}", so a date may decide it. Code can read a date, with no model to race and no line to sign.` });
  else if (field) out.push({ id: "field", rethink: true, says: `It says "${field}", so a field on the case may decide it. Code can read a field, with no model to race and no line to sign.` });
  const here = labels.project === READ.project && labels.workflow === READ.workflow;
  const old = labels.workflow === READ.workflow ? wordIn(text, NOT_NEW) : null;
  if (old) out.push({ id: "not-new", rethink: true, says: `It says "${old}", but it will be asked about new issues. Most of those would get the same answer.` });
  if (here && rule.floor === "ask") out.push({ id: "runs", rethink: false, says: "Once you convert it, the Brief asks you about it on every new eve issue, until you sign its lines." });
  else if (here) out.push({ id: "quiet", rethink: false, says: "Once you convert it, it adds nothing to the Brief until you sign its lines." });
  else if (labels.project && labels.workflow) out.push({ id: "unread", rethink: false, says: `Nothing reads ${slugWords(labels.project)}, ${slugWords(labels.workflow)} yet, so converting it changes nothing today.` });
  out.push({ id: "cases", rethink: false, says: "It has no labeled cases yet, so it cannot be raced, and its lines cannot be signed." });
  return out;
}
