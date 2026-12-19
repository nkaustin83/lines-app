// Which rules the Brief runs, and the file it imports them from. Nate's answer on what-runs, Dec 9: every accepted rule
// labeled with the Brief's own project and workflow, at its floor until its lines are signed. A rule that is off is left
// out, and only the owner's own yes counts. In rules/order.json's order, by his answer on brief-card-order: a rule not in
// it comes after, by what it does, then by id.
//
// The list holds every accepted rule that is on, and marks which of them the Brief runs, by Nate's order of Dec 18: "The ask
// tool answers every signed rule that is on, in the Brief or not." One list, written by every yes: no second file to keep in
// step. A rule is the Brief's when its labels.json names the Brief's project and workflow and does not say it runs only when
// asked: runsInBrief, in packages/shapes.
//
// The Brief is bundled, and rules/ sits outside it, so its list is written as code. Every yes writes it again when the
// yes changes it, so a yes given anywhere deploys the right rules, and a test fails when it is stale.
import { doesOf, orderFor, typesOf } from "@eve-lines/shapes";

import { BRIEF_OF, LISTS, NotItsShape, ORDER, OWNER, YESES, type Files } from "./files.ts";
import { readRuleset, type Ruleset, type RuleState } from "./ruleset.ts";

/** Every accepted rule that is on: the Brief's first, in the order each issue's cards open in, then the rest by what each does and its id. */
function listed(set: Ruleset): RuleState[] {
  const of = set.briefOf;
  // With no owner yet, in a copy no one has set up, the rules are listed as they came, to look at. No line opens.
  const accepted = (r: RuleState) => !r.rule.madeUp && (set.owner === null ? r.rule.acceptedBy !== null : r.state !== "draft");
  const found = set.rules.filter((r) => accepted(r) && !r.off && r.labels !== null);
  const ordered = set.order && of ? orderFor(set.order, of.project, of.workflow) : [];
  const types = set.lists ? typesOf(set.lists) : [];
  const does = (r: RuleState) => doesOf(r.labels?.type ?? "");
  const place = (list: readonly string[], one: string) => (list.includes(one) ? list.indexOf(one) : list.length);
  return found.sort((a, b) => Number(b.inBrief) - Number(a.inBrief) || (a.inBrief ? place(ordered, a.id) - place(ordered, b.id) : 0) || place(types, does(a)) - place(types, does(b)) || a.id.localeCompare(b.id, "en"));
}

/** The rules the Brief runs, in the order each issue's cards open in. */
export async function briefRuleIds(files: Files): Promise<string[]> {
  return listed(await readRuleset(files)).filter((r) => r.inBrief).map((r) => r.id);
}

/** The accepted rules that are on and run only when asked. */
export async function askedRuleIds(files: Files): Promise<string[]> {
  return listed(await readRuleset(files)).filter((r) => !r.inBrief).map((r) => r.id);
}

const nameOf = (id: string) => id.replaceAll("-", "_");
const object = (pairs: readonly (readonly [string, string])[]) => (pairs.length ? `{ ${pairs.map(([k, v]) => `${JSON.stringify(k)}: ${JSON.stringify(v)}`).join(", ")} }` : "{}");

/** The code the Brief imports. Throws when the record it is made from cannot be read: what is off would run again. */
export async function briefRulesSource(files: Files): Promise<string> {
  const set = await readRuleset(files);
  const unread = set.problems.find((p) => [OWNER, YESES, BRIEF_OF, LISTS, ORDER].includes(p.file));
  if (unread) throw new NotItsShape(unread.file, null);
  const rules = listed(set);
  const signed = rules.flatMap((r) => r.lines);
  return [
    "// Written by every yes, and by `lines brief`, from rules/. Do not edit it. A test fails when it is stale.",
    "// Every rule that is accepted and on. The ask tool answers each one that is signed. The Brief runs those in briefRules.",
    ...rules.map((r) => `import rule_${nameOf(r.id)} from "../../../../rules/${r.id}/rule.json" with { type: "json" };`),
    "",
    `export const ruleFiles: readonly unknown[] = [${rules.map((r) => `rule_${nameOf(r.id)}`).join(", ")}];`,
    "",
    `// The ones the Brief runs on each new issue, in the order its cards open in: labeled ${set.briefOf ? `${set.briefOf.project} and ${set.briefOf.workflow}` : "with what rules/brief.json does not name yet"}, and not kept for when asked.`,
    `export const briefRules: readonly string[] = ${JSON.stringify(rules.filter((r) => r.inBrief).map((r) => r.id))};`,
    "export const briefRuleFiles: readonly unknown[] = ruleFiles.filter((rule) => briefRules.includes((rule as { id: string }).id));",
    "",
    "// What each rule does in the app, from its labels.json: label, route, mark, or one the owner adds. A rule that is not a",
    "// label never goes on an issue as one. Its type, a Sort, a Flag, or a Rate, is in its own file.",
    `export const briefRuleTypes: Readonly<Record<string, string>> = ${object(rules.map((r) => [r.id, doesOf(r.labels?.type ?? "")]))};`,
    "",
    "// When the owner last reopened each rule's file line, from rules/yeses.json: what shutFileLines takes as reopened.",
    `export const briefReopened: Readonly<Record<string, string>> = ${object(rules.filter((r) => r.reopenedAt !== null).map((r) => [r.id, r.reopenedAt as string]))};`,
    "",
    "// The owner, from config/owner.json. Only a line they signed opens.",
    `export const rulesOwner: string | null = ${JSON.stringify(set.owner)};`,
    "// Every form config/owner.json gives the owner, a GitHub handle, a Lines account, or both. A line they signed in any of",
    "// them opens: planning's call, Dec 17.",
    `export const rulesOwners: readonly string[] = ${JSON.stringify(set.ownerSigners)};`,
    "",
    "// The owner's signed lines for these rules, each copied from its rule's lines.json. A Flag has one for each signed side.",
    `export const briefLines = { version: 1, lines: [${signed.length ? `\n${signed.map((line) => `  ${JSON.stringify(line)},`).join("\n")}\n` : ""}] } as const;`,
    "",
  ].join("\n");
}
