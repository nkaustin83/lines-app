// lines.json: the signed lines a lane loads, one line per rule for one model and one version. Frozen Dec 9, 2026, when
// step 6 ended: after Nate's look at the mix-up page, his sentence changes, the race on the new sentences, and the
// held-back 150, once.
//
// A frozen shape changes only by the engine lane, in one commit, with one line in that commit that says what
// changed and which lane follows. The test holds it: frozen/lines.schema.json must equal this schema.
//
// Changed Dec 18, 2026, by Nate's order of that day, Phase H: a line's optional `answer`, the side of a Flag it is for, and
// its evidence's optional `askedAs`, how the model was asked. A line without them reads as it did. The runs and workbench
// lanes follow.
//
// lines.json is an export file, so it says rule, never job. Inside the lane a line's rule is its job, and the lane's
// parseLinesFile is the one place a line from this file becomes one.
import { z } from "zod";

import type { Form } from "./rule.ts";
import { signer } from "./signer.ts";

/** Lowercase words joined by dashes: a rule's id. */
const slug = z.string().regex(/^[a-z0-9]+(-[a-z0-9]+)*$/, "lowercase words joined by dashes");
const modelId = z.string().regex(/^[a-z0-9-]+\/[a-z0-9.-]+$/, "a gateway id such as typesafe-ai/jev-1.14.0");
const share = z.number().min(0).max(1);

/** The calibration cases at or above a line, and how many of them the model got right. */
export const AboveLineSchema = z
  .object({ cases: z.number().int().nonnegative(), right: z.number().int().nonnegative() })
  .strict()
  .refine((a) => a.right <= a.cases, { message: "More right than cases." });

/**
 * How a model is asked a rule. choice: pick one option, as every Sort is. boolean: how likely yes is, a Flag's own way.
 * score: how likely each level is, a Rate's own way. A Flag or a Rate is asked as a choice of a model that does not answer
 * its own way.
 */
export const ASKED_AS = ["choice", "boolean", "score"] as const;
export type AskedAs = (typeof ASKED_AS)[number];

/** The ways each type of rule may be asked, its own way first. A choice is what a model that has not that way is asked. */
export const WAYS: Readonly<Record<Form, readonly AskedAs[]>> = { sort: ["choice"], flag: ["boolean", "choice"], rate: ["score", "choice"] };

/** What a line was measured on. Nate reads it before he signs. For one side of a Flag, only the cases it answered that way. */
export const EvidenceSchema = z
  .object({
    /** The model measured. It must be the line's model. */
    model: modelId,
    /** The fingerprint of the question as the model saw it: its words and every option's sentence. */
    questionFingerprint: z.string().regex(/^sha256:[a-f0-9]{64}$/),
    cases: z.number().int().positive(),
    rightRate: share,
    /** The cases at or above the call line. */
    aboveCall: AboveLineSchema,
    /** The cases at or above the file line, or null for a rule with no file line. */
    aboveFile: AboveLineSchema.nullable(),
    /** The other rules asked in the same call when it was measured. Empty when it was asked alone. */
    askedWith: z
      .array(slug)
      .refine((ids) => new Set(ids).size === ids.length, { message: "A rule is named twice in the way it was asked." }),
    /** How the model was asked. Absent means as a choice. A line opens only for a rule asked the same way. */
    askedAs: z.enum(ASKED_AS).optional(),
    /** Where the report is. */
    report: z.string().min(1),
    measuredAt: z.iso.datetime(),
  })
  .strict();

/** One rule's two lines for one model and one version, with Nate's signature and the evidence he signed. */
export const LineSchema = z
  .object({
    rule: slug,
    /** The side of a Flag this line is for. A Flag has a line for each side the owner signed. A Sort and a Rate have none. */
    answer: z.enum(["yes", "no"]).optional(),
    model: modelId,
    /** At or above: sure, and a rule that can file files. Null where the rule has no file line. */
    file: share.nullable(),
    /** At or above: likely. Below: unsure. */
    call: share,
    zeroDataRetention: z.boolean(),
    /** Who signed the exemption, when zero retention is off. */
    exemptionSignedBy: signer.optional(),
    /** The owner, by GitHub handle or Lines account. Nothing signs for them. */
    signedBy: signer,
    /** The time of the saved answer that signed it. */
    signedAt: z.iso.datetime(),
    evidence: EvidenceSchema,
  })
  .strict()
  .refine((line) => line.file === null || line.file >= line.call, {
    message: "The file line must sit at or above the call line.",
  })
  .refine((line) => line.zeroDataRetention || line.exemptionSignedBy !== undefined, {
    message: "Zero retention is off, so the line needs a signed exemption.",
  })
  .refine((line) => line.evidence.askedAs !== (line.answer === undefined ? "boolean" : "score"), {
    message: "A yes or no is asked of a Flag, whose line says which side it is for, and a scale only of a Rate.",
  })
  .refine((line) => (line.file === null) === (line.evidence.aboveFile === null), {
    message: "A file line needs its cases above the line, and only a file line has them.",
  });

export const LinesFileSchema = z
  .object({
    version: z.literal(1),
    /** Present, and true, only on a made-up example. A lane refuses a lines file marked made-up: every rule keeps its floor. */
    madeUp: z.literal(true).optional(),
    lines: z.array(LineSchema),
  })
  .strict();

export type LinesFile = z.infer<typeof LinesFileSchema>;
export type SignedLine = z.infer<typeof LineSchema>;

/** Parses a lines.json. Throws, naming what is wrong, when it breaks the shape. */
export function parseLines(input: unknown): LinesFile {
  return LinesFileSchema.parse(input);
}

/** The shape as JSON Schema, for lanes and tools that do not read TypeScript. Refinements are checked by parseLines. */
export function linesJsonSchema(): unknown {
  return z.toJSONSchema(LinesFileSchema);
}
