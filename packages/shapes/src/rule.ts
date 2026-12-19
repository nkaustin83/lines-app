// rule.json: one rule, the first file in a rule's folder. Frozen Dec 8, 2026, at the start of the engine's step 4.
//
// A frozen shape changes only by the engine lane, in one commit, with one line in that commit that says what
// changed and which lane follows. The test holds it: frozen/rule.schema.json must equal this schema, so a change
// here fails until `pnpm --filter @eve-lines/shapes freeze` writes the new frozen file in the same commit.
//
// Changed Dec 18, 2026, by Nate's order of that day, Phase H: the optional `form`, flag or rate. A file without it is a
// Sort and reads as it did. The runs and workbench lanes follow.
//
// rule.json is an export file, so it says rule, never job. Inside the lane the same thing is a Job, and
// jobFromRule in packages/lane is the one place a rule becomes one.
import { z } from "zod";

import { signer } from "./signer.ts";

/** Lowercase words joined by dashes: a rule's id, and each option's. */
const slug = z.string().regex(/^[a-z0-9]+(-[a-z0-9]+)*$/, "lowercase words joined by dashes");

/** Words a person reads: one line, with no space at either end. */
const words = z.string().min(1).regex(/^\S(.*\S)?$/, "one line, with no space at either end");


/**
 * A rule's type, as a person reads it. sort: pick one of the options. flag: a statement, yes or no. rate: a level on a
 * scale, its options lowest first. The field is `form`, so it is never taken for labels.json's type, which is what a rule does.
 */
export const FORMS = ["sort", "flag", "rate"] as const;
export type Form = (typeof FORMS)[number];

/** A Rate has this many levels, no fewer and no more. */
export const LEVELS = { fewest: 3, most: 7 } as const;

/** One option: its id, and the one sentence a card shows for it. */
export const OptionSchema = z
  .object({
    id: slug,
    /** The sentence a card shows. Written by a person, or drafted by a model and accepted by a person. */
    sentence: words,
  })
  .strict();

export const RuleSchema = z
  .object({
    kind: z.literal("lines-rule"),
    version: z.literal(1),
    /** The rule's id. Its folder has the same name. */
    id: slug,
    /** What type of rule it is. Absent means a Sort, and a Sort is always written without it: parseRule takes "sort" out. */
    form: z.enum(FORMS).optional(),
    /** What the decision model is asked: a Sort's or a Rate's question, or a Flag's statement. Fixed text, never generated at run time. */
    question: words,
    /** The options, in the rule's own order. An "ask" floor shows them in this order. A Flag's are yes and no. A Rate's are its levels, lowest first. */
    options: z.array(OptionSchema).min(2),
    /** The option that lets the model say none of the others fits, or null when the rule has none. */
    wayOut: slug.nullable(),
    /** Law 3: what the rule does with no signed line, or with the model off. "ask": every option, in order. "skip": nothing. */
    floor: z.enum(["ask", "skip"]),
    /** True when the action can be taken back. Only then can a rule file. */
    undo: z.boolean(),
    /** True when the action reaches outside the app, like a comment or a close. Such a rule always asks. */
    outsideEffect: z.boolean(),
    /** Options that never file, at any score. */
    askOnly: z.array(slug),
    /** Who drafted the rule: a person, or a model at build time. */
    draftedBy: words,
    /** Who accepted it, or null while it is a draft. A draft never runs. */
    acceptedBy: signer.nullable(),
    /** When it was accepted, with its offset, or null while it is a draft. */
    acceptedAt: z.iso.datetime({ offset: true }).nullable(),
    /** Present, and true, only on a made-up example. A made-up rule never runs. */
    madeUp: z.literal(true).optional(),
  })
  .strict()
  .superRefine((rule, ctx) => {
    const ids = rule.options.map((o) => o.id);
    const seen = new Set<string>();
    for (const id of ids) {
      if (seen.has(id)) ctx.addIssue({ code: "custom", path: ["options"], message: `Two options share the id ${id}.` });
      seen.add(id);
    }
    if (rule.wayOut !== null && !seen.has(rule.wayOut)) {
      ctx.addIssue({ code: "custom", path: ["wayOut"], message: `The way out, ${rule.wayOut}, is not one of the options.` });
    }
    if (rule.form === "flag" && ids.join() !== "yes,no") {
      ctx.addIssue({ code: "custom", path: ["options"], message: "A Flag's options are exactly yes and no, in that order." });
    }
    if (rule.form === "rate" && (ids.length < LEVELS.fewest || ids.length > LEVELS.most)) {
      ctx.addIssue({ code: "custom", path: ["options"], message: `A Rate has ${LEVELS.fewest} to ${LEVELS.most} levels, and this one has ${ids.length}.` });
    }
    if ((rule.form === "flag" || rule.form === "rate") && rule.wayOut !== null) {
      ctx.addIssue({ code: "custom", path: ["wayOut"], message: `A ${rule.form === "flag" ? "Flag" : "Rate"} has no way out.` });
    }
    for (const id of rule.askOnly) {
      if (!seen.has(id)) ctx.addIssue({ code: "custom", path: ["askOnly"], message: `${id} only asks, but it is not one of the options.` });
    }
    if (new Set(rule.askOnly).size !== rule.askOnly.length) {
      ctx.addIssue({ code: "custom", path: ["askOnly"], message: "An option is listed twice as one that only asks." });
    }
    if ((rule.acceptedBy === null) !== (rule.acceptedAt === null)) {
      ctx.addIssue({ code: "custom", path: ["acceptedAt"], message: "Who accepted the rule and when go together: both, or neither for a draft." });
    }
  });

export type Rule = z.infer<typeof RuleSchema>;
export type RuleOption = z.infer<typeof OptionSchema>;

/**
 * Parses a rule.json. Throws, naming what is wrong, when it breaks the shape. A Sort comes back without its `form`, so
 * whatever writes a rule it read writes a Sort the way it always was, and the mount already on npm still reads it.
 */
export function parseRule(input: unknown): Rule {
  const { form, ...rule } = RuleSchema.parse(input);
  if (form === undefined || form === "sort") return rule;
  const { kind, version, id, ...rest } = rule;
  return { kind, version, id, form, ...rest };
}

/** A rule's type. A file that does not say is a Sort. */
export const formOf = (rule: { readonly form?: Form | undefined }): Form => rule.form ?? "sort";

/** The shape as JSON Schema, for lanes and tools that do not read TypeScript. Refinements are checked by parseRule. */
export function ruleJsonSchema(): unknown {
  return z.toJSONSchema(RuleSchema);
}
