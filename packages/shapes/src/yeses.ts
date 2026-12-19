// rules/yeses.json: every yes the owner gave, oldest first, in the admin's own rules/ folder. Frozen Dec 10, 2026, by
// planning's word of 9:55 p.m.: "freeze where a yes is kept, in the admin's own rules/ folder".
//
// Two of the seven yeses also leave their mark in the rule's own folder, and there is where it holds: accept in
// rule.json, as acceptedBy and acceptedAt, and sign in lines.json, as signedBy and signedAt. This file is the record of
// all seven, and the only place the other five are kept: off, on, reopen, undo, and delete. A deleted rule's folder goes,
// and its yes and its delete stay here.
//
// Yeses are only ever added, at the end. On a tie in time, the later in the list is the later. No yes holds a word the
// owner typed. A frozen shape changes only by the engine lane, in one commit, with one line in that commit that says what
// changed and which lane follows.
//
// Changed Dec 18, 2026, by Nate's order of that day, Phase H: a signed line's optional `answer`, the side of a Flag it is
// for. One press that signs both sides is two yeses, with one time. The runs and workbench lanes follow.
import { z } from "zod";

import { signer } from "./signer.ts";

const slug = z.string().regex(/^[a-z0-9]+(-[a-z0-9]+)*$/, "lowercase words joined by dashes");
const fingerprint = z.string().regex(/^sha256:[a-f0-9]{64}$/, "a fingerprint");
const share = z.number().min(0).max(1);

/** Every kind of yes. */
export const YES_KINDS = ["accept", "sign", "off", "on", "reopen", "undo", "delete"] as const;

/** What every yes says: which rule, who gave it, and when. */
const given = {
  rule: slug,
  /** The owner, by GitHub handle or Lines account. Nothing gives a yes for them. */
  by: signer,
  /** When, with its offset. */
  at: z.iso.datetime({ offset: true }),
  /** Where it was given, when that was the hosted workbench, by the owner signed in with GitHub. */
  via: z.literal("hosted").optional(),
  /** Only where a yes was read from a saved answer: which question, which choice, and the answer's hash. Never its words. */
  answer: z
    .object({
      question: slug,
      choice: slug,
      sha256: fingerprint,
      /** The choices of that question that accept, for an acceptance. */
      accepting: z.array(slug).optional(),
      /** The fingerprint of the question as it read, and the day it was asked, for a signature. */
      shown: z.string().min(1).optional(),
      asked: z.iso.date().optional(),
      /** The commit the accepted words were read from. */
      wordsFrom: z.string().min(7).optional(),
    })
    .strict()
    .optional(),
};

export const YesSchema = z.discriminatedUnion("kind", [
  /** The owner accepts the rule, in these words: the fingerprint of its question and every option's sentence. */
  z.object({ kind: z.literal("accept"), ...given, words: fingerprint }).strict(),
  /** The owner signs these two lines, for this model, measured on these words: a Flag's for one side, by `answer`. */
  z
    .object({
      kind: z.literal("sign"),
      ...given,
      line: z.object({ model: z.string().regex(/^[a-z0-9-]+\/[a-z0-9.-]+$/, "a gateway id"), call: share, file: share.nullable(), words: fingerprint, answer: z.enum(["yes", "no"]).optional() }).strict(),
    })
    .strict(),
  /** Off pauses a rule, and keeps it accepted and signed. Only On resumes it: an undo or a new accept does not. */
  z.object({ kind: z.literal("off"), ...given }).strict(),
  z.object({ kind: z.literal("on"), ...given }).strict(),
  /** The owner opens a file line the undo guard shut. Only filings after it count. */
  z.object({ kind: z.literal("reopen"), ...given }).strict(),
  /** The rule is a draft again. `words` are the ones it was accepted in. */
  z.object({ kind: z.literal("undo"), ...given, words: fingerprint }).strict(),
  /** The rule's folder goes. `words` are the ones it had. */
  z.object({ kind: z.literal("delete"), ...given, words: fingerprint }).strict(),
]);

export const YesesSchema = z.object({ kind: z.literal("lines-yeses"), version: z.literal(1), yeses: z.array(YesSchema) }).strict();

export type Yes = z.infer<typeof YesSchema>;
export type Yeses = z.infer<typeof YesesSchema>;
export type YesKind = (typeof YES_KINDS)[number];

/** Parses rules/yeses.json. Throws, naming what is wrong. */
export function parseYeses(input: unknown): Yeses {
  return YesesSchema.parse(input);
}

/** In the order they were given: by time, and on a tie, as they stand. */
export function inOrder<T extends { readonly at: string }>(yeses: readonly T[]): T[] {
  return yeses.map((y, i) => ({ y, i })).sort((a, b) => Date.parse(a.y.at) - Date.parse(b.y.at) || a.i - b.i).map(({ y }) => y);
}

/** Whether a rule is off: its latest off or on says so. A rule with neither is on. */
export function isOff(yeses: Yeses, rule: string): boolean {
  return inOrder(yeses.yeses.filter((y) => y.rule === rule && (y.kind === "off" || y.kind === "on"))).at(-1)?.kind === "off";
}

/** When the owner last reopened each rule's file line: what the undo guard takes as reopened. */
export function reopenedTimes(yeses: Yeses): Record<string, string> {
  return Object.fromEntries(inOrder(yeses.yeses.filter((y) => y.kind === "reopen")).map((y) => [y.rule, y.at]));
}

export function yesesJsonSchema(): unknown {
  return z.toJSONSchema(YesesSchema);
}
