// What the workbench asks eve for, and what it takes from the answer. No import here runs, so plain Node tests it.
//
// eve drafts only what CLAUDE.md lets a model draft: the rule's question, its options and each option's sentence, and its
// way out, with the rule's id to name it and its type, Sort, Flag or Rate, which says what its options are. Lines fills in every other field of rule.json itself, as a draft: the floor,
// undo, outside effect, the options that only ask, and who drafted it. So nothing eve sends can say a rule was accepted.
// A drafted way out is held for a person: Lines puts it in askOnly, as area does with another-area, by planning's word,
// Dec 9. eve never chooses askOnly: what it sends there is dropped.
// The mount then parses the whole draft with rule.json's frozen shape, parseRuleDraft, before any surface sees it.

/** Who drafted it, as rule.json's draftedBy says it. */
export const EVE_DRAFTED_BY = "eve, a model, in the workbench";

/** The answer eve must give, as a JSON Schema: one draft, or null when the ask is not for a rule, and its advice on it. */
export const RULE_DRAFT_OUTPUT = {
  type: "object",
  additionalProperties: false,
  required: ["draft", "advice"],
  properties: {
    advice: { type: "array", items: { type: "string" } },
    draft: {
      anyOf: [
        { type: "null" },
        {
          type: "object",
          additionalProperties: false,
          required: ["id", "form", "question", "options", "wayOut"],
          properties: {
            id: { type: "string" },
            form: { type: "string", enum: ["sort", "flag", "rate"] },
            question: { type: "string" },
            options: {
              type: "array",
              items: {
                type: "object",
                additionalProperties: false,
                required: ["id", "sentence"],
                properties: { id: { type: "string" }, sentence: { type: "string" } },
              },
            },
            wayOut: { anyOf: [{ type: "string" }, { type: "null" }] },
          },
        },
      ],
    },
  },
} as const;

const record = (v: unknown): Record<string, unknown> | null => (v !== null && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : null);

/**
 * The rule's fields from eve's answer, for the mount to parse, or null when eve drafted nothing. Only the drafted fields
 * are taken. Anything else eve sends is dropped, and Lines sets the rest.
 */
export function ruleFromAgent(answer: unknown): Record<string, unknown> | null {
  const d = record(record(answer)?.["draft"]);
  if (!d) return null;
  const options = Array.isArray(d["options"]) ? d["options"].map((o) => ({ id: record(o)?.["id"], sentence: record(o)?.["sentence"] })) : d["options"];
  // A Sort never says its type, as its file never does. A Flag and a Rate have no way out, so one sent there is dropped.
  const form = d["form"] === "flag" || d["form"] === "rate" ? d["form"] : null;
  const wayOut = form === null ? (d["wayOut"] ?? null) : null;
  return {
    kind: "lines-rule",
    version: 1,
    id: d["id"],
    ...(form === null ? {} : { form }),
    question: d["question"],
    options,
    wayOut,
    floor: "ask",
    undo: true,
    outsideEffect: false,
    askOnly: typeof wayOut === "string" ? [wayOut] : [],
    draftedBy: EVE_DRAFTED_BY,
    acceptedBy: null,
    acceptedAt: null,
  };
}

/**
 * What eve says of its draft: advice to the person writing the rule, in eve's own words. Nate's yes on wb-eve-insight, Dec 10:
 * "Yes, in its own words, marked as eve's, in the dock and beside the draft." It is never kept in the rule, never runs, and
 * never blocks Convert. At most three, each one short line. Anything else eve sends there is dropped.
 */
export function adviceFromAgent(answer: unknown): string[] {
  const said = record(answer)?.["advice"];
  if (!Array.isArray(said)) return [];
  const lines = said.flatMap((s) => (typeof s === "string" ? [s.replace(/\s*\u2014\s*/g, ", ").replace(/\s+/g, " ").trim()] : []));
  return [...new Set(lines.filter((s) => s && s.length <= 240))].slice(0, 3);
}
