// Written by every yes, and by `lines brief`, from rules/. Do not edit it. A test fails when it is stale.
// The rules the Brief runs: accepted, on, and labeled with its project and workflow, eve and new-issues.
import rule_type from "../../../../rules/type/rule.json" with { type: "json" };
import rule_priority from "../../../../rules/priority/rule.json" with { type: "json" };
import rule_area from "../../../../rules/area/rule.json" with { type: "json" };
import rule_has_proof from "../../../../rules/has-proof/rule.json" with { type: "json" };

export const briefRuleFiles: readonly unknown[] = [rule_type, rule_priority, rule_area, rule_has_proof];

// What each rule does in the app, from its labels.json: label, route, flag, or one the owner adds. A rule that is not a
// label never goes on an issue as one.
export const briefRuleTypes: Readonly<Record<string, string>> = { "type": "label", "priority": "label", "area": "label", "has-proof": "flag" };

// When the owner last reopened each rule's file line, from rules/yeses.json: what shutFileLines takes as reopened.
export const briefReopened: Readonly<Record<string, string>> = {};

// The owner, from config/owner.json. Only a line they signed opens.
export const rulesOwner: string | null = null;
// Every form config/owner.json gives the owner, a GitHub handle, a Lines account, or both. A line they signed in any of
// them opens: planning's call, Dec 17.
export const rulesOwners: readonly string[] = [];

// The owner's signed lines for these rules, each copied from its rule's lines.json.
export const briefLines = { version: 1, lines: [] } as const;
