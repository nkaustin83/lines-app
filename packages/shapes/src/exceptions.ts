// rules/<id>/exceptions.json: the owner's exceptions to zero retention, for one rule. Nate's rule: every model call has
// zero retention. A model that keeps what it is sent runs only by an exception the owner makes, kept with the rule's lines,
// and only on cases marked public or made up. This file is that exception's own record, made by the owner's typed press,
// `lines except <rule> --model <id>`, before any line exists. It is never a line, and it signs nothing: a line the owner
// signs later, for that model, carries it as exemptionSignedBy. The orchestrator's call dec17-f1-exception, Dec 17.
//
// Exceptions are only ever added, at the end. No exception holds a word the owner typed.
import { z } from "zod";

import { signer } from "./signer.ts";

const slug = z.string().regex(/^[a-z0-9]+(-[a-z0-9]+)*$/, "lowercase words joined by dashes");

export const ExceptionSchema = z
  .object({
    /** The model that keeps what it is sent, by its gateway id. */
    model: z.string().regex(/^[a-z0-9-]+\/[a-z0-9.-]+$/, "a gateway id"),
    /** The owner, by GitHub handle or Lines account. Nothing makes one for them. */
    by: signer,
    /** When, with its offset. */
    at: z.iso.datetime({ offset: true }),
  })
  .strict();

export const ExceptionsSchema = z
  .object({
    kind: z.literal("lines-exceptions"),
    version: z.literal(1),
    rule: slug,
    /** Said in the file, for whoever reads it: what an exception lets, and what it never lets. */
    about: z.string().min(1),
    exceptions: z.array(ExceptionSchema),
  })
  .strict();

export type Exception = z.infer<typeof ExceptionSchema>;
export type Exceptions = z.infer<typeof ExceptionsSchema>;

export const EXCEPTIONS_ABOUT = "Each model here keeps what it is sent. The owner let it race this rule on cases marked public or made up, never on private ones.";

/** Parses rules/<id>/exceptions.json. Throws, naming what is wrong. */
export function parseExceptions(input: unknown): Exceptions {
  return ExceptionsSchema.parse(input);
}
