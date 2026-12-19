// Written by every yes, and by `lines brief`, from rules/. Do not edit it. A test fails when it is stale.
// Every rule that is accepted and on. The ask tool answers each one that is signed. The Brief runs those in briefRules.
import rule_type from "../../../../rules/type/rule.json" with { type: "json" };
import rule_priority from "../../../../rules/priority/rule.json" with { type: "json" };
import rule_area from "../../../../rules/area/rule.json" with { type: "json" };
import rule_has_proof from "../../../../rules/has-proof/rule.json" with { type: "json" };
import rule_is_bug from "../../../../rules/is-bug/rule.json" with { type: "json" };
import rule_urgency from "../../../../rules/urgency/rule.json" with { type: "json" };

export const ruleFiles: readonly unknown[] = [rule_type, rule_priority, rule_area, rule_has_proof, rule_is_bug, rule_urgency];

// The ones the Brief runs on each new issue, in the order its cards open in: labeled eve and new-issues, and not kept for when asked.
export const briefRules: readonly string[] = ["type","priority","area","has-proof"];
export const briefRuleFiles: readonly unknown[] = ruleFiles.filter((rule) => briefRules.includes((rule as { id: string }).id));

// What each rule does in the app, from its labels.json: label, route, mark, or one the owner adds. A rule that is not a
// label never goes on an issue as one. Its type, a Sort, a Flag, or a Rate, is in its own file.
export const briefRuleTypes: Readonly<Record<string, string>> = { "type": "label", "priority": "label", "area": "label", "has-proof": "mark", "is-bug": "label", "urgency": "label" };

// When the owner last reopened each rule's file line, from rules/yeses.json: what shutFileLines takes as reopened.
export const briefReopened: Readonly<Record<string, string>> = {};

// The owner, from config/owner.json. Only a line they signed opens.
export const rulesOwner: string | null = null;
// Every form config/owner.json gives the owner, a GitHub handle, a Lines account, or both. A line they signed in any of
// them opens: planning's call, Dec 17.
export const rulesOwners: readonly string[] = [];

// The owner's signed lines for these rules, each copied from its rule's lines.json. A Flag has one for each signed side.
export const briefLines = { version: 1, lines: [] } as const;
