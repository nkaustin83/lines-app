// Which rules the Brief runs, and the file it imports them from. Nate's answer on what-runs, Dec 9: every accepted rule
// labeled with the Brief's own project and workflow, at its floor until its lines are signed. A rule that is off is left
// out, and only the owner's own yes counts. In rules/order.json's order, by his answer on brief-card-order: a rule not in
// it comes after, by what it does, then by id.
//
// The Brief is bundled, and rules/ sits outside it, so its list is written as code. Every yes writes it again when the
// yes changes it, so a yes given anywhere deploys the right rules, and a test fails when it is stale.
import { orderFor } from "@eve-lines/shapes";

import { BRIEF_OF, LISTS, NotItsShape, ORDER, OWNER, YESES, type Files } from "./files.ts";
import { readRuleset, type Ruleset, type RuleState } from "./ruleset.ts";

function inBrief(set: Ruleset): RuleState[] {
  const of = set.briefOf;
  if (of === null) return [];
  // With no owner yet, in a copy no one has set up, the rules are listed as they came, to look at. No line opens.
  const accepted = (r: RuleState) => !r.rule.madeUp && (set.owner === null ? r.rule.acceptedBy !== null : r.state !== "draft");
  const found = set.rules.filter((r) => accepted(r) && !r.off && r.labels?.project === of.project && r.labels.workflow === of.workflow);
  const ordered = set.order ? orderFor(set.order, of.project, of.workflow) : [];
  const types = set.lists?.types ?? [];
  const place = (list: readonly string[], one: string) => (list.includes(one) ? list.indexOf(one) : list.length);
  return found.sort((a, b) => place(ordered, a.id) - place(ordered, b.id) || place(types, a.labels?.type ?? "") - place(types, b.labels?.type ?? "") || a.id.localeCompare(b.id, "en"));
}

/** The rules the Brief runs, in the order each issue's cards open in. */
export async function briefRuleIds(files: Files): Promise<string[]> {
  return inBrief(await readRuleset(files)).map((r) => r.id);
}

const nameOf = (id: string) => id.replaceAll("-", "_");
const object = (pairs: readonly (readonly [string, string])[]) => (pairs.length ? `{ ${pairs.map(([k, v]) => `${JSON.stringify(k)}: ${JSON.stringify(v)}`).join(", ")} }` : "{}");

/** The code the Brief imports. Throws when the record it is made from cannot be read: what is off would run again. */
export async function briefRulesSource(files: Files): Promise<string> {
  const set = await readRuleset(files);
  const unread = set.problems.find((p) => [OWNER, YESES, BRIEF_OF, LISTS, ORDER].includes(p.file));
  if (unread) throw new NotItsShape(unread.file, null);
  const rules = inBrief(set);
  const signed = rules.filter((r) => r.line !== null);
  return [
    "// Written by every yes, and by `lines brief`, from rules/. Do not edit it. A test fails when it is stale.",
    `// The rules the Brief runs: accepted, on, and labeled with its project and workflow, ${set.briefOf ? `${set.briefOf.project} and ${set.briefOf.workflow}` : "which rules/brief.json does not name yet"}.`,
    ...rules.map((r) => `import rule_${nameOf(r.id)} from "../../../../rules/${r.id}/rule.json" with { type: "json" };`),
    "",
    `export const briefRuleFiles: readonly unknown[] = [${rules.map((r) => `rule_${nameOf(r.id)}`).join(", ")}];`,
    "",
    "// What each rule does in the app, from its labels.json: label, route, flag, or one the owner adds. A rule that is not a",
    "// label never goes on an issue as one.",
    `export const briefRuleTypes: Readonly<Record<string, string>> = ${object(rules.map((r) => [r.id, r.labels?.type ?? ""]))};`,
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
    "// The owner's signed lines for these rules, each copied from its rule's lines.json.",
    `export const briefLines = { version: 1, lines: [${signed.length ? `\n${signed.map((r) => `  ${JSON.stringify(r.line)},`).join("\n")}\n` : ""}] } as const;`,
    "",
  ].join("\n");
}
