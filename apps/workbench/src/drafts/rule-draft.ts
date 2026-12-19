// The rule's draft shape: its parser, and what it opens with by hand. The parser is rule.json's frozen shape, packages/shapes, as the base's 0.4.0 note asks. It never throws:
// a draft that does not fit is its first problem, in plain words.
import { parseRule, type Rule, RuleSchema } from "@eve-lines/shapes";

import { blankOptions, type Form, OPTION_WORDS } from "../ruleset/types.ts";

/** The mount's words for the shape. The surface and the kit's draft check both read it here. */
export const RULE_WHAT = "rule";

/** What a person starts with when they write a rule by hand, with every model off. A Sort never says its type. */
export const emptyRule = (drafter: string, form: Form = "sort"): Rule => ({
  kind: "lines-rule",
  version: 1,
  id: "",
  ...(form === "sort" ? {} : { form }),
  question: "",
  options: blankOptions(form),
  wayOut: null,
  floor: "ask",
  undo: true,
  outsideEffect: false,
  askOnly: [],
  draftedBy: drafter,
  acceptedBy: null,
  acceptedAt: null,
});

const FIELD: Record<string, string> = {
  kind: "its kind",
  version: "its version",
  id: "the rule's name",
  form: "its type",
  question: "the question",
  wayOut: "the way out",
  floor: "the floor",
  askOnly: "the options that only ask",
  draftedBy: "who drafted it",
  acceptedBy: "who accepted it",
  acceptedAt: "when it was accepted",
};

function fieldOf(path: readonly PropertyKey[], form: Form): string {
  const [head, n, leaf] = path;
  if (head === "options" && typeof n === "number") return form === "flag" ? `what ${n === 0 ? "yes" : "no"} means` : `${OPTION_WORDS[form].one} ${n + 1}'s ${leaf === "id" ? "name" : "sentence"}`;
  if (head === "options") return `the ${OPTION_WORDS[form].many}`;
  if (head === "question" && form === "flag") return "the statement";
  return FIELD[String(head)] ?? String(head);
}

/** The shape's parser. Its answer is the rule, or the first problem in plain words, like "it needs at least two options". */
export function parseRuleDraft(fields: unknown): { value: Rule } | { problem: string } {
  const got = RuleSchema.safeParse(fields);
  // A Sort comes back without its type, as it is always written.
  if (got.success) return { value: parseRule(fields) };
  const said = fields !== null && typeof fields === "object" ? (fields as { form?: unknown }).form : undefined;
  const form: Form = said === "flag" || said === "rate" ? said : "sort";
  const first = got.error.issues[0];
  if (!first) return { problem: "it could not be read" };
  if (first.code === "unrecognized_keys") return { problem: "it has a field rule.json does not have" };
  if (first.path.length === 0) return { problem: "it is not a rule" };
  if (first.path.length === 1 && first.path[0] === "options" && first.code === "too_small") return { problem: "it needs at least two options" };
  if (first.code === "invalid_type") return { problem: `${fieldOf(first.path, form)} is missing` };
  if (first.code === "custom") return { problem: first.message.replace(/\.$/, "").replace(/^./, (c) => c.toLowerCase()) };
  const field = fieldOf(first.path, form);
  if (first.code === "invalid_value") return { problem: `${field} must be ${first.values.map(String).join(" or ")}` };
  if (first.code === "too_small") return { problem: `${field} is empty` };
  // A pattern's own words, from rule.json's shape: "lowercase words joined by dashes", "one line, with no space at either end".
  if (first.code === "invalid_format") return { problem: `${field} must be ${first.message}` };
  return { problem: `${field} is not right` };
}
